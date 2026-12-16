"""
THE ONLY PLACE IN JANSETU THAT CALLS AN AI MODEL.

Every vector in the product comes from `embed()` below, which calls the Param 2 Embedding API
(`_call_param2`). Nothing else in the codebase talks to any model: no LLM, no other embedding
model, no re-ranker, no translation or speech model. Each real network call is logged to the
`model_calls` table and shown live in the UI (Transparency page) and at GET /api/model-calls.

Results are cached in Postgres (`embedding_cache`) keyed by model + role + text, so the same text
is never sent twice. This keeps API usage low and lets the demo keep working for cached text.

DEV MODE: when PARAM_API_KEY is empty, a deterministic character n-gram hashing vectoriser is used
instead so the UI can be developed offline. It is not a learned model, it is labelled "dev-hash"
everywhere, and the UI shows a DEV MODE banner while it is active.
"""
from __future__ import annotations

import hashlib
import math
import time
from typing import Iterable, Literal

import httpx
import numpy as np

from . import db
from .config import settings

Role = Literal["query", "passage"]


class EmbeddingError(RuntimeError):
    pass


def using_param2() -> bool:
    return bool(settings.param_api_key.strip())


def model_id() -> str:
    if using_param2():
        return f"param2:{settings.param_model}"
    if settings.allow_dev_fallback:
        return "dev-hash"
    raise EmbeddingError("PARAM_API_KEY is not set. Add it to the .env file at the repo root.")


def _normalize(m: np.ndarray) -> np.ndarray:
    n = np.linalg.norm(m, axis=-1, keepdims=True)
    n[n == 0] = 1.0
    return m / n


# --------------------------------------------------------------------------------------------
# Param 2 Embedding API call  (MODEL CALL #1 - the only kind there is)
# --------------------------------------------------------------------------------------------
def _find_vectors(obj) -> list[list[float]] | None:
    """Accept the common embedding response shapes without knowing the exact API in advance."""
    if isinstance(obj, list) and obj and all(isinstance(v, (int, float)) for v in obj):
        return [obj]
    if isinstance(obj, list) and obj and all(
        isinstance(v, list) and v and isinstance(v[0], (int, float)) for v in obj
    ):
        return obj
    if isinstance(obj, list) and obj and all(isinstance(v, dict) for v in obj):
        items = sorted(obj, key=lambda d: d.get("index", 0))
        out = []
        for it in items:
            vec = it.get("embedding") or it.get("vector") or it.get("embeddings")
            if vec is None:
                return None
            out.append(vec)
        return out
    if isinstance(obj, dict):
        for k in ("data", "embeddings", "embedding", "vectors", "output", "result", "results"):
            if k in obj:
                found = _find_vectors(obj[k])
                if found:
                    return found
    return None


# One shared HTTPS client: keeps the TLS connection to the Param 2 API open between calls,
# so each search does not pay for a new TCP + TLS handshake.
_client: httpx.Client | None = None


def _http() -> httpx.Client:
    global _client
    if _client is None:
        _client = httpx.Client(
            timeout=settings.param_timeout_s,
            limits=httpx.Limits(max_keepalive_connections=8, max_connections=16, keepalive_expiry=120),
        )
    return _client


def _call_param2(texts: list[str], purpose: str) -> np.ndarray:
    headers = {"Content-Type": "application/json"}
    prefix = settings.param_auth_prefix.strip()
    key = settings.param_api_key.strip()
    headers[settings.param_auth_header] = f"{prefix} {key}" if prefix else key
    payload = {settings.param_input_field: texts}
    if settings.param_model:
        payload["model"] = settings.param_model

    t0 = time.perf_counter()
    err = None
    vecs = None
    for attempt in range(4):
        try:
            r = _http().post(settings.param_api_url, json=payload, headers=headers)
            if r.status_code == 429 or r.status_code >= 500:
                raise EmbeddingError(f"HTTP {r.status_code}: {r.text[:200]}")
            if r.status_code >= 400:
                err = f"HTTP {r.status_code}: {r.text[:300]}"
                break  # client error: retrying will not help
            vecs = _find_vectors(r.json())
            if vecs is None or len(vecs) != len(texts):
                err = f"Unexpected response shape: {r.text[:300]}"
                break
            err = None
            break
        except (httpx.HTTPError, EmbeddingError, ValueError) as e:
            err = str(e)
            time.sleep(1.5 * (attempt + 1))
    ms = int((time.perf_counter() - t0) * 1000)
    _log_call(purpose, model_id(), len(texts), ms, err is None, err)
    if err is not None:
        raise EmbeddingError(f"Param 2 Embedding API error: {err}")
    return np.asarray(vecs, dtype=np.float32)


# --------------------------------------------------------------------------------------------
# DEV MODE vectoriser (not a model): signed hashing of character 2-4 grams
# --------------------------------------------------------------------------------------------
DEV_DIM = 768


def _dev_hash(texts: list[str]) -> np.ndarray:
    out = np.zeros((len(texts), DEV_DIM), dtype=np.float32)
    for i, t in enumerate(texts):
        s = f" {' '.join(t.lower().split())} "
        counts: dict[int, float] = {}
        for n in (2, 3, 4):
            for j in range(len(s) - n + 1):
                h = int.from_bytes(hashlib.blake2b(s[j:j + n].encode(), digest_size=8).digest(), "little")
                idx = h % DEV_DIM
                sign = 1.0 if (h >> 63) & 1 else -1.0
                counts[idx] = counts.get(idx, 0.0) + sign
        for idx, c in counts.items():
            out[i, idx] = math.copysign(math.log1p(abs(c)), c)
    return out


# --------------------------------------------------------------------------------------------
# Public API
# --------------------------------------------------------------------------------------------
def _log_call(purpose: str, model: str, n: int, ms: int, ok: bool, error: str | None) -> None:
    try:
        with db.conn() as c:
            c.execute(
                "INSERT INTO model_calls(purpose, model, n_texts, ms, ok, error) VALUES (%s,%s,%s,%s,%s,%s)",
                (purpose, model, n, ms, ok, error),
            )
    except Exception:
        pass


def _prefix(role: Role) -> str:
    return settings.param_query_prefix if role == "query" else settings.param_passage_prefix


def _key(model: str, role: Role, text: str) -> str:
    return hashlib.sha256(f"{model}\x1f{role}\x1f{_prefix(role)}\x1f{text}".encode()).hexdigest()


def embed(texts: Iterable[str], role: Role, purpose: str, stats: dict | None = None) -> np.ndarray:
    """Return L2-normalised vectors (n, d). Uses the cache; calls Param 2 only for unseen texts."""
    texts = [t.strip() for t in texts]
    if not texts:
        return np.zeros((0, 1), dtype=np.float32)
    model = model_id()
    keys = [_key(model, role, t) for t in texts]

    found: dict[str, np.ndarray] = {}
    with db.conn() as c:
        rows = c.execute(
            "SELECT key, embedding FROM embedding_cache WHERE key = ANY(%s)", (list(set(keys)),)
        ).fetchall()
    for r in rows:
        found[r["key"]] = np.asarray(r["embedding"], dtype=np.float32)

    missing = []
    seen = set()
    for k, t in zip(keys, texts):
        if k not in found and k not in seen:
            missing.append((k, t))
            seen.add(k)

    if stats is not None:
        stats["model"] = model
        stats["texts"] = len(texts)
        stats["cached"] = len(texts) - len(missing)
        stats["api_texts"] = len(missing)
        stats["api_calls"] = 0
    t_start = time.perf_counter()
    bs = max(1, settings.param_batch_size)
    for i in range(0, len(missing), bs):
        chunk = missing[i:i + bs]
        batch = [_prefix(role) + t for _, t in chunk]
        if model == "dev-hash":
            t0 = time.perf_counter()
            vecs = _dev_hash(batch)
            _log_call(purpose, model, len(batch), int((time.perf_counter() - t0) * 1000), True, None)
        else:
            vecs = _call_param2(batch, purpose)
        vecs = _normalize(vecs)
        with db.conn() as c:
            with c.cursor() as cur:
                cur.executemany(
                    "INSERT INTO embedding_cache(key, model, embedding) VALUES (%s,%s,%s) "
                    "ON CONFLICT (key) DO NOTHING",
                    [(k, model, v) for (k, _), v in zip(chunk, vecs)],
                )
        for (k, _), v in zip(chunk, vecs):
            found[k] = v
        if stats is not None:
            stats["api_calls"] += 1
    if stats is not None:
        stats["ms"] = int((time.perf_counter() - t_start) * 1000)

    return _normalize(np.stack([found[k] for k in keys]))


def embed_one(text: str, role: Role, purpose: str, stats: dict | None = None) -> np.ndarray:
    return embed([text], role, purpose, stats)[0]
