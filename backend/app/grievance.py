"""Complaint desk: route to a department from few-shot examples, score urgency, flag repeats.

All of it is plain vector math on Param 2 embeddings. The only model call is embedding the complaint.
"""
from __future__ import annotations

import math
from collections import defaultdict

import numpy as np

from . import db
from .config import settings
from .embeddings import embed_one, model_id
from .lang import detect_lang

TEMPERATURE = 0.03   # softmax temperature over cosine scores


def _vectors(table: str, label_col: str) -> tuple[np.ndarray, list[str]]:
    with db.conn() as c:
        rows = c.execute(
            f"SELECT {label_col} AS label, embedding FROM {table} WHERE embed_model=%s ORDER BY id",
            (model_id(),),
        ).fetchall()
    if not rows:
        return np.zeros((0, 1), dtype=np.float32), []
    return np.stack([np.asarray(r["embedding"], dtype=np.float32) for r in rows]), [r["label"] for r in rows]


def calibration() -> dict:
    cal = db.get_state(f"calibration:{model_id()}") or {}
    return {
        "dup_threshold": cal.get("dup_threshold", settings.dup_threshold_default),
        "review_margin": cal.get("review_margin", settings.review_margin_default),
        "calibrated": bool(cal),
    }


def dept_scores(v: np.ndarray) -> list[tuple[str, float]]:
    """Score = 0.5 * similarity to department centroid + 0.5 * mean of the top-2 example similarities."""
    X, labels = _vectors("dept_examples", "dept_id")
    if not labels:
        return []
    sims = X @ v
    by: dict[str, list[int]] = defaultdict(list)
    for i, lab in enumerate(labels):
        by[lab].append(i)
    out = []
    for d, idx in by.items():
        cent = X[idx].mean(axis=0)
        cent /= np.linalg.norm(cent) or 1.0
        top = np.sort(sims[idx])[::-1][:2]
        out.append((d, 0.5 * float(cent @ v) + 0.5 * float(top.mean())))
    out.sort(key=lambda x: x[1], reverse=True)
    return out


def route(v: np.ndarray) -> dict:
    scores = dept_scores(v)
    if not scores:
        return {"dept_id": None, "confidence": 0.0, "needs_review": True, "top": []}
    raw = np.array([s for _, s in scores])
    p = np.exp((raw - raw.max()) / TEMPERATURE)
    p /= p.sum()
    margin = scores[0][1] - scores[1][1] if len(scores) > 1 else 1.0
    cal = calibration()
    return {
        "dept_id": scores[0][0],
        "confidence": float(p[0]),
        "margin": float(margin),
        "needs_review": bool(margin < cal["review_margin"]),
        "top": [{"dept_id": d, "score": float(s), "prob": float(pp)} for (d, s), pp in zip(scores[:3], p[:3])],
    }


def urgency(v: np.ndarray) -> dict:
    X, labels = _vectors("urgency_examples", "level")
    if not labels:
        return {"level": "normal", "score": 0.5}
    sims = X @ v
    lab = np.array(labels)
    u = float(np.sort(sims[lab == "urgent"])[::-1][:3].mean())
    r = float(np.sort(sims[lab == "routine"])[::-1][:3].mean())
    score = 1 / (1 + math.exp(-(u - r) / 0.02))
    return {"level": "urgent" if score >= 0.6 else "normal", "score": score}


def find_similar(v: np.ndarray, k: int = 5, exclude_id: int | None = None, before=None) -> list[dict]:
    sql = """SELECT g.id, g.ticket, g.text, g.lang, g.district, g.dept_id, g.status, g.created_at,
                    g.duplicate_of, 1 - (g.embedding <=> %(v)s) AS sim
             FROM grievances g WHERE g.embed_model = %(m)s"""
    params = {"v": v, "m": model_id(), "k": k}
    if exclude_id is not None:
        sql += " AND g.id <> %(x)s"
        params["x"] = exclude_id
    if before is not None:
        sql += " AND g.created_at < %(b)s"
        params["b"] = before
    sql += " ORDER BY g.embedding <=> %(v)s LIMIT %(k)s"
    with db.conn() as c:
        rows = c.execute(sql, params).fetchall()
    for r in rows:
        r["sim"] = float(r["sim"])
        r["created_at"] = r["created_at"].isoformat()
    return rows


def analyse(text: str, stats: dict | None = None) -> tuple[np.ndarray, dict]:
    v = embed_one(text, "query", "grievance:analyse", stats)   # MODEL CALL (cached)
    sims = find_similar(v)
    thr = calibration()["dup_threshold"]
    dup = next((s for s in sims if s["sim"] >= thr), None)
    return v, {
        "lang": detect_lang(text),
        "routing": route(v),
        "urgency": urgency(v),
        "similar": sims,
        "duplicate": dup,
        "dup_threshold": thr,
    }


def create(text: str, district: str | None, name: str | None) -> dict:
    stats: dict = {}
    v, a = analyse(text, stats)
    dup = a["duplicate"]
    root = (dup["duplicate_of"] or dup["id"]) if dup else None
    with db.conn() as c:
        nxt = c.execute("SELECT COALESCE(MAX(id), 0) + 1 AS n FROM grievances").fetchone()["n"]
        row = c.execute(
            """INSERT INTO grievances(ticket, text, lang, district, citizen_name, dept_id, dept_confidence,
                   needs_review, urgency, urgency_score, duplicate_of, dup_similarity, embedding, embed_model)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
               RETURNING id, ticket, created_at""",
            (f"JS-{1000 + nxt}", text, a["lang"], district, name, a["routing"]["dept_id"],
             a["routing"]["confidence"], a["routing"]["needs_review"], a["urgency"]["level"],
             a["urgency"]["score"], root, dup["sim"] if dup else None, v, model_id()),
        ).fetchone()
    return {**a, "id": row["id"], "ticket": row["ticket"], "created_at": row["created_at"].isoformat(),
            "duplicate_of": root, "stats": stats}


def reanalyse_seeds() -> None:
    """Fill urgency / duplicate links for bundled seed complaints (no model calls: vectors exist)."""
    m = model_id()
    with db.conn() as c:
        rows = c.execute(
            "SELECT id, embedding, created_at FROM grievances WHERE is_seed AND embed_model=%s ORDER BY created_at",
            (m,),
        ).fetchall()
    thr = calibration()["dup_threshold"]
    for r in rows:
        v = np.asarray(r["embedding"], dtype=np.float32)
        u = urgency(v)
        prev = find_similar(v, k=1, exclude_id=r["id"], before=r["created_at"])
        dup = prev[0] if prev and prev[0]["sim"] >= thr else None
        root = (dup["duplicate_of"] or dup["id"]) if dup else None
        rt = route(v)
        with db.conn() as c:
            c.execute(
                """UPDATE grievances SET urgency=%s, urgency_score=%s, duplicate_of=%s, dup_similarity=%s,
                       needs_review=FALSE, dept_confidence=%s WHERE id=%s""",
                (u["level"], u["score"], root, dup["sim"] if dup else None, rt["confidence"], r["id"]),
            )
