"""
auth.py — JWT authentication helpers

  hash_password(plain)       → hashed string
  verify_password(plain, h)  → bool
  create_token(user_id, username, role) → JWT string
  decode_token(token)        → payload dict or raises
  get_current_user(token)    → user dict from MongoDB or raises HTTPException
"""
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
from jose import jwt, JWTError
from fastapi import HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi import Depends

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))

from config import JWT_SECRET, JWT_ALGORITHM, JWT_EXPIRE_HOURS
from database import col_users

log = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)


# ── Password hashing ──────────────────────────────────────────────────────────

def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode(), hashed.encode())
    except Exception:
        return False


# ── JWT ───────────────────────────────────────────────────────────────────────

def create_token(user_id: str, username: str, role: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS)
    payload = {
        "sub":      user_id,
        "username": username,
        "role":     role,
        "exp":      expire,
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except JWTError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired token: {str(e)}",
        )


# ── FastAPI dependency ────────────────────────────────────────────────────────

def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme)
) -> dict:
    """
    FastAPI dependency — extracts and validates the Bearer token.
    Returns the user dict from MongoDB.

    Usage:
        @app.get("/protected")
        def protected(user = Depends(get_current_user)):
            return {"hello": user["username"]}
    """
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Include Authorization: Bearer <token>",
        )

    payload = decode_token(credentials.credentials)
    user_id  = payload.get("sub")

    user = col_users().find_one({"user_id": user_id}, {"password_hash": 0})
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    # Inject fields used downstream
    user["_id"] = str(user.get("_id", ""))
    return user


def get_current_user_optional(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme)
) -> Optional[dict]:
    """Same as get_current_user but returns None instead of raising if no token."""
    if not credentials:
        return None
    try:
        return get_current_user(credentials)
    except HTTPException:
        return None
