"""
database.py — MongoDB connection and collection helpers

Collections:
  users         — registered accounts
  documents     — ingested document metadata (replaces documents.json)
  chunks        — all chunk data (replaces media/{id}/manifest.json)
  conversations — chat history per user per document

Usage:
  from database import get_db, col_users, col_documents, col_chunks, col_conversations
"""
import logging
from pymongo import MongoClient, ASCENDING, DESCENDING
from pymongo.errors import ConnectionFailure
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from config import MONGO_URI, MONGO_DB

log = logging.getLogger(__name__)

# ── Connection ────────────────────────────────────────────────────────────────

_client: MongoClient = None
_db = None


def get_db():
    global _client, _db
    if _db is None:
        try:
            _client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000)
            # Ping to verify connection
            _client.admin.command("ping")
            _db = _client[MONGO_DB]
            log.info(f"MongoDB connected → {MONGO_URI} / {MONGO_DB}")
            _create_indexes(_db)
        except ConnectionFailure as e:
            log.error(f"MongoDB connection failed: {e}")
            log.error("Check your MONGO_URI in .env")
            raise
    return _db


def _create_indexes(db):
    """Create indexes for fast lookups."""
    # users
    db.users.create_index("username", unique=True)
    db.users.create_index("email",    unique=True, sparse=True)

    # documents
    db.documents.create_index("document_id", unique=True)
    db.documents.create_index("user_id")
    db.documents.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])

    # chunks
    db.chunks.create_index("chunk_id",   unique=True)
    db.chunks.create_index("document_id")
    db.chunks.create_index([("document_id", ASCENDING), ("chunk_index", ASCENDING)])
    db.chunks.create_index([("document_id", ASCENDING), ("user_id", ASCENDING)])

    # conversations
    db.conversations.create_index([("user_id", ASCENDING), ("document_id", ASCENDING)])
    db.conversations.create_index("updated_at")

    log.info("MongoDB indexes ensured")


# ── Collection shortcuts ──────────────────────────────────────────────────────

def col_users():
    return get_db().users

def col_documents():
    return get_db().documents

def col_chunks():
    return get_db().chunks

def col_conversations():
    return get_db().conversations
