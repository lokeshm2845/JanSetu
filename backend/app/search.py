"""Scheme finder: cross-lingual semantic search over scheme passages (pgvector cosine)."""
from __future__ import annotations

from collections import defaultdict

import numpy as np

from . import db
from .embeddings import embed_one, model_id
from .lang import detect_lang

# How passage similarities are combined into one scheme score.
W_MAX, W_MEAN = 0.75, 0.25


def rank_schemes(qv: np.ndarray, tags: list[str] | None = None, local_only: bool = False,
                 exclude: set[str] | None = None) -> list[dict]:
    """Rank every scheme against a query vector. No model call here."""
    sql = """
        SELECT p.scheme_id, p.kind, p.lang, p.text, 1 - (p.embedding <=> %(v)s) AS sim
        FROM scheme_passages p JOIN schemes s ON s.id = p.scheme_id
        WHERE p.embed_model = %(m)s
    """
    params = {"v": qv, "m": model_id()}
    if tags:
        sql += " AND s.tags && %(tags)s"
        params["tags"] = tags
    if local_only:
        sql += " AND p.kind = 'local'"
    with db.conn() as c:
        rows = c.execute(sql, params).fetchall()

    by: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        if exclude and r["scheme_id"] in exclude:
            continue
        by[r["scheme_id"]].append(r)
    ranked = []
    for sid, ps in by.items():
        sims = [float(p["sim"]) for p in ps]
        best = max(ps, key=lambda p: p["sim"])
        ranked.append({
            "id": sid,
            "score": W_MAX * max(sims) + W_MEAN * float(np.mean(sims)),
            "best_passage": {"kind": best["kind"], "lang": best["lang"], "text": best["text"],
                             "sim": float(best["sim"])},
        })
    ranked.sort(key=lambda x: x["score"], reverse=True)
    return ranked


def load_schemes(ids: list[str]) -> dict[str, dict]:
    if not ids:
        return {}
    with db.conn() as c:
        rows = c.execute("SELECT id, data FROM schemes WHERE id = ANY(%s)", (ids,)).fetchall()
    return {r["id"]: r["data"] for r in rows}


def search(q: str, tags: list[str] | None, k: int = 8) -> dict:
    stats: dict = {}
    qv = embed_one(q, "query", "search:schemes", stats)   # MODEL CALL (cached)
    ranked = rank_schemes(qv, tags)[:k]
    data = load_schemes([r["id"] for r in ranked])
    top = ranked[0]["score"] if ranked else 1.0
    results = []
    for r in ranked:
        rel = r["score"] / top if top > 0 else 0
        results.append({
            **r,
            "relative": rel,
            "match": "strong" if rel >= 0.97 else "good" if rel >= 0.9 else "possible",
            "scheme": data.get(r["id"]),
        })
    return {"query": q, "query_lang": detect_lang(q), "results": results, "stats": stats}


def scheme_vectors() -> dict[str, np.ndarray]:
    with db.conn() as c:
        rows = c.execute(
            "SELECT scheme_id, embedding FROM scheme_passages WHERE embed_model=%s", (model_id(),)
        ).fetchall()
    acc: dict[str, list] = defaultdict(list)
    for r in rows:
        acc[r["scheme_id"]].append(np.asarray(r["embedding"], dtype=np.float32))
    out = {}
    for sid, vs in acc.items():
        v = np.mean(vs, axis=0)
        out[sid] = v / (np.linalg.norm(v) or 1.0)
    return out


def similar(scheme_id: str, k: int = 4) -> list[dict]:
    """'More like this' from stored vectors only: no model call."""
    vecs = scheme_vectors()
    if scheme_id not in vecs:
        return []
    base = vecs[scheme_id]
    sims = sorted(((float(base @ v), sid) for sid, v in vecs.items() if sid != scheme_id), reverse=True)[:k]
    data = load_schemes([sid for _, sid in sims])
    return [{"id": sid, "sim": s, "name_en": data[sid]["name_en"], "name_local": data[sid]["name_local"],
             "tags": data[sid]["tags"]} for s, sid in sims if sid in data]
