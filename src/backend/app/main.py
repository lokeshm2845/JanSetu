"""JanSetu API (FastAPI)."""
from __future__ import annotations

import asyncio
import json
import threading
import traceback
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import db, evaluate, grievance, search, seed, snapshot, themes
from .config import settings
from .embeddings import EmbeddingError, model_id, using_param2
from .lang import LANG_NAMES

STATUS = {"phase": "starting", "detail": "", "error": None}


def _bootstrap() -> None:
    try:
        STATUS.update(phase="indexing", detail="Importing cached vectors")
        n = snapshot.import_()
        STATUS["detail"] = f"Imported {n} cached vectors; embedding corpus with {model_id()}"
        counts = seed.ensure_embeddings()
        STATUS["detail"] = f"Embedded {counts}"
        if db.get_state(f"eval:{model_id()}") is None:
            STATUS.update(phase="evaluating", detail="Running evaluation and calibrating thresholds")
            evaluate.run()
        grievance.reanalyse_seeds()
        STATUS.update(phase="ready", detail="", error=None)
    except Exception as e:  # keep the API up; the UI shows the error
        traceback.print_exc()
        STATUS.update(phase="error", error=str(e))


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    seed.seed_static()
    threading.Thread(target=_bootstrap, daemon=True).start()
    yield


app = FastAPI(title="JanSetu API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(EmbeddingError)
async def embedding_error(_, exc: EmbeddingError):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


# ------------------------------------------------------------------ live updates (WebSocket)
class Hub:
    def __init__(self):
        self.clients: set[WebSocket] = set()

    async def join(self, ws: WebSocket):
        await ws.accept()
        self.clients.add(ws)

    def leave(self, ws: WebSocket):
        self.clients.discard(ws)

    async def broadcast(self, msg: dict):
        data = json.dumps(msg, ensure_ascii=False, default=str)
        for ws in list(self.clients):
            try:
                await ws.send_text(data)
            except Exception:
                self.leave(ws)


hub = Hub()


@app.websocket("/api/ws")
async def ws_endpoint(ws: WebSocket):
    await hub.join(ws)
    try:
        while True:
            await ws.receive_text()  # keep-alive pings from the client
    except WebSocketDisconnect:
        hub.leave(ws)


# ------------------------------------------------------------------ meta
@app.get("/api/health")
def health():
    with db.conn() as c:
        counts = c.execute(
            """SELECT (SELECT count(*) FROM schemes) AS schemes,
                      (SELECT count(*) FROM scheme_passages WHERE embed_model=%(m)s) AS passages_indexed,
                      (SELECT count(*) FROM scheme_passages) AS passages,
                      (SELECT count(*) FROM grievances) AS grievances,
                      (SELECT count(*) FROM embedding_cache) AS cached_vectors""",
            {"m": model_id()},
        ).fetchone()
    return {
        "status": STATUS["phase"], "detail": STATUS["detail"], "error": STATUS["error"],
        "model": model_id(), "dev_mode": not using_param2(), "counts": counts,
        "calibration": grievance.calibration(),
    }


@app.get("/api/meta")
def meta():
    with db.conn() as c:
        depts = c.execute("SELECT id, name_en, name_hi, icon, color FROM departments ORDER BY name_en").fetchall()
        tags = c.execute("SELECT DISTINCT unnest(tags) AS t FROM schemes ORDER BY 1").fetchall()
    return {"departments": depts, "tags": [t["t"] for t in tags], "languages": LANG_NAMES}


# ------------------------------------------------------------------ schemes
class SearchReq(BaseModel):
    q: str = Field(min_length=2, max_length=1000)
    tags: list[str] | None = None
    k: int = Field(8, ge=1, le=20)


@app.post("/api/schemes/search")
def scheme_search(req: SearchReq):
    return search.search(req.q, req.tags or None, req.k)


@app.get("/api/schemes")
def scheme_list():
    with db.conn() as c:
        rows = c.execute("SELECT data FROM schemes ORDER BY name_en").fetchall()
    return [r["data"] for r in rows]


@app.get("/api/schemes/{sid}")
def scheme_get(sid: str):
    d = search.load_schemes([sid]).get(sid)
    if not d:
        raise HTTPException(404, "Scheme not found")
    return {"scheme": d, "similar": search.similar(sid)}


# ------------------------------------------------------------------ grievances
class GrievanceReq(BaseModel):
    text: str = Field(min_length=8, max_length=2000)
    district: str | None = Field(None, max_length=80)
    name: str | None = Field(None, max_length=80)


class GrievanceUpdate(BaseModel):
    status: str | None = Field(None, pattern="^(open|in_progress|resolved)$")
    dept_id: str | None = None


@app.post("/api/grievances")
async def grievance_create(req: GrievanceReq):
    res = await run_in_threadpool(grievance.create, req.text.strip(), req.district, req.name)
    item = await run_in_threadpool(_grievance_row, res["id"])
    await hub.broadcast({"type": "grievance:new", "item": item})
    return res


@app.post("/api/grievances/preview")
def grievance_preview(req: GrievanceReq):
    stats: dict = {}
    _, a = grievance.analyse(req.text.strip(), stats)
    return {**a, "stats": stats}


def _grievance_row(gid: int) -> dict:
    with db.conn() as c:
        r = c.execute(
            """SELECT g.id, g.ticket, g.text, g.lang, g.district, g.dept_id, g.dept_confidence, g.needs_review,
                      g.urgency, g.urgency_score, g.duplicate_of, d.ticket AS duplicate_ticket, g.dup_similarity,
                      g.status, g.created_at
               FROM grievances g LEFT JOIN grievances d ON d.id = g.duplicate_of WHERE g.id=%s""",
            (gid,),
        ).fetchone()
    if r:
        r["created_at"] = r["created_at"].isoformat()
    return r


@app.get("/api/grievances")
def grievance_list(limit: int = 60, dept: str | None = None, status: str | None = None):
    sql = """SELECT g.id, g.ticket, g.text, g.lang, g.district, g.dept_id, g.dept_confidence, g.needs_review,
                    g.urgency, g.urgency_score, g.duplicate_of, d.ticket AS duplicate_ticket, g.dup_similarity,
                    g.status, g.created_at,
                    (SELECT count(*) FROM grievances x WHERE x.duplicate_of = g.id) AS repeat_count
             FROM grievances g LEFT JOIN grievances d ON d.id = g.duplicate_of WHERE TRUE"""
    params: list = []
    if dept:
        sql += " AND g.dept_id=%s"; params.append(dept)
    if status:
        sql += " AND g.status=%s"; params.append(status)
    sql += " ORDER BY g.created_at DESC LIMIT %s"
    params.append(min(max(limit, 1), 500))
    with db.conn() as c:
        rows = c.execute(sql, params).fetchall()
    for r in rows:
        r["created_at"] = r["created_at"].isoformat()
    return rows


@app.patch("/api/grievances/{gid}")
async def grievance_update(gid: int, req: GrievanceUpdate):
    with db.conn() as c:
        if req.status:
            c.execute("UPDATE grievances SET status=%s WHERE id=%s", (req.status, gid))
        if req.dept_id:
            c.execute("UPDATE grievances SET dept_id=%s, needs_review=FALSE WHERE id=%s", (req.dept_id, gid))
    item = _grievance_row(gid)
    if not item:
        raise HTTPException(404, "Not found")
    await hub.broadcast({"type": "grievance:update", "item": item})
    return item


# ------------------------------------------------------------------ insights
@app.get("/api/insights")
def insights():
    with db.conn() as c:
        by_dept = c.execute("SELECT dept_id, count(*) AS n FROM grievances GROUP BY 1 ORDER BY 2 DESC").fetchall()
        by_lang = c.execute("SELECT lang, count(*) AS n FROM grievances GROUP BY 1 ORDER BY 2 DESC").fetchall()
        by_status = c.execute("SELECT status, count(*) AS n FROM grievances GROUP BY 1").fetchall()
        by_district = c.execute(
            "SELECT district, count(*) AS n FROM grievances WHERE district IS NOT NULL AND district<>'' "
            "GROUP BY 1 ORDER BY 2 DESC LIMIT 8").fetchall()
        totals = c.execute(
            """SELECT count(*) AS total,
                      count(*) FILTER (WHERE duplicate_of IS NOT NULL) AS repeats,
                      count(*) FILTER (WHERE urgency='urgent') AS urgent,
                      count(*) FILTER (WHERE needs_review) AS review,
                      count(*) FILTER (WHERE status<>'resolved') AS open
               FROM grievances""").fetchone()
        daily = c.execute(
            """SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, count(*) AS n
               FROM grievances WHERE created_at > now() - interval '7 days' GROUP BY 1 ORDER BY 1""").fetchall()
    return {"totals": totals, "by_dept": by_dept, "by_lang": by_lang, "by_status": by_status,
            "by_district": by_district, "daily": daily, "themes": themes.themes()}


# ------------------------------------------------------------------ evaluation & transparency
@app.get("/api/eval")
def eval_get():
    return db.get_state(f"eval:{model_id()}") or {}


@app.post("/api/eval/run")
async def eval_run():
    res = await run_in_threadpool(evaluate.run)
    await run_in_threadpool(grievance.reanalyse_seeds)
    return res


@app.get("/api/model-calls")
def model_calls():
    with db.conn() as c:
        summary = c.execute(
            """SELECT purpose, model, count(*) AS calls, sum(n_texts) AS texts, round(avg(ms)) AS avg_ms,
                      count(*) FILTER (WHERE NOT ok) AS errors
               FROM model_calls GROUP BY 1, 2 ORDER BY 3 DESC""").fetchall()
        recent = c.execute(
            "SELECT at, purpose, model, n_texts, ms, ok, error FROM model_calls ORDER BY id DESC LIMIT 25").fetchall()
        cache = c.execute("SELECT count(*) AS n FROM embedding_cache").fetchone()["n"]
    for r in recent:
        r["at"] = r["at"].isoformat()
    for s in summary:
        s["avg_ms"] = float(s["avg_ms"] or 0)
    return {"model": model_id(), "dev_mode": not using_param2(), "summary": summary, "recent": recent,
            "cached_vectors": cache, "endpoint": settings.param_api_url if using_param2() else None}
