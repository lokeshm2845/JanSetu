"""PostgreSQL + pgvector access. Plain SQL through psycopg 3, no ORM."""
import json
import time

import psycopg
from pgvector.psycopg import register_vector
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .config import settings

SCHEMA = """
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS schemes (
    id          TEXT PRIMARY KEY,
    name_en     TEXT NOT NULL,
    name_local  TEXT,
    ministry    TEXT,
    tags        TEXT[] NOT NULL DEFAULT '{}',
    data        JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS scheme_passages (
    id          SERIAL PRIMARY KEY,
    scheme_id   TEXT NOT NULL REFERENCES schemes(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL,          -- overview | details | local
    lang        TEXT NOT NULL,
    text        TEXT NOT NULL,
    embedding   vector,
    embed_model TEXT
);
CREATE INDEX IF NOT EXISTS scheme_passages_scheme_idx ON scheme_passages(scheme_id);

CREATE TABLE IF NOT EXISTS departments (
    id      TEXT PRIMARY KEY,
    name_en TEXT NOT NULL,
    name_hi TEXT NOT NULL,
    icon    TEXT,
    color   TEXT
);

CREATE TABLE IF NOT EXISTS dept_examples (
    id          SERIAL PRIMARY KEY,
    dept_id     TEXT NOT NULL REFERENCES departments(id),
    lang        TEXT NOT NULL,
    text        TEXT NOT NULL,
    embedding   vector,
    embed_model TEXT
);

CREATE TABLE IF NOT EXISTS urgency_examples (
    id          SERIAL PRIMARY KEY,
    level       TEXT NOT NULL,          -- urgent | routine
    lang        TEXT NOT NULL,
    text        TEXT NOT NULL,
    embedding   vector,
    embed_model TEXT
);

CREATE TABLE IF NOT EXISTS grievances (
    id              SERIAL PRIMARY KEY,
    ticket          TEXT UNIQUE NOT NULL,
    text            TEXT NOT NULL,
    lang            TEXT,
    district        TEXT,
    citizen_name    TEXT,
    dept_id         TEXT REFERENCES departments(id),
    dept_confidence REAL,
    needs_review    BOOLEAN NOT NULL DEFAULT FALSE,
    urgency         TEXT,
    urgency_score   REAL,
    duplicate_of    INTEGER REFERENCES grievances(id),
    dup_similarity  REAL,
    status          TEXT NOT NULL DEFAULT 'open',
    is_seed         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    embedding       vector,
    embed_model     TEXT
);
CREATE INDEX IF NOT EXISTS grievances_created_idx ON grievances(created_at DESC);

CREATE TABLE IF NOT EXISTS embedding_cache (
    key         TEXT PRIMARY KEY,
    model       TEXT NOT NULL,
    embedding   vector NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS model_calls (
    id          SERIAL PRIMARY KEY,
    at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    purpose     TEXT NOT NULL,
    model       TEXT NOT NULL,
    n_texts     INTEGER NOT NULL,
    ms          INTEGER NOT NULL,
    ok          BOOLEAN NOT NULL,
    error       TEXT
);

CREATE TABLE IF NOT EXISTS app_state (
    key   TEXT PRIMARY KEY,
    value JSONB NOT NULL
);
"""

pool: ConnectionPool | None = None


def _configure(conn: psycopg.Connection) -> None:
    register_vector(conn)


def init_db(retries: int = 30) -> None:
    """Create the schema (waits for Postgres to come up), then open the pool."""
    global pool
    last = None
    for _ in range(retries):
        try:
            with psycopg.connect(settings.database_url, autocommit=True) as conn:
                conn.execute(SCHEMA)
            break
        except psycopg.OperationalError as e:  # database still starting
            last = e
            time.sleep(2)
    else:
        raise RuntimeError(f"Database not reachable: {last}")

    pool = ConnectionPool(
        settings.database_url,
        min_size=1,
        max_size=10,
        configure=_configure,
        kwargs={"row_factory": dict_row, "autocommit": True},
        open=True,
    )


def conn():
    assert pool is not None, "init_db() was not called"
    return pool.connection()


def get_state(key: str, default=None):
    with conn() as c:
        row = c.execute("SELECT value FROM app_state WHERE key=%s", (key,)).fetchone()
    return row["value"] if row else default


def set_state(key: str, value) -> None:
    with conn() as c:
        c.execute(
            "INSERT INTO app_state(key, value) VALUES (%s, %s::jsonb) "
            "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
            (key, json.dumps(value, ensure_ascii=False)),
        )
