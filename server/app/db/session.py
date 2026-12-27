"""MySQL database engine caching, schema bootstrap, and health check helpers."""

from __future__ import annotations

from typing import Generator, Optional

from server.app.core.config import get_settings

_ENGINE = None
_SESSION_FACTORY = None


def get_mysql_engine():
  global _ENGINE
  if _ENGINE is not None:
    return _ENGINE
  settings = get_settings()
  if not settings.mysql_url:
    raise RuntimeError("MYSQL_URL is not configured. Set MYSQL_URL in environment variables.")
  from sqlalchemy import create_engine  # type: ignore

  _ENGINE = create_engine(
      settings.mysql_url,
      pool_pre_ping=True,
      pool_recycle=1800,
      future=True,
  )
  return _ENGINE


def get_session_factory():
  global _SESSION_FACTORY
  if _SESSION_FACTORY is None:
    from sqlalchemy.orm import sessionmaker  # type: ignore

    _SESSION_FACTORY = sessionmaker(autocommit=False, autoflush=False, bind=get_mysql_engine())
  return _SESSION_FACTORY


def init_schema() -> None:
  """Create any missing tables in MySQL (idempotent)."""
  from server.app.db.models import Base

  engine = get_mysql_engine()
  Base.metadata.create_all(bind=engine)


def ping_mysql() -> dict:
  settings = get_settings()
  if not settings.mysql_url:
    return {"configured": False, "status": "unconfigured"}
  try:
    from sqlalchemy import text  # type: ignore

    engine = get_mysql_engine()
    with engine.connect() as conn:
      conn.execute(text("SELECT 1"))
    return {"configured": True, "status": "up"}
  except Exception as err:
    return {"configured": True, "status": "error", "error": str(err)[:160]}


def get_db_session() -> Generator:
  factory = get_session_factory()
  db = factory()
  try:
    yield db
  finally:
    db.close()


def open_optional_session() -> Optional[object]:
  settings = get_settings()
  if not settings.mysql_url:
    return None
  return get_session_factory()()
