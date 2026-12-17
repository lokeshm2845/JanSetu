"""Load the bundled datasets into Postgres and (re)compute embeddings for the active model."""
import json
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import db
from .embeddings import embed, model_id

DATA = Path(__file__).resolve().parent.parent / "data"


def load_json(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def scheme_passages(s: dict) -> list[tuple[str, str, str]]:
    """Each scheme is indexed as 3 passages: English overview, English details, local-language text."""
    details = (
        f"{s['name_en']}. Benefits: " + "; ".join(s["benefits"]) +
        ". Who can apply: " + "; ".join(s["eligibility"]) + "."
    )
    return [
        ("overview", "en", f"{s['name_en']}. {s['overview']}"),
        ("details", "en", details),
        ("local", s["local"]["lang"], f"{s['name_local']}. {s['local']['text']}"),
    ]


def seed_static() -> None:
    schemes = load_json("schemes.json")
    g = load_json("grievance_data.json")
    with db.conn() as c:
        for s in schemes:
            c.execute(
                """INSERT INTO schemes(id, name_en, name_local, ministry, tags, data)
                   VALUES (%s,%s,%s,%s,%s,%s::jsonb)
                   ON CONFLICT (id) DO UPDATE SET name_en=EXCLUDED.name_en, name_local=EXCLUDED.name_local,
                     ministry=EXCLUDED.ministry, tags=EXCLUDED.tags, data=EXCLUDED.data""",
                (s["id"], s["name_en"], s["name_local"], s["ministry"], s["tags"],
                 json.dumps(s, ensure_ascii=False)),
            )
            existing = {
                (r["kind"], r["text"])
                for r in c.execute("SELECT kind, text FROM scheme_passages WHERE scheme_id=%s", (s["id"],))
            }
            wanted = scheme_passages(s)
            if existing != {(k, t) for k, _, t in wanted}:
                c.execute("DELETE FROM scheme_passages WHERE scheme_id=%s", (s["id"],))
                for kind, lang, text in wanted:
                    c.execute(
                        "INSERT INTO scheme_passages(scheme_id, kind, lang, text) VALUES (%s,%s,%s,%s)",
                        (s["id"], kind, lang, text),
                    )

        for d in g["departments"]:
            c.execute(
                """INSERT INTO departments(id, name_en, name_hi, icon, color) VALUES (%s,%s,%s,%s,%s)
                   ON CONFLICT (id) DO UPDATE SET name_en=EXCLUDED.name_en, name_hi=EXCLUDED.name_hi,
                     icon=EXCLUDED.icon, color=EXCLUDED.color""",
                (d["id"], d["name_en"], d["name_hi"], d["icon"], d["color"]),
            )
        if c.execute("SELECT count(*) AS n FROM dept_examples").fetchone()["n"] == 0:
            for e in g["examples"]:
                c.execute("INSERT INTO dept_examples(dept_id, lang, text) VALUES (%s,%s,%s)",
                          (e["dept"], e["lang"], e["text"]))
        if c.execute("SELECT count(*) AS n FROM urgency_examples").fetchone()["n"] == 0:
            for e in g["urgency"]:
                c.execute("INSERT INTO urgency_examples(level, lang, text) VALUES (%s,%s,%s)",
                          (e["level"], e["lang"], e["text"]))
        if c.execute("SELECT count(*) AS n FROM grievances").fetchone()["n"] == 0:
            rnd = random.Random(7)
            now = datetime.now(timezone.utc)
            seeds = g["seed"]
            # spread the seed complaints over the last 6 days, duplicates arrive later than originals
            times = sorted(now - timedelta(hours=rnd.randint(2, 144)) for _ in seeds)
            for i, (s, t) in enumerate(zip(seeds, times), start=1):
                c.execute(
                    """INSERT INTO grievances(ticket, text, lang, district, dept_id, dept_confidence, status,
                         is_seed, created_at) VALUES (%s,%s,%s,%s,%s,%s,%s,TRUE,%s)""",
                    (f"JS-{1000 + i}", s["text"], s["lang"], s["district"], s["dept"], 1.0,
                     rnd.choice(["open", "open", "in_progress", "resolved"]), t),
                )


def _embed_table(table: str, purpose: str, role: str = "passage") -> int:
    m = model_id()
    with db.conn() as c:
        rows = c.execute(
            f"SELECT id, text FROM {table} WHERE embed_model IS DISTINCT FROM %s ORDER BY id", (m,)
        ).fetchall()
    if not rows:
        return 0
    vecs = embed([r["text"] for r in rows], role, purpose)
    with db.conn() as c:
        with c.cursor() as cur:
            cur.executemany(
                f"UPDATE {table} SET embedding=%s, embed_model=%s WHERE id=%s",
                [(v, m, r["id"]) for r, v in zip(rows, vecs)],
            )
    return len(rows)


def ensure_embeddings() -> dict:
    """Embed anything that has no vector for the active model. Safe to call repeatedly."""
    out = {
        "scheme_passages": _embed_table("scheme_passages", "index:scheme_passages"),
        "dept_examples": _embed_table("dept_examples", "index:dept_examples"),
        "urgency_examples": _embed_table("urgency_examples", "index:urgency_examples"),
        # complaints are short user queries; they are embedded with the query role everywhere
        "grievances": _embed_table("grievances", "index:grievances", role="query"),
    }
    return out
