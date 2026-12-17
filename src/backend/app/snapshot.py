"""
Export / import the embedding cache so the demo keeps working after the event API window closes.

  docker compose exec backend python -m app.snapshot export   -> snapshots/embedding_cache.jsonl.gz
  (on every start-up the backend imports that file automatically if it exists)

Only vectors already produced by Param 2 Embedding are stored. Nothing here calls a model.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np

from . import db

PATH = Path(__file__).resolve().parent.parent / "snapshots" / "embedding_cache.jsonl.gz"


def export(path: Path = PATH) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with db.conn() as c, gzip.open(path, "wt", encoding="utf-8") as f:
        for r in c.execute("SELECT key, model, embedding FROM embedding_cache WHERE model <> 'dev-hash'"):
            f.write(json.dumps({"k": r["key"], "m": r["model"],
                                "v": np.round(np.asarray(r["embedding"]), 6).tolist()}) + "\n")
            n += 1
    return n


def import_(path: Path = PATH) -> int:
    if not path.exists():
        return 0
    rows = []
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            d = json.loads(line)
            rows.append((d["k"], d["m"], np.asarray(d["v"], dtype=np.float32)))
    with db.conn() as c:
        with c.cursor() as cur:
            cur.executemany(
                "INSERT INTO embedding_cache(key, model, embedding) VALUES (%s,%s,%s) ON CONFLICT (key) DO NOTHING",
                rows,
            )
    return len(rows)


if __name__ == "__main__":
    db.init_db()
    cmd = sys.argv[1] if len(sys.argv) > 1 else "export"
    if cmd == "export":
        print(f"exported {export()} vectors to {PATH}")
    else:
        print(f"imported {import_()} vectors from {PATH}")
