# JanSetu · जनसेतु — Every citizen. Every language. One bridge.

**BharatGen Embeddathon 2026 · Team Vertex Victors (Team ID `TM-5481CAF4BB6`)**

**Live demo:** https://jansetu.duckdns.org · **Demo video (2 min):** [watch](https://drive.google.com/file/d/12qVS7FpDx4CPfElScrAU2NF7z73Jkisf/view?usp=sharing) · **Presentation:** [slides](https://drive.google.com/file/d/1l6-IVGUBHrGMlO1tUOmlsyLyvR-HYKX_/view?usp=sharing) · **Evaluation:** [evaluation/](evaluation/)

JanSetu helps people in India get help from the government **in whatever language they think in**:

1. **Find schemes** — a citizen describes their situation in their own words (Hindi, Tamil, Bengali, Hinglish, …) and gets the central government schemes that fit, even when the scheme text is written in another language. Every result shows *which passage matched and in which language*, plus benefits, eligibility, documents, how to apply and the official link.
2. **Raise a complaint** — a complaint written in any language is **routed to the right department** (from just 5 examples per department), given an **urgency score**, and **linked to earlier complaints that say the same thing**, even across languages (a Hindi complaint about Hadapsar water supply is linked to the Marathi one filed two days ago).
3. **Officer dashboard (live)** — complaints stream in over WebSocket; counts by department and language; **themes** discovered by grouping complaints by meaning; one-click reassign / resolve.
4. **Evaluation & transparency pages** — built-in test sets, metrics against a keyword-search baseline, and a live log of every model call.

> **The only AI model inside JanSetu is Param 2 Embedding.** No LLM, no other embedding model, no re-ranker, no translation or speech model. JanSetu never generates text, so it cannot invent a scheme or a rule: it only finds and shows real content.

---

## Why it matters for India

* 22 scheduled languages, but most scheme information is written in English or Hindi. A farmer in Odisha or a widow in Tamil Nadu should not need to know the scheme's name, or the language it is written in, to find it.
* Grievance cells receive the same complaint many times in different languages, and often route it to the wrong department. Linking repeats and routing by meaning saves officers time and gets problems fixed faster.

## Model calls (complete list, as required by the rules)

Every model call goes through **one function**: [`src/backend/app/embeddings.py`](src/backend/app/embeddings.py) → `embed()` → `_call_param2()` → `POST {PARAM_API_URL}` (Param 2 Embedding). Each network call is logged in the `model_calls` table and shown live on the *How it works* page and at `GET /api/model-calls`.

| # | When | Where in code | What is sent to Param 2 Embedding | Role | Log tag |
|---|------|---------------|-----------------------------------|------|---------|
| 1 | Citizen searches for schemes | `search.py → search()` via `POST /api/schemes/search` | the question text (1 text) | query | `search:schemes` |
| 2 | Citizen files a complaint | `grievance.py → analyse()` via `POST /api/grievances` (and `/preview`) | the complaint text (1 text) | query | `grievance:analyse` |
| 3 | Start-up indexing (once per model) | `seed.py → ensure_embeddings()` | 126 scheme passages, 50 department examples, 16 urgency examples, seed complaints | passage / query | `index:*` |
| 4 | Evaluation (start-up once, or button / CLI) | `evaluate.py → run()` | 55 test questions, 40 test complaints, 28 seed complaints | query | `eval:*` |
| 5 | Connectivity check (manual CLI only) | `check_api.py` | 3 fixed sentences | — | `check_api` |

**Nothing else calls a model.** Everything after embedding is transparent math:
* cosine similarity in Postgres (`pgvector`, `<=>` operator);
* department routing = 0.5 × similarity to department centroid + 0.5 × mean of the 2 closest examples, softmax for confidence;
* urgency = similarity to urgent vs routine examples;
* repeat detection = nearest earlier complaint above a calibrated threshold;
* themes = k-means (numpy) on stored vectors;
* "similar schemes" = comparison of stored scheme vectors (no call);
* language labels = Unicode script ranges (no model).

All vectors are cached in Postgres (`embedding_cache`, key = model + role + text), so repeated text never costs a second call.

**DEV MODE:** if `PARAM_API_KEY` is empty, a non-learned character n-gram hashing vectoriser (`dev-hash`) stands in so the UI can be built offline. It is labelled `dev-hash` everywhere and the UI shows a yellow DEV MODE banner. With the key set it is never used. Set `ALLOW_DEV_FALLBACK=false` to disable it completely.

## Architecture

```
Browser (React + Vite + Tailwind)
   │  same origin: /api/* (REST)  and  /api/ws (WebSocket, live updates)
   ▼
nginx  (frontend container, port 80) ──proxy──►  FastAPI (backend container, port 8000)
                                                    │   ├─ embeddings.py ──HTTPS──► Param 2 Embedding API
                                                    │   ├─ search.py / grievance.py / themes.py / evaluate.py
                                                    ▼
                                             PostgreSQL 16 + pgvector (db container, private network)
```

* **Frontend ↔ backend:** the React app only ever calls relative URLs (`/api/...`). In Docker, nginx forwards `/api` and the `/api/ws` WebSocket to the `backend` service ([`src/frontend/nginx.conf`](src/frontend/nginx.conf)). In local dev, Vite's proxy does the same ([`src/frontend/vite.config.ts`](src/frontend/vite.config.ts)). No CORS, no hard-coded hosts.
* **Backend ↔ database:** `DATABASE_URL=postgresql://jansetu:…@db:5432/jansetu`, set in `docker-compose.yml`. The schema is created automatically on start-up ([`src/backend/app/db.py`](src/backend/app/db.py)). The database port is not exposed to the internet.

### Database tables
`schemes`, `scheme_passages` (3 passages per scheme: English overview, English details, regional-language text, each with a `vector`), `departments`, `dept_examples`, `urgency_examples`, `grievances`, `embedding_cache`, `model_calls`, `app_state` (evaluation results and calibrated thresholds).

## Run it locally (Docker)

Prerequisite: Docker Desktop running.

```powershell
Copy-Item .env.example .env        # then open .env and paste PARAM_API_KEY (see below)
docker compose up -d --build
```
Open **http://localhost**. The first start embeds the corpus and runs the evaluation in the background (a progress bar shows at the top of the page; it takes under a minute).

### Where to put the Param 2 API key
Open the **`.env`** file in the repo root (never commit it; it is in `.gitignore`):

```env
PARAM_API_KEY=paste-your-key-here
PARAM_API_URL=<embeddings endpoint URL from the BharatGen email>
PARAM_MODEL=<model name from the docs>
```
If the API docs use a different header (for example `x-api-key: <key>`) set `PARAM_AUTH_HEADER=x-api-key` and `PARAM_AUTH_PREFIX=` (empty). If the request field for texts is not `input`, set `PARAM_INPUT_FIELD`. The response parser accepts the common shapes (`data[].embedding`, `embeddings`, plain list).

Then apply and test:
```powershell
docker compose up -d --force-recreate backend
docker compose exec backend python -m app.check_api
```
`check_api` prints the vector size and a Hindi↔English similarity. Once the key works, the backend re-embeds everything with Param 2 and re-runs the evaluation automatically.

### Keep the demo alive after the API window closes (6 pm, 17 Dec)
After you have used the app with the real key, save all Param 2 vectors:
```powershell
docker compose exec backend python -m app.snapshot export
```
This writes `src/backend/snapshots/embedding_cache.jsonl.gz` (commit it). On any new deployment the backend imports it on start-up, so the scheme index, evaluation, sample searches and sample complaints keep working without further API calls.

### Run without Docker (development)
```powershell
# terminal 1: database only
docker compose up -d db
# terminal 2: backend
cd src/backend; python -m venv .venv; .venv\Scripts\Activate.ps1; pip install -r requirements.txt
$env:DATABASE_URL="postgresql://jansetu:jansetu@localhost:5432/jansetu"; uvicorn app.main:app --reload
# terminal 3: frontend
cd src/frontend; npm install; npm run dev     # http://localhost:5173
```
(For this mode add `ports: ["5432:5432"]` under `db` in `docker-compose.yml`.)

## API
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | status, active model, index progress |
| POST | `/api/schemes/search` | `{q, tags?, k?}` → ranked schemes with matched passage |
| GET | `/api/schemes/{id}` | full scheme + similar schemes |
| POST | `/api/grievances` | `{text, district?, name?}` → ticket, department, urgency, repeat link |
| GET / PATCH | `/api/grievances[/{id}]` | list / update status or department |
| GET | `/api/insights` | dashboard aggregates + themes |
| GET / POST | `/api/eval`, `/api/eval/run` | evaluation results / re-run |
| GET | `/api/model-calls` | every model call made |
| WS | `/api/ws` | live complaint events |

## Evaluation (short)
See **[evaluation/](evaluation/)** and the in-app *Evaluation* page. Summary of the method:
* **Scheme search:** 55 held-out citizen questions in 11 languages + Hinglish, each with the correct scheme(s). Metrics: hit@1, hit@3, hit@5, MRR. Compared against a TF-IDF keyword search. A **strict cross-lingual** run removes all English text from the index, so a question must match a scheme described only in another Indian language.
* **Complaint routing:** 40 held-out complaints in 10 languages, 4 per department; accuracy overall, per language and per department.
* **Repeat detection:** 20 of those complaints are paraphrases (mostly in another language) of the 28 earlier seed complaints; 20 are new. Precision / recall / F1. The threshold is calibrated on this set and stored per model.

**Results with Param 2 Embedding:** right scheme first 90.9% (keyword search 23.6%), in the top 3 100% (keyword 25.5%), MRR 0.955 (keyword 0.245); regional-language text only: 89.1% first, 100% top 3. Routing 97.5% (100% on the complaints it routes itself; 2 low-confidence ones go to an officer). Repeats: precision 90%, recall 90%, F1 90%.

## Languages tested
| Language | Scheme questions | Complaints | Right scheme in top 3 |
|---|---|---|---|
| Hindi | 7 | 9 | 100% |
| English | 7 | 10 | 100% |
| Hinglish (Hindi in Roman script) | 6 | – | 100% |
| Bengali | 5 | 3 | 100% |
| Marathi | 5 | 4 | 100% |
| Tamil | 5 | 4 | 100% |
| Telugu | 4 | 2 | 100% |
| Gujarati | 4 | 4 | 100% |
| Kannada | 4 | 2 | 100% |
| Malayalam | 3 | 1 | 100% |
| Punjabi | 3 | 1 | 100% |
| Odia | 2 | – | 100% |

Scheme texts are searchable in English plus 10 Indian languages (Hindi, Marathi, Tamil, Bengali, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Odia). The app interface is in English, Hindi and Marathi.

## Data and credits
* Scheme facts were summarised by the team from the official portals linked in each record (pmkisan.gov.in, pmjay.gov.in, myscheme.gov.in, nsap.nic.in, etc.) in December 2026. **Amounts and rules change: always confirm on the official portal.**
* Regional-language scheme descriptions, complaints and test questions were written by the team for this project.
* Open-source software: FastAPI, Uvicorn, psycopg, pgvector, NumPy, httpx, PostgreSQL, React, Vite, Tailwind CSS, lucide-react, nginx, Google Noto fonts.

## Repository layout
Follows the layout recommended by BharatGen.
```
README.md          what it does, how to run it, every model call, results, languages, credits
.env.example       variable names (the API key is left empty)
.gitignore         lists .env
requirements.txt   Python dependencies (points to src/backend/requirements.txt); front-end deps in src/frontend/package.json
docker-compose.yml runs db + backend + frontend
src/backend/       FastAPI app (app/), datasets (data/), vector snapshot (snapshots/), Dockerfile
src/frontend/      React app (src/), nginx.conf, Dockerfile
evaluation/        test queries, the product's output for every query, and results
extra/             presentation (PPTX + PDF) and links to the demo video
```
