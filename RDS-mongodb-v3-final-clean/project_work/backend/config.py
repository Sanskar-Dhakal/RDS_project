"""
config.py — Centralised configuration loaded from .env
"""
import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

# ── MongoDB ──────────────────────────────────────────────────
MONGO_URI  = os.getenv("MONGO_URI",  "mongodb://localhost:27017")
MONGO_DB   = os.getenv("MONGO_DB",   "docchat")

# ── JWT ──────────────────────────────────────────────────────
JWT_SECRET       = os.getenv("JWT_SECRET",       "change-me-in-production")
JWT_ALGORITHM    = os.getenv("JWT_ALGORITHM",    "HS256")
JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "24"))

# ── OpenRouter ───────────────────────────────────────────────
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_MODEL   = os.getenv("OPENROUTER_MODEL",   "google/gemini-2.5-flash")

# ── RAG settings ─────────────────────────────────────────────
TOP_K_CHUNKS = int(os.getenv("TOP_K_CHUNKS", "5"))
MAX_TOKENS   = int(os.getenv("MAX_TOKENS",   "2048"))

# ── Qdrant vector store ──────────────────────────────────────
QDRANT_URL      = os.getenv("QDRANT_URL",      "")          # leave blank for local mode
QDRANT_API_KEY  = os.getenv("QDRANT_API_KEY",  "")
QDRANT_PATH     = os.getenv("QDRANT_PATH",     "./qdrant_data")

# ── Embeddings ───────────────────────────────────────────────
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "BAAI/bge-small-en-v1.5")
EMBEDDING_SIZE  = int(os.getenv("EMBEDDING_SIZE", "384"))


UNSTRUCTURED_API_KEY = os.getenv("UNSTRUCTURED_API_KEY", "")
UNSTRUCTURED_API_URL = os.getenv(
    "UNSTRUCTURED_API_URL",
    "https://api.unstructuredapp.io/general/v0/general"
)

# ── Chunking ─────────────────────────────────────────────────
MAX_CHUNK_CHARACTERS = int(os.getenv("MAX_CHUNK_CHARACTERS", "2000"))
