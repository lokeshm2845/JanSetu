# Submission checklist — BharatGen Embeddathon 2026

Submission closes **6 pm IST, 17 December**. The team leader (Lokesh Magare) submits **once**.

| Field on the form | What to enter | Status |
|---|---|---|
| Team name | Vertex Victors | ✅ |
| Team ID | `TM-5481CAF4BB6` | ✅ |
| Competition ID | `BGA-CC5DBDB89EDA` | ✅ |
| Team members | Lokesh Magare (leader), Parth Ramesh Bhoi | ✅ |
| Product name | JanSetu · जनसेतु — multilingual scheme finder and complaint desk | ✅ |
| GitHub link | `https://github.com/<user>/<repo>` | ⬜ push the repo (public) |
| README | `README.md` in the repo (lists every model call) | ✅ |
| Evaluation | `EVALUATION.md` + `backend/snapshots/EVALUATION_RESULTS.md` (generated with the real key) | ⬜ run step 3 below |
| Demo link (optional) | `http://<elastic-ip>` or `https://<name>.duckdns.org` | ⬜ deploy, see `DEPLOY_AWS.md` |
| API key used | Paste it **only into the form field**. Never commit it to GitHub | ⬜ |

## Steps once the API key arrives

1. Put the key, URL and model name in `.env` (see README → *Where to put the Param 2 API key*).
2. `docker compose up -d --force-recreate backend` then `docker compose exec backend python -m app.check_api`
3. `docker compose exec backend python -m app.evaluate` → writes `backend/snapshots/EVALUATION_RESULTS.md`. Copy the headline numbers into the *Results* table in `EVALUATION.md`.
4. Click through the app: search a few example questions, file the sample complaints (they get cached).
5. `docker compose exec backend python -m app.snapshot export` → `backend/snapshots/embedding_cache.jsonl.gz` (keeps the demo working after 6 pm, 17 Dec).
6. Check that `.env` is **not** staged: `git status` must not list `.env`.
7. Push to GitHub, deploy on AWS, open the demo link in a private window to test it.
8. Fill in the form before 6 pm.

## One-paragraph description (for the form)

JanSetu lets any citizen find the government schemes they qualify for, and raise civic complaints, in their own language. A question in Tamil or Hinglish finds schemes described in Bengali, Odia or English. Every result shows the passage that matched, the benefits, the documents needed and the official link. Complaints in any language are routed to the right department from only five examples each, get an urgency score, and are linked to earlier complaints about the same problem even when those were written in another language. A live officer dashboard groups complaints into themes. Param 2 Embedding is the only AI model inside. It never generates text, so the answers are always real scheme facts. A built-in evaluation compares it with keyword search on 55 questions in 12 languages and 40 complaints.
