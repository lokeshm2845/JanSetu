"""
Offline evaluation + threshold calibration.

Run:  docker compose exec backend python -m app.evaluate
It also runs automatically once per model at start-up. Results are stored in app_state and shown
on the Evaluation page.

Model calls: one batched embedding call per ~32 eval texts (role=query), all cached.
"""
from __future__ import annotations

import json
import math
import re
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone

import numpy as np

from . import db
from .embeddings import embed, model_id
from .grievance import route
from .search import rank_schemes
from .seed import load_json, scheme_passages

TOKEN = re.compile(r"\w+", re.UNICODE)


# ---------------------------------------------------------------- keyword baseline (no model)
class KeywordBaseline:
    """TF-IDF over word tokens: what a normal search box does. Used only for comparison."""

    def __init__(self, schemes: list[dict]):
        self.ids = [s["id"] for s in schemes]
        docs = [Counter(self.tok(" ".join(t for _, _, t in scheme_passages(s)))) for s in schemes]
        df = Counter(w for d in docs for w in d)
        n = len(docs)
        self.idf = {w: math.log((n + 1) / (c + 0.5)) for w, c in df.items()}
        self.docs = [self.vec(d) for d in docs]

    @staticmethod
    def tok(t: str) -> list[str]:
        return [w.lower() for w in TOKEN.findall(t) if len(w) > 1]

    def vec(self, cnt: Counter) -> dict:
        v = {w: (1 + math.log(c)) * self.idf.get(w, 0.0) for w, c in cnt.items()}
        n = math.sqrt(sum(x * x for x in v.values())) or 1.0
        return {w: x / n for w, x in v.items()}

    def rank(self, q: str) -> list[str]:
        qv = self.vec(Counter(self.tok(q)))
        scores = [(sum(qv.get(w, 0) * x for w, x in d.items()), i) for i, d in zip(self.ids, self.docs)]
        scores.sort(key=lambda s: -s[0])
        if scores and scores[0][0] == 0:
            return []  # no word in common: a keyword search returns nothing
        return [i for s, i in scores if s > 0]


def _rank_metrics(ranks: list[int | None]) -> dict:
    n = len(ranks) or 1
    return {
        "hit@1": sum(1 for r in ranks if r is not None and r <= 1) / n,
        "hit@3": sum(1 for r in ranks if r is not None and r <= 3) / n,
        "hit@5": sum(1 for r in ranks if r is not None and r <= 5) / n,
        "mrr": sum(1 / r for r in ranks if r is not None) / n,
        "n": len(ranks),
    }


def _first_gold(order: list[str], gold: list[str]) -> int | None:
    for i, sid in enumerate(order, start=1):
        if sid in gold:
            return i
    return None


def eval_schemes() -> dict:
    qs = load_json("eval_scheme_queries.json")
    schemes = {s["id"]: s for s in load_json("schemes.json")}
    vecs = embed([q["q"] for q in qs], "query", "eval:scheme_queries")
    base = KeywordBaseline(list(schemes.values()))

    full, local, kw = [], [], []
    per_lang: dict[str, list] = defaultdict(list)
    per_lang_kw: dict[str, list] = defaultdict(list)
    cross_pairs = 0
    failures = []
    for q, v in zip(qs, vecs):
        order = [r["id"] for r in rank_schemes(v)]
        r_full = _first_gold(order, q["gold"])
        r_local = _first_gold([r["id"] for r in rank_schemes(v, local_only=True)], q["gold"])
        r_kw = _first_gold(base.rank(q["q"]), q["gold"])
        full.append(r_full); local.append(r_local); kw.append(r_kw)
        per_lang[q["lang"]].append(r_full); per_lang_kw[q["lang"]].append(r_kw)
        if all(schemes[g]["local"]["lang"] != q["lang"] for g in q["gold"]):
            cross_pairs += 1
        if r_full is None or r_full > 3:
            failures.append({"q": q["q"], "lang": q["lang"], "gold": q["gold"], "got": order[:3], "rank": r_full})
    return {
        "param2_full_index": _rank_metrics(full),
        "param2_cross_lingual_only": _rank_metrics(local),
        "keyword_baseline": _rank_metrics(kw),
        "per_language": {l: {"param2": _rank_metrics(r), "keyword": _rank_metrics(per_lang_kw[l])}
                         for l, r in sorted(per_lang.items())},
        "queries": len(qs),
        "cross_lingual_queries": cross_pairs,
        "failures": failures[:10],
    }


def eval_grievances() -> tuple[dict, dict]:
    g = load_json("grievance_data.json")
    items = g["eval"]
    vecs = embed([e["text"] for e in items], "query", "eval:grievances")

    # ---- routing
    correct, margins, per_lang, per_dept = [], [], defaultdict(list), defaultdict(list)
    confusion: dict[str, Counter] = defaultdict(Counter)
    for e, v in zip(items, vecs):
        r = route(v)
        ok = r["dept_id"] == e["dept"]
        correct.append(ok); margins.append((r["margin"], ok))
        per_lang[e["lang"]].append(ok); per_dept[e["dept"]].append(ok)
        confusion[e["dept"]][r["dept_id"]] += 1

    # review margin: flag low-margin routes for a human; reward catching errors, penalise extra work
    best_m, best_val = 0.0, -1e9
    for m in sorted({round(x, 4) for x, _ in margins} | {0.0}):
        val = sum(1 for x, ok in margins if x < m and not ok) - 0.3 * sum(1 for x, ok in margins if x < m and ok)
        if val > best_val:
            best_m, best_val = m, val
    flagged = [(x < best_m) for x, _ in margins]
    acc_auto = [ok for (x, ok), f in zip(margins, flagged) if not f]

    # ---- duplicates (vs the bundled seed complaints)
    seed_keys = [s["key"] for s in g["seed"]]
    seed_vecs = embed([s["text"] for s in g["seed"]], "query", "eval:grievances")
    S = vecs @ seed_vecs.T
    best_j = S.argmax(axis=1)
    best_s = S.max(axis=1)
    gold = [e.get("duplicate_of") for e in items]

    def prf(t: float) -> tuple[float, float, float, int, int, int]:
        tp = fp = fn = 0
        for i, gk in enumerate(gold):
            pred = seed_keys[best_j[i]] if best_s[i] >= t else None
            if pred and pred == gk:
                tp += 1
            elif pred:
                fp += 1
                if gk:
                    fn += 1
            elif gk:
                fn += 1
        p = tp / (tp + fp) if tp + fp else 1.0
        r = tp / (tp + fn) if tp + fn else 1.0
        f = 2 * p * r / (p + r) if p + r else 0.0
        return p, r, f, tp, fp, fn

    cands = sorted(set(np.round(best_s, 4).tolist()))
    best_t, best_f = 0.9, -1.0
    for t in cands:
        f = prf(t)[2]
        if f > best_f or (f == best_f and t > best_t):
            best_t, best_f = t, f
    # sit just below the chosen boundary, midway to the next-lower similarity
    lower = [c for c in cands if c < best_t]
    thr = float((best_t + lower[-1]) / 2) if lower else float(best_t)
    p, r, f, tp, fp, fn = prf(thr)
    pos = [float(best_s[i]) for i, gk in enumerate(gold) if gk]
    neg = [float(best_s[i]) for i, gk in enumerate(gold) if not gk]

    res = {
        "routing": {
            "accuracy": float(np.mean(correct)),
            "n": len(items),
            "per_language": {l: {"accuracy": float(np.mean(v)), "n": len(v)} for l, v in sorted(per_lang.items())},
            "per_department": {d: {"accuracy": float(np.mean(v)), "n": len(v)} for d, v in sorted(per_dept.items())},
            "confusion": {d: dict(c) for d, c in confusion.items()},
            "review_margin": best_m,
            "flagged_for_review": int(sum(flagged)),
            "accuracy_when_auto_routed": float(np.mean(acc_auto)) if acc_auto else None,
        },
        "duplicates": {
            "threshold": thr, "precision": p, "recall": r, "f1": f, "tp": tp, "fp": fp, "fn": fn,
            "n_pairs": sum(1 for x in gold if x), "n_non_dup": sum(1 for x in gold if not x),
            "mean_sim_duplicates": float(np.mean(pos)) if pos else None,
            "mean_top_sim_non_duplicates": float(np.mean(neg)) if neg else None,
        },
    }
    cal = {"dup_threshold": thr, "review_margin": best_m}
    return res, cal


def run() -> dict:
    t0 = time.perf_counter()
    m = model_id()
    g_res, cal = eval_grievances()
    db.set_state(f"calibration:{m}", cal)
    out = {
        "model": m,
        "at": datetime.now(timezone.utc).isoformat(),
        "schemes": eval_schemes(),
        "grievances": g_res,
        "calibration": cal,
        "seconds": round(time.perf_counter() - t0, 2),
    }
    db.set_state(f"eval:{m}", out)
    return out


def to_markdown(r: dict) -> str:
    p = lambda x: "—" if x is None else f"{x * 100:.1f}%"  # noqa: E731
    s, g = r["schemes"], r["grievances"]
    L = [f"# JanSetu evaluation results", "",
         f"Model: `{r['model']}` · computed {r['at']} · {r['seconds']} s", "",
         f"## 1. Scheme search ({s['queries']} questions, {s['cross_lingual_queries']} cross-lingual)", "",
         "| System | hit@1 | hit@3 | hit@5 | MRR |", "|---|---|---|---|---|"]
    mname = "Param 2 Embedding" if r["model"].startswith("param2") else r["model"]
    for name, k in [(f"{mname} (full index)", "param2_full_index"),
                    (f"{mname} (regional-language passages only)", "param2_cross_lingual_only"),
                    ("Keyword search baseline (TF-IDF)", "keyword_baseline")]:
        m = s[k]
        L.append(f"| {name} | {p(m['hit@1'])} | {p(m['hit@3'])} | {p(m['hit@5'])} | {m['mrr']:.3f} |")
    L += ["", "| Question language | n | Param 2 hit@3 | Keyword hit@3 |", "|---|---|---|---|"]
    for lang, v in s["per_language"].items():
        L.append(f"| {lang} | {v['param2']['n']} | {p(v['param2']['hit@3'])} | {p(v['keyword']['hit@3'])} |")
    rt = g["routing"]
    L += ["", f"## 2. Complaint routing ({rt['n']} complaints, 10 departments, 5 examples each)", "",
          f"* Accuracy: **{p(rt['accuracy'])}**",
          f"* Accuracy on auto-routed complaints: **{p(rt['accuracy_when_auto_routed'])}** "
          f"({rt['flagged_for_review']} low-margin complaints sent to an officer, margin < {rt['review_margin']:.3f})", "",
          "| Language | n | Accuracy |", "|---|---|---|"]
    for lang, v in rt["per_language"].items():
        L.append(f"| {lang} | {v['n']} | {p(v['accuracy'])} |")
    d = g["duplicates"]
    L += ["", f"## 3. Repeat detection ({d['n_pairs']} repeats, {d['n_non_dup']} new complaints)", "",
          f"* Threshold (calibrated): {d['threshold']:.3f}",
          f"* Precision **{p(d['precision'])}**, recall **{p(d['recall'])}**, F1 **{p(d['f1'])}** "
          f"(TP {d['tp']}, FP {d['fp']}, FN {d['fn']})",
          f"* Mean similarity of true repeats: {d['mean_sim_duplicates']:.3f}; "
          f"mean top similarity of new complaints: {d['mean_top_sim_non_duplicates']:.3f}"]
    if s["failures"]:
        L += ["", "## Misses (scheme search, rank > 3)", ""]
        for f in s["failures"]:
            L.append(f"* [{f['lang']}] {f['q']} → expected {', '.join(f['gold'])}, got {', '.join(f['got'])}")
    return "\n".join(L) + "\n"


if __name__ == "__main__":
    from pathlib import Path
    db.init_db()
    from .seed import ensure_embeddings, seed_static
    seed_static()
    ensure_embeddings()
    res = run()
    md = to_markdown(res)
    out = Path(__file__).resolve().parent.parent / "snapshots" / "EVALUATION_RESULTS.md"
    out.parent.mkdir(exist_ok=True)
    out.write_text(md, encoding="utf-8")
    print(md)
    print(f"(written to backend/snapshots/{out.name})")
