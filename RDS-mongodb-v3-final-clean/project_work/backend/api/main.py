"""
main.py — FastAPI Backend with MongoDB + JWT Auth

Auth endpoints:
  POST /auth/register    Create account
  POST /auth/login       Get JWT token
  GET  /auth/me          Current user info

Document endpoints (all require Bearer token):
  POST /upload           Upload PDF/DOCX/TXT
  POST /upload-json      Upload JSON chunks template
  POST /upload-multiple  Upload multiple files
  GET  /documents        List my documents
  DELETE /documents/{id} Delete a document
  GET  /chunks/{id}      All chunks for a document
  GET  /chunk/{id}/{cid} Single chunk

Query endpoints:
  POST /query            Text-only RAG query
  POST /query-vision     Vision-enabled RAG query
  POST /query-multiple   Query across multiple documents

Chat history:
  GET  /conversations/{doc_id}   Load chat history
  POST /conversations/{doc_id}   Save a message pair

Media:
  GET  /media/{path}     Serve extracted images
"""
import os, json, logging, warnings, uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

warnings.filterwarnings("ignore")

from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import sys
sys.path.append(str(Path(__file__).parent.parent))

from config    import MONGO_URI, MONGO_DB
from database  import get_db, col_users, col_documents, col_chunks, col_conversations
from auth      import (hash_password, verify_password, create_token,
                       get_current_user)

from core.ingestion   import ingest_document, ingest_from_json
from core.vectorstore import index_documents, load_vectorstore, delete_collection
from core.rag         import build_rag_chain, query_rag, query_rag_with_images, query_rag_multi

logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(message)s")
log = logging.getLogger(__name__)

BASE_DIR   = Path(__file__).parent.parent
MEDIA_DIR  = BASE_DIR / "media"
UPLOAD_DIR = BASE_DIR / "uploads"

MEDIA_DIR.mkdir(exist_ok=True)
UPLOAD_DIR.mkdir(exist_ok=True)

app = FastAPI(title="DocChat API", version="3.0 (MongoDB)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")

_rag_cache: dict = {}


# ══════════════════════════════════════════════════════════════
# AUTH ENDPOINTS
# ══════════════════════════════════════════════════════════════

class RegisterRequest(BaseModel):
    username: str
    password: str
    email:    Optional[str] = None
    role:     Optional[str] = "user"

class LoginRequest(BaseModel):
    username: str
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type:   str = "bearer"
    user:         dict


@app.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest):
    """Create a new account."""
    if len(req.username.strip()) < 3:
        raise HTTPException(400, "Username must be at least 3 characters.")
    if len(req.password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters.")

    # Check username taken
    if col_users().find_one({"username": req.username.lower()}):
        raise HTTPException(409, "Username already taken.")

    user_id = str(uuid.uuid4())[:12]
    user_doc = {
        "user_id":       user_id,
        "username":      req.username.lower().strip(),
        "display_name":  req.username.strip(),
        "email":         req.email or "",
        "password_hash": hash_password(req.password),
        "role":          req.role or "user",
        "created_at":    datetime.now(timezone.utc),
    }
    col_users().insert_one(user_doc)
    log.info(f"New user registered: {user_doc['username']}")

    token = create_token(user_id, user_doc["username"], user_doc["role"])
    return TokenResponse(
        access_token=token,
        user={"user_id": user_id, "username": user_doc["username"],
              "display_name": user_doc["display_name"], "role": user_doc["role"]},
    )


@app.post("/auth/login")
def login(req: LoginRequest) -> TokenResponse:
    """Authenticate and get JWT token."""
    user = col_users().find_one({"username": req.username.lower()})
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(401, "Invalid username or password.")

    token = create_token(user["user_id"], user["username"], user["role"])
    log.info(f"User logged in: {user['username']}")
    return TokenResponse(
        access_token=token,
        user={"user_id": user["user_id"], "username": user["username"],
              "display_name": user.get("display_name", user["username"]),
              "role": user["role"]},
    )


@app.get("/auth/me")
def me(user=Depends(get_current_user)):
    """Return current user info."""
    return {
        "user_id":      user["user_id"],
        "username":     user["username"],
        "display_name": user.get("display_name", user["username"]),
        "role":         user["role"],
        "email":        user.get("email", ""),
    }


# ══════════════════════════════════════════════════════════════
# HELPERS
# ══════════════════════════════════════════════════════════════

def _resolve_image_url(raw_path: str, document_id: str) -> Optional[str]:
    img = Path(raw_path)
    if not img.exists():
        doc_media  = MEDIA_DIR / document_id
        candidates = list(doc_media.rglob(img.name)) if doc_media.exists() else []
        if not candidates:
            candidates = list(MEDIA_DIR.rglob(img.name))
        if candidates:
            img = candidates[0]
        else:
            return None
    parts = list(img.parts)
    if "media" in parts:
        media_idx = parts.index("media")
        rel = "/".join(parts[media_idx + 1:])
        return f"/media/{rel}"
    return f"/media/{document_id}/{img.name}"


def _resolve_absolute_path(raw_path: str, document_id: str) -> Optional[str]:
    img = Path(raw_path)
    if img.exists():
        return str(img)
    doc_media  = MEDIA_DIR / document_id
    candidates = list(doc_media.rglob(img.name)) if doc_media.exists() else []
    if not candidates:
        candidates = list(MEDIA_DIR.rglob(img.name))
    return str(candidates[0]) if candidates else None


def _attach_image_urls(chunk: dict, document_id: str) -> dict:
    chunk = dict(chunk)
    chunk.pop("_id", None)
    urls = []
    for p in chunk.get("image_paths", []):
        url = _resolve_image_url(p, document_id)
        if url:
            urls.append(url)
    chunk["image_urls"] = urls
    return chunk


def _ensure_loaded(doc_id: str):
    if doc_id not in _rag_cache:
        try:
            vectorstore      = load_vectorstore(doc_id)
            chain, retriever = build_rag_chain(vectorstore)
            _rag_cache[doc_id] = {"chain": chain, "retriever": retriever}
        except ValueError:
            raise HTTPException(404, f"Document '{doc_id}' not indexed.")
        except Exception as e:
            raise HTTPException(500, f"Failed to load RAG chain: {str(e)}")


async def _ingest_single(file: UploadFile, user: dict) -> dict:
    allowed = {".pdf", ".docx", ".doc", ".txt"}
    ext     = Path(file.filename).suffix.lower()
    if ext not in allowed:
        raise HTTPException(400, f"Unsupported type: {ext}")

    document_id = str(uuid.uuid4())[:8]
    save_path   = UPLOAD_DIR / f"{document_id}{ext}"

    content = await file.read()
    with open(save_path, "wb") as f:
        f.write(content)

    try:
        result = ingest_document(str(save_path), document_id=document_id,
                                 output_dir=str(BASE_DIR))
    except Exception as e:
        raise HTTPException(500, f"Ingestion failed for {file.filename}: {str(e)}")

    try:
        vectorstore      = index_documents(document_id, result["chunks"])
        chain, retriever = build_rag_chain(vectorstore)
        _rag_cache[document_id] = {"chain": chain, "retriever": retriever}
    except Exception as e:
        raise HTTPException(500, f"Indexing failed for {file.filename}: {str(e)}")

    # ── Save to MongoDB ───────────────────────────────────────
    now = datetime.now(timezone.utc)

    # documents collection — metadata only
    col_documents().insert_one({
        "document_id":  document_id,
        "user_id":      user["user_id"],
        "filename":     result["filename"],
        "original_name": file.filename,
        "stats":        result["stats"],
        "manifest":     result["manifest"],
        "source":       "file",
        "created_at":   now,
    })

    # chunks collection — full chunk data
    for chunk in result["chunks"]:
        col_chunks().insert_one({
            **chunk,
            "user_id":    user["user_id"],
            "created_at": now,
        })

    log.info(f"Saved doc {document_id} + {len(result['chunks'])} chunks to MongoDB")

    return {
        "document_id": document_id,
        "filename":    result["filename"],
        "stats":       result["stats"],
        "manifest":    result["manifest"],
    }


# ══════════════════════════════════════════════════════════════
# REQUEST / RESPONSE MODELS
# ══════════════════════════════════════════════════════════════

class QueryRequest(BaseModel):
    document_id: str
    question:    str

class QueryVisionRequest(BaseModel):
    document_id:  str
    question:     str
    chunk_id:     str
    image_paths:  List[str] = []
    table_html:   str = ""

class QueryMultiRequest(BaseModel):
    document_ids: List[str]
    question:     str

class QueryResponse(BaseModel):
    answer:      str
    sources:     list
    used_vision: bool = False
    used_table:  bool = False

class SaveMessageRequest(BaseModel):
    user_message: str
    ai_message:   str
    sources:      list = []
    used_vision:  bool = False
    used_table:   bool = False


# ══════════════════════════════════════════════════════════════
# DOCUMENT ENDPOINTS
# ══════════════════════════════════════════════════════════════

@app.get("/")
def root():
    return {"status": "ok", "message": "DocChat API v3.0 (MongoDB) running"}


@app.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    user = Depends(get_current_user),
):
    return await _ingest_single(file, user)


@app.post("/upload-json")
async def upload_json_chunks(
    file: UploadFile = File(...),
    user = Depends(get_current_user),
):
    if not file.filename.endswith(".json"):
        raise HTTPException(400, "Only .json files accepted here.")

    content = await file.read()
    try:
        json_data = json.loads(content.decode("utf-8"))
    except json.JSONDecodeError as e:
        raise HTTPException(400, f"Invalid JSON: {str(e)}")

    if "chunks" not in json_data or not json_data["chunks"]:
        raise HTTPException(400, "JSON must contain a non-empty 'chunks' array.")

    document_id = str(uuid.uuid4())[:8]
    try:
        result = ingest_from_json(json_data, document_id=document_id, output_dir=str(BASE_DIR))
    except Exception as e:
        raise HTTPException(500, f"JSON ingestion failed: {str(e)}")

    try:
        vectorstore      = index_documents(document_id, result["chunks"])
        chain, retriever = build_rag_chain(vectorstore)
        _rag_cache[document_id] = {"chain": chain, "retriever": retriever}
    except Exception as e:
        raise HTTPException(500, f"Indexing failed: {str(e)}")

    now = datetime.now(timezone.utc)
    col_documents().insert_one({
        "document_id":   document_id,
        "user_id":       user["user_id"],
        "filename":      result["filename"],
        "original_name": file.filename,
        "stats":         result["stats"],
        "manifest":      result["manifest"],
        "source":        "json",
        "created_at":    now,
    })
    for chunk in result["chunks"]:
        col_chunks().insert_one({**chunk, "user_id": user["user_id"], "created_at": now})

    return {
        "document_id": document_id,
        "filename":    result["filename"],
        "stats":       result["stats"],
        "manifest":    result["manifest"],
        "source":      "json",
    }


    return {
        "document_id": document_id,
        "filename":    result["filename"],
        "stats":       result["stats"],
        "manifest":    result["manifest"],
        "source":      "smart",
    }



@app.post("/upload-multiple")
async def upload_multiple(
    files: List[UploadFile] = File(...),
    user  = Depends(get_current_user),
):
    if len(files) > 10:
        raise HTTPException(400, "Maximum 10 files per batch.")
    results, errors = [], []
    for file in files:
        try:
            results.append(await _ingest_single(file, user))
        except HTTPException as e:
            errors.append({"filename": file.filename, "error": e.detail})
    return {"uploaded": results, "errors": errors, "total": len(files), "success": len(results)}


@app.get("/documents")
def list_documents(user=Depends(get_current_user)):
    """List all documents belonging to the current user."""
    docs = list(
        col_documents()
        .find({"user_id": user["user_id"]}, {"_id": 0})
        .sort("created_at", -1)
    )
    return docs


@app.delete("/documents/{document_id}", status_code=204)
def delete_document(document_id: str, user=Depends(get_current_user)):
    """Delete a document and all its chunks + conversation history."""
    doc = col_documents().find_one({"document_id": document_id, "user_id": user["user_id"]})
    if not doc:
        raise HTTPException(404, "Document not found or not yours.")

    col_documents().delete_one({"document_id": document_id})
    col_chunks().delete_many({"document_id": document_id})
    col_conversations().delete_many({"document_id": document_id, "user_id": user["user_id"]})

    # Remove from in-memory RAG cache
    _rag_cache.pop(document_id, None)

    # Delete Qdrant collection so vector data is fully gone
    try:
        delete_collection(document_id)
    except Exception as e:
        log.warning(f"Could not delete Qdrant collection for {document_id}: {e}")

    # Remove uploaded file and media folder
    import shutil
    for f in UPLOAD_DIR.glob(f"{document_id}.*"):
        f.unlink(missing_ok=True)
    media_path = MEDIA_DIR / document_id
    if media_path.exists():
        shutil.rmtree(media_path, ignore_errors=True)

    log.info(f"Deleted document {document_id} (MongoDB + Qdrant + files) for user {user['username']}")


@app.get("/chunks/{document_id}")
def get_chunks(document_id: str, user=Depends(get_current_user)):
    """Return all chunks for a document."""
    # Ownership check
    doc = col_documents().find_one({"document_id": document_id, "user_id": user["user_id"]})
    if not doc:
        raise HTTPException(404, f"Document '{document_id}' not found.")

    chunks = list(
        col_chunks()
        .find({"document_id": document_id}, {"_id": 0})
        .sort("chunk_index", 1)
    )
    chunks = [_attach_image_urls(c, document_id) for c in chunks]
    return {"document_id": document_id, "chunks": chunks}


@app.get("/chunk/{document_id}/{chunk_id}")
def get_single_chunk(document_id: str, chunk_id: str, user=Depends(get_current_user)):
    chunk = col_chunks().find_one(
        {"document_id": document_id, "chunk_id": chunk_id},
        {"_id": 0}
    )
    if not chunk:
        raise HTTPException(404, f"Chunk '{chunk_id}' not found.")
    return _attach_image_urls(chunk, document_id)


# ══════════════════════════════════════════════════════════════
# QUERY ENDPOINTS
# ══════════════════════════════════════════════════════════════

@app.post("/query", response_model=QueryResponse)
def query_document(req: QueryRequest, user=Depends(get_current_user)):
    # Ownership check
    if not col_documents().find_one({"document_id": req.document_id, "user_id": user["user_id"]}):
        raise HTTPException(403, "Access denied.")
    _ensure_loaded(req.document_id)
    cache  = _rag_cache[req.document_id]
    result = query_rag(cache["chain"], cache["retriever"], req.question)
    return QueryResponse(answer=result["answer"], sources=result["sources"])


@app.post("/query-vision", response_model=QueryResponse)
def query_document_vision(req: QueryVisionRequest, user=Depends(get_current_user)):
    if not col_documents().find_one({"document_id": req.document_id, "user_id": user["user_id"]}):
        raise HTTPException(403, "Access denied.")
    _ensure_loaded(req.document_id)
    retriever = _rag_cache[req.document_id]["retriever"]

    abs_paths = []
    for p in req.image_paths:
        resolved = _resolve_absolute_path(p, req.document_id)
        if resolved:
            abs_paths.append(resolved)

    result = query_rag_with_images(
        retriever=retriever,
        question=req.question,
        active_image_paths=abs_paths,
        active_table_html=req.table_html or "",
    )
    return QueryResponse(
        answer=result["answer"],
        sources=result["sources"],
        used_vision=result.get("used_vision", False),
        used_table=result.get("used_table", False),
    )


@app.post("/query-multiple", response_model=QueryResponse)
def query_multiple_documents(req: QueryMultiRequest, user=Depends(get_current_user)):
    if not req.document_ids:
        raise HTTPException(400, "Provide at least one document_id.")
    for doc_id in req.document_ids:
        if not col_documents().find_one({"document_id": doc_id, "user_id": user["user_id"]}):
            raise HTTPException(403, f"Access denied for document '{doc_id}'.")
        _ensure_loaded(doc_id)
    retrievers = [_rag_cache[doc_id]["retriever"] for doc_id in req.document_ids]
    result     = query_rag_multi(retrievers, req.question)
    return QueryResponse(answer=result["answer"], sources=result["sources"])


# ══════════════════════════════════════════════════════════════
# CONVERSATION / CHAT HISTORY ENDPOINTS
# ══════════════════════════════════════════════════════════════

@app.get("/conversations/{document_id}")
def get_conversation(document_id: str, user=Depends(get_current_user)):
    """Load the full chat history for a document."""
    conv = col_conversations().find_one(
        {"user_id": user["user_id"], "document_id": document_id},
        {"_id": 0}
    )
    if not conv:
        return {"document_id": document_id, "messages": []}
    return conv


@app.post("/conversations/{document_id}")
def save_message(
    document_id: str,
    req: SaveMessageRequest,
    user = Depends(get_current_user),
):
    """Append a user/AI message pair to the conversation history."""
    now = datetime.now(timezone.utc)
    message_pair = {
        "user":        req.user_message,
        "ai":          req.ai_message,
        "sources":     req.sources,
        "used_vision": req.used_vision,
        "used_table":  req.used_table,
        "timestamp":   now,
    }
    col_conversations().update_one(
        {"user_id": user["user_id"], "document_id": document_id},
        {
            "$push":       {"messages": message_pair},
            "$set":        {"updated_at": now},
            "$setOnInsert": {
                "user_id":     user["user_id"],
                "document_id": document_id,
                "created_at":  now,
            },
        },
        upsert=True,
    )
    return {"status": "saved"}


@app.delete("/conversations/{document_id}", status_code=204)
def clear_conversation(document_id: str, user=Depends(get_current_user)):
    """Clear chat history for a document."""
    col_conversations().delete_one({"user_id": user["user_id"], "document_id": document_id})


# ══════════════════════════════════════════════════════════════
# FLOATING CHAT — DOCUMENT-AWARE ENDPOINT
# ══════════════════════════════════════════════════════════════

class DocChatRequest(BaseModel):
    document_id: str
    question:    str


@app.post("/doc-chat")
def doc_chat(req: DocChatRequest, user=Depends(get_current_user)):
    """
    Document-scoped chat: answers any question about any section/chunk of the
    active document. Switches context automatically when document changes.
    The user can ask 'what does the Conclusion say?' while viewing Introduction.
    """
    if not col_documents().find_one({"document_id": req.document_id, "user_id": user["user_id"]}):
        raise HTTPException(403, "Access denied.")
    _ensure_loaded(req.document_id)
    cache  = _rag_cache[req.document_id]
    result = query_rag(cache["chain"], cache["retriever"], req.question)
    return {"answer": result["answer"], "sources": result["sources"]}