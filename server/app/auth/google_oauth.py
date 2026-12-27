"""Google OAuth ID token verification for FastAPI."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from server.app.core.config import get_settings


@dataclass
class VerifiedGoogleUser:
  sub: str
  email: str
  name: str
  picture: Optional[str] = None


def verify_google_id_token(id_token: str) -> VerifiedGoogleUser:
  settings = get_settings()
  if not settings.google_client_id:
    raise RuntimeError("GOOGLE_CLIENT_ID is not configured.")

  from google.auth.transport import requests as google_requests  # type: ignore
  from google.oauth2 import id_token as google_id_token  # type: ignore

  payload = google_id_token.verify_oauth2_token(
      id_token,
      google_requests.Request(),
      settings.google_client_id,
  )
  if not payload.get("email_verified", False):
    raise ValueError("Google account email is not verified.")

  return VerifiedGoogleUser(
      sub=str(payload["sub"]),
      email=str(payload["email"]).lower(),
      name=str(payload.get("name") or payload["email"].split("@")[0]),
      picture=payload.get("picture"),
  )
