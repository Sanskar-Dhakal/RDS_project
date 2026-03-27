"""
vectorstore.py  —  Module 2: Embedding & Qdrant Indexing

FIX: Qdrant local disk mode only allows ONE client instance at a time.
     This module enforces a process-level singleton so only one QdrantClient
     is ever created, and registers an atexit handler to close it cleanly
     before the process exits (including on uvicorn --reload restarts).
     The path is always resolved to an absolute path to prevent two
     different relative-path strings from opening the same folder twice.
"""
import atexit
import logging
from pathlib import Path
from typing import List

import sys
sys.path.insert(0, str(Path(__file__).parent.parent))
from config import (
    EMBEDDING_MODEL, EMBEDDING_SIZE,
    QDRANT_URL, QDRANT_API_KEY, QDRANT_PATH
)

from langchain_core.documents import Document
from langchain_community.embeddings.fastembed import FastEmbedEmbeddings
from langchain_qdrant import QdrantVectorStore
from qdrant_client import QdrantClient
from qdrant_client.http import models

log = logging.getLogger(__name__)

# ── Process-level singleton ────────────────────────────────────────────────────
_qdrant_client: QdrantClient = None


def _resolve_qdrant_path() -> str:
    """
    Always return an ABSOLUTE path for local Qdrant storage.
    Relative paths like './qdrant_data' cause the lock-conflict error when
    uvicorn --reload restarts and opens the same folder under a different
    resolved path string.
    """
    raw = QDRANT_PATH or "./qdrant_data"
    backend_root = Path(__file__).parent.parent.resolve()
    p = Path(raw)
    if not p.is_absolute():
        p = backend_root / p
    p.mkdir(parents=True, exist_ok=True)
    return str(p)


def _close_qdrant_client():
    """atexit handler — releases the file lock before the process exits."""
    global _qdrant_client
    if _qdrant_client is not None:
        try:
            _qdrant_client.close()
            log.info("Qdrant client closed cleanly.")
        except Exception as e:
            log.warning(f"Error closing Qdrant client: {e}")
        _qdrant_client = None


atexit.register(_close_qdrant_client)


def get_qdrant_client() -> QdrantClient:
    """
    Returns the process-level singleton Qdrant client.

    Cloud: uses QDRANT_URL + QDRANT_API_KEY (no file lock).
    Local: opens an ABSOLUTE path once and reuses it for the entire process
           lifetime. atexit closes it cleanly on exit / --reload restart.
    """
    global _qdrant_client
    if _qdrant_client is not None:
        return _qdrant_client

    if QDRANT_URL:
        log.info("Qdrant: connecting to cloud at %s", QDRANT_URL)
        _qdrant_client = QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY)
    else:
        abs_path = _resolve_qdrant_path()
        log.info("Qdrant: opening local storage at %s", abs_path)
        _qdrant_client = QdrantClient(path=abs_path)

    return _qdrant_client


# ── Embedding + document helpers ───────────────────────────────────────────────

def get_embeddings():
    return FastEmbedEmbeddings(model_name=EMBEDDING_MODEL)


def build_lc_documents(chunks: list) -> List[Document]:
    lc_docs = []
    for chunk in chunks:
        lc_docs.append(Document(
            page_content=chunk["text"],
            metadata={
                "chunk_id":      chunk["chunk_id"],
                "document_id":   chunk["document_id"],
                "filename":      chunk["filename"],
                "section_title": chunk["section_title"],
                "page_number":   chunk["page_number"],
                "chunk_index":   chunk["chunk_index"],
                "element_type":  chunk["element_type"],
                "has_table":     chunk["has_table"],
                "table_html":    chunk["table_html"],
                "image_paths":   str(chunk["image_paths"]),
            }
        ))
    return lc_docs


def index_documents(document_id: str, chunks: list) -> QdrantVectorStore:
    lc_docs         = build_lc_documents(chunks)
    embeddings      = get_embeddings()
    client          = get_qdrant_client()
    collection_name = f"rag_{document_id}"

    if client.collection_exists(collection_name):
        client.delete_collection(collection_name)

    client.create_collection(
        collection_name=collection_name,
        vectors_config=models.VectorParams(size=EMBEDDING_SIZE, distance=models.Distance.COSINE),
    )

    vectorstore = QdrantVectorStore(client=client, collection_name=collection_name, embedding=embeddings)
    vectorstore.add_documents(lc_docs)
    log.info(f"Indexed {len(lc_docs)} chunks into '{collection_name}'")
    return vectorstore


def load_vectorstore(document_id: str) -> QdrantVectorStore:
    client          = get_qdrant_client()
    collection_name = f"rag_{document_id}"
    if not client.collection_exists(collection_name):
        raise ValueError(f"No indexed collection for document_id='{document_id}'")
    return QdrantVectorStore(client=client, collection_name=collection_name, embedding=get_embeddings())


def delete_collection(document_id: str) -> bool:
    """
    Delete the Qdrant collection for a document.
    Called on document delete to free vector storage.
    Returns True if deleted, False if it didn't exist.
    """
    client          = get_qdrant_client()
    collection_name = f"rag_{document_id}"
    if client.collection_exists(collection_name):
        client.delete_collection(collection_name)
        log.info(f"Deleted Qdrant collection '{collection_name}'")
        return True
    return False