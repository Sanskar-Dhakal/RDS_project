"""
rag.py  —  RAG chain with Vision + Table support

Improvements over v1:
  1. Retry logic on all LLM calls (3 attempts, exponential backoff).
  2. query_rag_with_images auto-detects image/table chunks from retrieved docs
     even when active_image_paths is not passed — so image content is always
     included in answers, not only when the user is viewing that chunk.
  3. _dedupe_sources deduplicates by chunk_id (not title+page) for accuracy.
  4. LLM factory cached as module-level singleton — avoids rebuilding on every call.
"""
import logging
import base64
import time
from pathlib import Path
from typing import Dict, List, Optional

from langchain_core.prompts import ChatPromptTemplate
from langchain_core.runnables import RunnablePassthrough
from langchain_core.output_parsers import StrOutputParser
from langchain_openai import ChatOpenAI
from langchain_qdrant import QdrantVectorStore
from langchain_core.messages import HumanMessage

import sys
sys.path.insert(0, str(Path(__file__).parent.parent))
from config import OPENROUTER_API_KEY, OPENROUTER_MODEL, TOP_K_CHUNKS, MAX_TOKENS

log = logging.getLogger(__name__)
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
MAX_RETRIES         = 3
RETRY_BASE          = 2.0

_llm_instance: Optional[ChatOpenAI] = None


# ── LLM factory (singleton) ───────────────────────────────────────────────────

def get_llm() -> ChatOpenAI:
    global _llm_instance
    if _llm_instance is None:
        if not OPENROUTER_API_KEY or OPENROUTER_API_KEY == "your_openrouter_key_here":
            raise EnvironmentError("OPENROUTER_API_KEY not set in config.py")
        _llm_instance = ChatOpenAI(
            model=OPENROUTER_MODEL,
            openai_api_key=OPENROUTER_API_KEY,
            openai_api_base=OPENROUTER_BASE_URL,
            default_headers={
                "HTTP-Referer":       "http://localhost",
                "X-OpenRouter-Title": "Multimodal RAG System",
            },
            temperature=0,
            max_tokens=MAX_TOKENS,
        )
    return _llm_instance


def _invoke_with_retry(llm, messages):
    """Invoke the LLM with retry + exponential backoff on transient errors."""
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            return llm.invoke(messages)
        except Exception as e:
            err_str = str(e).lower()
            # Don't retry on auth errors
            if "401" in err_str or "403" in err_str or "invalid api" in err_str:
                raise
            if attempt == MAX_RETRIES:
                raise
            wait = RETRY_BASE ** attempt
            log.warning(f"  LLM invoke failed ({e}), retry {attempt}/{MAX_RETRIES} in {wait:.0f}s")
            time.sleep(wait)


# ── Context formatting ────────────────────────────────────────────────────────

def format_docs(docs) -> str:
    parts = []
    for doc in docs:
        title    = doc.metadata.get("section_title", "Unknown")
        page     = doc.metadata.get("page_number", "?")
        filename = doc.metadata.get("filename", "")
        parts.append(f"[File: {filename} | Section: {title} | Page: {page}]\n{doc.page_content}")
    return "\n\n---\n\n".join(parts)


def _html_table_to_text(html: str) -> str:
    try:
        from html.parser import HTMLParser

        class TableParser(HTMLParser):
            def __init__(self):
                super().__init__()
                self.rows, self.current_row, self.current_cell = [], [], ""
                self.in_cell = False

            def handle_starttag(self, tag, attrs):
                if tag == "tr": self.current_row = []
                if tag in ("td", "th"): self.in_cell = True; self.current_cell = ""

            def handle_endtag(self, tag):
                if tag in ("td", "th"):
                    self.current_row.append(self.current_cell.strip())
                    self.in_cell = False
                if tag == "tr" and self.current_row:
                    self.rows.append(self.current_row)

            def handle_data(self, data):
                if self.in_cell:
                    self.current_cell += data

        parser = TableParser()
        parser.feed(html)
        if not parser.rows:
            return ""
        lines = []
        for i, row in enumerate(parser.rows):
            lines.append(" | ".join(row))
            if i == 0:
                lines.append("-" * min(80, sum(len(c) + 3 for c in row)))
        return "\n".join(lines)
    except Exception:
        import re
        return re.sub(r"<[^>]+>", " ", html).strip()


# ── Standard RAG chain (text only) ───────────────────────────────────────────


def build_rag_chain(vectorstore: QdrantVectorStore):
    retriever = vectorstore.as_retriever(
    search_kwargs={"k": TOP_K_CHUNKS * 2}  # Retrieve more chunks
)
    llm       = get_llm()
    prompt    = ChatPromptTemplate.from_template(
        """You are a document assistant. Answer using ONLY the context below.
If the answer is not in the context, say "I could not find that in the document."

Context:
{context}

Question: {question}

Answer:"""
    )
    chain = (
        {"context": retriever | format_docs, "question": RunnablePassthrough()}
        | prompt | llm | StrOutputParser()
    )
    return chain, retriever


def query_rag(chain, retriever, question: str) -> Dict:
    """Standard text-only query — no active chunk."""
    answer    = _invoke_with_retry_chain(chain, question)
    retrieved = retriever.invoke(question)
    return {"answer": answer, "sources": _dedupe_sources(retrieved)}


def _invoke_with_retry_chain(chain, question: str) -> str:
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            return chain.invoke(question)
        except Exception as e:
            err_str = str(e).lower()
            if "401" in err_str or "403" in err_str:
                raise
            if attempt == MAX_RETRIES:
                raise
            wait = RETRY_BASE ** attempt
            log.warning(f"  Chain invoke failed ({e}), retry {attempt}/{MAX_RETRIES} in {wait:.0f}s")
            time.sleep(wait)


# ── Multimodal RAG query ──────────────────────────────────────────────────────

def query_rag_with_images(
    retriever,
    question:            str,
    active_image_paths:  List[str] = None,
    active_table_html:   str = None,
) -> Dict:
    """
    Multimodal query. Auto-detects images/tables from retrieved chunks even
    when active_image_paths is not supplied by the caller.
    """
    retrieved    = retriever.invoke(question)
    text_context = format_docs(retrieved)
    sources      = _dedupe_sources(retrieved)
    llm          = get_llm()

    # Collect images: caller-provided + auto-detected from retrieved chunks
    image_paths_set = set(active_image_paths or [])
    for doc in retrieved:
        raw = doc.metadata.get("image_paths", "")
        if raw and raw not in ("[]", ""):
            import ast
            try:
                paths = ast.literal_eval(raw) if isinstance(raw, str) else raw
                for p in paths:
                    if p:
                        image_paths_set.add(p)
            except Exception:
                pass

    image_b64_list = []
    for img_path in image_paths_set:
        b64 = _load_image_as_base64(img_path)
        if b64:
            image_b64_list.append(b64)

    # Table: caller-provided or first table found in retrieved chunks
    table_html = active_table_html or ""
    if not table_html:
        for doc in retrieved:
            t = doc.metadata.get("table_html", "")
            if t:
                table_html = t
                break

    table_text = _html_table_to_text(table_html) if table_html else ""
    has_images = bool(image_b64_list)
    has_table  = bool(table_text)

    if has_images or has_table:
        log.info(f"  Multimodal query — images: {len(image_b64_list)}, table: {has_table}")
        answer = _query_multimodal(llm, text_context, question, image_b64_list, table_text)
    else:
        log.info("  No images or table — text-only fallback")
        prompt = ChatPromptTemplate.from_template(
            """You are a document assistant. Answer using ONLY the context below.
If the answer is not in the context, say "I could not find that in the document."

Context:
{context}

Question: {question}

Answer:"""
        )
        answer = _invoke_with_retry_chain(
            (prompt | llm | StrOutputParser()),
            {"context": text_context, "question": question}
        )

    return {
        "answer":      answer,
        "sources":     sources,
        "used_vision": has_images,
        "used_table":  has_table,
    }


def _query_multimodal(llm, text_context, question, image_b64_list, table_text) -> str:
    extra_context = ""
    if table_text:
        extra_context += f"\n\nTABLE FROM ACTIVE SECTION:\n{table_text}\n"
        extra_context += "Please read this table carefully and use its data when relevant.\n"

    image_instruction = ""
    if image_b64_list:
        image_instruction = (
            "\n\nIMAGE(S) FROM ACTIVE SECTION are attached. "
            "Please describe what you see and explain how it relates to the question.\n"
        )

    content = [{
        "type": "text",
        "text": (
            f"You are a document assistant. Answer using the context below.\n"
            f"Include relevant information from any images and tables provided.\n\n"
            f"TEXT CONTEXT:\n{text_context}\n"
            f"{extra_context}{image_instruction}\n"
            f"QUESTION: {question}\n\n"
            f"ANSWER (include image description and table analysis where relevant):"
        )
    }]
    for b64 in image_b64_list:
        content.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}})

    response = _invoke_with_retry(llm, [HumanMessage(content=content)])
    return response.content


# ── Multi-document query ──────────────────────────────────────────────────────

def query_rag_multi(retrievers: List, question: str) -> Dict:
    all_docs = []
    for retriever in retrievers:
        try:
            all_docs.extend(retriever.invoke(question))
        except Exception:
            pass

    all_docs = all_docs[:TOP_K_CHUNKS * len(retrievers)]
    context  = format_docs(all_docs)
    llm      = get_llm()
    prompt = ChatPromptTemplate.from_template(
    """You are a helpful document assistant. Answer the user's question. If relevant context is provided below, use it to answer accurately. If no relevant context is found, you may still answer general questions about the document or your capabilities.

Context:
{context}

Question: {question}

Answer:"""
)
    answer = _invoke_with_retry_chain(
        (prompt | llm | StrOutputParser()),
        {"context": context, "question": question}
    )
    return {"answer": answer, "sources": _dedupe_sources(all_docs)}


# ── Helpers ───────────────────────────────────────────────────────────────────

def _load_image_as_base64(image_path: str) -> Optional[str]:
    try:
        path = Path(image_path)
        if not path.exists():
            candidates = list(Path(".").rglob(path.name))
            if candidates:
                path = candidates[0]
            else:
                return None
        with open(path, "rb") as f:
            return base64.b64encode(f.read()).decode("utf-8")
    except Exception as e:
        log.warning(f"Could not load image {image_path}: {e}")
        return None


def _dedupe_sources(docs) -> list:
    """Deduplicate by chunk_id for exact accuracy."""
    sources, seen = [], set()
    for doc in docs:
        chunk_id = doc.metadata.get("chunk_id", "")
        key      = chunk_id or f"{doc.metadata.get('section_title')}_{doc.metadata.get('page_number')}"
        if key not in seen:
            seen.add(key)
            sources.append({
                "section_title": doc.metadata.get("section_title", "Unknown"),
                "page_number":   doc.metadata.get("page_number", "?"),
                "chunk_id":      chunk_id,
                "element_type":  doc.metadata.get("element_type", "text"),
                "filename":      doc.metadata.get("filename", ""),
            })
    return sources