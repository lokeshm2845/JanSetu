"""Theme discovery: k-means (cosine, k-means++ init) over complaint embeddings. Pure numpy, no model."""
from __future__ import annotations

from collections import Counter

import numpy as np

from . import db
from .embeddings import model_id


def kmeans(X: np.ndarray, k: int, iters: int = 50, seed: int = 0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = len(X)
    centers = [X[rng.integers(n)]]
    for _ in range(1, k):
        d = 1 - np.max(X @ np.stack(centers).T, axis=1)
        d = np.clip(d, 0, None) ** 2
        p = d / d.sum() if d.sum() > 0 else np.full(n, 1 / n)
        centers.append(X[rng.choice(n, p=p)])
    C = np.stack(centers)
    labels = np.zeros(n, dtype=int)
    for _ in range(iters):
        new = np.argmax(X @ C.T, axis=1)
        if _ and np.array_equal(new, labels):
            break
        labels = new
        for j in range(k):
            m = X[labels == j]
            if len(m):
                c = m.mean(axis=0)
                C[j] = c / (np.linalg.norm(c) or 1.0)
    return labels


def themes(max_k: int = 8) -> list[dict]:
    with db.conn() as c:
        rows = c.execute(
            """SELECT g.id, g.ticket, g.text, g.lang, g.district, g.dept_id, g.embedding
               FROM grievances g WHERE g.embed_model=%s ORDER BY g.id""",
            (model_id(),),
        ).fetchall()
    if len(rows) < 4:
        return []
    X = np.stack([np.asarray(r["embedding"], dtype=np.float32) for r in rows])
    k = int(min(max_k, max(2, round(np.sqrt(len(rows) / 2)))))
    labels = kmeans(X, k)
    out = []
    for j in range(k):
        idx = np.where(labels == j)[0]
        if not len(idx):
            continue
        cent = X[idx].mean(axis=0)
        cent /= np.linalg.norm(cent) or 1.0
        order = idx[np.argsort(-(X[idx] @ cent))]
        members = [rows[i] for i in order]
        depts = Counter(m["dept_id"] for m in members)
        out.append({
            "size": len(idx),
            "cohesion": float((X[idx] @ cent).mean()),
            "top_dept": depts.most_common(1)[0][0],
            "depts": dict(depts),
            "langs": dict(Counter(m["lang"] for m in members)),
            "districts": dict(Counter(m["district"] for m in members if m["district"]).most_common(4)),
            "examples": [{"id": m["id"], "ticket": m["ticket"], "text": m["text"], "lang": m["lang"]}
                         for m in members[:3]],
        })
    out.sort(key=lambda t: t["size"], reverse=True)
    return out
