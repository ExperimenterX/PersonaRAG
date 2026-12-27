"""Redis-backed sliding-window rate limiter scoped to (user, api_key, kb, assistant).

Enforces 10 requests per minute per user per API key, scoped to each API key,
knowledge base, and assistant. Falls back to an in-memory sliding window only
when REDIS_URL is unconfigured (for local unit tests / prototype runs).
"""

from __future__ import annotations

import math
import time
import uuid
from dataclasses import dataclass
from typing import Dict, List, Optional


@dataclass(frozen=True)
class RateLimitDecision:
  allowed: bool
  limit: int
  remaining: int
  retry_after_sec: int
  scope_key: str


class ScopedRedisRateLimiter:
  def __init__(
      self,
      redis_client=None,
      limit_rpm: int = 10,
      window_sec: int = 60,
  ):
    self._redis = redis_client
    self.limit_rpm = max(1, limit_rpm)
    self.window_sec = window_sec
    self._memory_buckets: Dict[str, List[float]] = {}

  @staticmethod
  def build_scope_key(
      user_id: str,
      api_key_id: str,
      kb_id: str,
      assistant_id: str,
  ) -> str:
    return f"rl:{user_id}:{api_key_id}:{kb_id}:{assistant_id}"

  def check(
      self,
      user_id: str,
      api_key_id: str,
      kb_id: str,
      assistant_id: str,
      now: Optional[float] = None,
  ) -> RateLimitDecision:
    ts = time.time() if now is None else now
    cutoff = ts - self.window_sec
    scope_key = self.build_scope_key(user_id, api_key_id, kb_id, assistant_id)

    if self._redis is not None:
      pipe = self._redis.pipeline()
      pipe.zremrangebyscore(scope_key, 0, cutoff)
      pipe.zcard(scope_key)
      _, current_count = pipe.execute()

      if current_count >= self.limit_rpm:
        oldest = self._redis.zrange(scope_key, 0, 0, withscores=True)
        reset_at = (oldest[0][1] + self.window_sec) if oldest else (ts + self.window_sec)
        retry_after = max(1, math.ceil(reset_at - ts))
        return RateLimitDecision(False, self.limit_rpm, 0, retry_after, scope_key)

      member = f"{ts}:{uuid.uuid4().hex[:8]}"
      pipe = self._redis.pipeline()
      pipe.zadd(scope_key, {member: ts})
      pipe.expire(scope_key, self.window_sec + 5)
      pipe.execute()

      remaining = max(0, self.limit_rpm - (current_count + 1))
      return RateLimitDecision(True, self.limit_rpm, remaining, 0, scope_key)

    # In-memory fallback when Redis is not connected
    bucket = [entry for entry in self._memory_buckets.get(scope_key, []) if entry > cutoff]
    if len(bucket) >= self.limit_rpm:
      retry_after = max(1, math.ceil((bucket[0] + self.window_sec) - ts))
      self._memory_buckets[scope_key] = bucket
      return RateLimitDecision(False, self.limit_rpm, 0, retry_after, scope_key)

    bucket.append(ts)
    self._memory_buckets[scope_key] = bucket
    remaining = max(0, self.limit_rpm - len(bucket))
    return RateLimitDecision(True, self.limit_rpm, remaining, 0, scope_key)
