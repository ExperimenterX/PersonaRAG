"""API key generation and constant-time SHA-256 verification."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from typing import Tuple

LIVE_PREFIX = "prag_live_"


def hash_api_key(secret_key: str) -> str:
  return hashlib.sha256(secret_key.encode("utf-8")).hexdigest()


def generate_api_key(prefix: str = LIVE_PREFIX) -> Tuple[str, str, str]:
  secret_key = f"{prefix}{secrets.token_hex(32)}"
  key_prefix = secret_key[:14]
  key_hash = hash_api_key(secret_key)
  return secret_key, key_prefix, key_hash


def verify_api_key_hash(secret_key: str, stored_hash: str) -> bool:
  if not secret_key or not stored_hash:
    return False
  candidate = hash_api_key(secret_key)
  return hmac.compare_digest(candidate, stored_hash)
