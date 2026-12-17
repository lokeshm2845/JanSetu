import { useContext, useEffect, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { DeptCtx } from "../App";
import { api } from "../api";
import { LANG_LABEL, useT } from "../i18n";
import { Bar, DeptBadge, Kpi, pct, SectionTitle } from "../components";

export default function Evaluation() {
  const t = useT();
  const depts = useContext(DeptCtx);
  const [e, setE] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.evalGet().then(setE).catch((x) => setErr(x.message)); }, []);
  const rerun = async () => {
    setBusy(true); setErr(null);
    try { setE(await api.evalRun()); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  const empty = !e || !e.schemes;
  const s = e?.schemes, g = e?.grievances;
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t("e_title")}</h1>
          <p className="mt-1 max-w-3xl text-ink-soft">
            Held-out test sets written by the team: {s?.queries ?? "…"} citizen questions in 11 languages + Hinglish,
            and {g?.routing.n ?? "…"} complaints in 10 languages. Nothing here was used to tune the examples.
            {e?.model && <> Model: <code className="rounded bg-white px-1.5 py-0.5 text-xs ring-1 ring-ink/10">{e.model}</code></>}
          </p>
        </div>
        <button onClick={rerun} disabled={busy} className="btn-ghost">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} {t("e_run")}
        </button>
      </div>
      {err && <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{err}</div>}
      {empty && !err && <div className="card p-10 text-center text-ink-mute">Evaluation is being computed at start-up… refresh in a moment.</div>}

      {!empty && (
        <>
          <section>
            <SectionTitle title="1 · Scheme search: does the right scheme come up?"
              sub={`hit@k = the correct scheme is in the top k results. ${s.cross_lingual_queries}/${s.queries} questions are in a different language from the scheme's local-language text.`} />
            <div className="grid gap-4 lg:grid-cols-3">
              <Compare title="hit@1" a={s.param2_full_index["hit@1"]} b={s.keyword_baseline["hit@1"]} />
              <Compare title="hit@3" a={s.param2_full_index["hit@3"]} b={s.keyword_baseline["hit@3"]} />
              <Compare title="MRR" a={s.param2_full_index.mrr} b={s.keyword_baseline.mrr} />
            </div>
            <div className="card mt-4 p-5">
              <div className="mb-1 font-semibold">Strict cross-lingual test</div>
              <p className="text-sm text-ink-soft">
                Only the regional-language passage of each scheme is searched (English text removed), so a Tamil question
                must find a scheme written only in Bengali, Odia, Gujarati…
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Kpi label="hit@1" value={pct(s.param2_cross_lingual_only["hit@1"])} accent="#ff7a1a" />
                <Kpi label="hit@3" value={pct(s.param2_cross_lingual_only["hit@3"])} accent="#ff7a1a" />
                <Kpi label="hit@5" value={pct(s.param2_cross_lingual_only["hit@5"])} accent="#ff7a1a" />
              </div>
            </div>
            <div className="card mt-4 overflow-x-auto p-5">
              <div className="mb-3 font-semibold">By question language (hit@3)</div>
              <div className="grid min-w-[520px] gap-2">
                {Object.entries(s.per_language).map(([l, v]: any) => (
                  <div key={l} className="grid grid-cols-[100px_1fr_50px_1fr_50px_30px] items-center gap-3 text-sm">
                    <span className="font-medium">{LANG_LABEL[l] ?? l}</span>
                    <Bar value={v.param2["hit@3"]} color="#4b3df0" className="h-3" />
                    <span className="tabular-nums">{pct(v.param2["hit@3"])}</span>
                    <Bar value={v.keyword["hit@3"]} color="#c9c5e0" className="h-3" />
                    <span className="tabular-nums text-ink-mute">{pct(v.keyword["hit@3"])}</span>
                    <span className="text-xs text-ink-mute">n={v.param2.n}</span>
                  </div>
                ))}
                <div className="mt-1 flex gap-4 text-xs text-ink-mute">
                  <span><span className="mr-1 inline-block h-2 w-3 rounded bg-indigox-500" />Param 2 Embedding</span>
                  <span><span className="mr-1 inline-block h-2 w-3 rounded bg-[#c9c5e0]" />Keyword search (TF-IDF)</span>
                </div>
              </div>
            </div>
            {s.failures.length > 0 && (
              <div className="card mt-4 p-5">
                <div className="mb-2 font-semibold">Where it misses (rank &gt; 3)</div>
                <ul className="space-y-2 text-sm">
                  {s.failures.map((f: any, i: number) => (
                    <li key={i} className="rounded-lg bg-cream p-3">
                      <span className="font-medium">{f.q}</span>
                      <div className="text-xs text-ink-mute">expected {f.gold.join(" / ")} · got {f.got.join(", ")} · rank {f.rank ?? "—"}</div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section>
            <SectionTitle title="2 · Complaint routing: is it sent to the right department?"
              sub="Few-shot: only 5 example complaints per department. No training." />
            <div className="grid gap-4 sm:grid-cols-3">
              <Kpi label="Accuracy (all)" value={pct(g.routing.accuracy)} accent="#4b3df0" sub={`${g.routing.n} test complaints`} />
              <Kpi label="Accuracy when auto-routed" value={pct(g.routing.accuracy_when_auto_routed)} accent="#16a06a"
                sub={`${g.routing.flagged_for_review} low-certainty sent to a human`} />
              <Kpi label="Review margin (calibrated)" value={g.routing.review_margin.toFixed(3)} accent="#8a87a3" />
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="card p-5">
                <div className="mb-3 font-semibold">By department</div>
                <div className="space-y-2">
                  {Object.entries(g.routing.per_department).map(([d, v]: any) => (
                    <div key={d} className="grid grid-cols-[180px_1fr_60px] items-center gap-3 text-sm">
                      <DeptBadge id={d} /><Bar value={v.accuracy} color={depts[d]?.color} className="h-3" />
                      <span className="text-right tabular-nums">{pct(v.accuracy)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="card p-5">
                <div className="mb-3 font-semibold">By language</div>
                <div className="space-y-2">
                  {Object.entries(g.routing.per_language).map(([l, v]: any) => (
                    <div key={l} className="grid grid-cols-[100px_1fr_60px_30px] items-center gap-3 text-sm">
                      <span>{LANG_LABEL[l] ?? l}</span><Bar value={v.accuracy} color="#ff7a1a" className="h-3" />
                      <span className="text-right tabular-nums">{pct(v.accuracy)}</span>
                      <span className="text-xs text-ink-mute">n={v.n}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section>
            <SectionTitle title="3 · Repeat detection: is the same complaint in another language caught?"
              sub="Each test complaint is compared with 28 earlier complaints. Repeats are paraphrases, often in a different language." />
            <div className="grid gap-4 sm:grid-cols-4">
              <Kpi label="Precision" value={pct(g.duplicates.precision)} accent="#16a06a" />
              <Kpi label="Recall" value={pct(g.duplicates.recall)} accent="#16a06a" />
              <Kpi label="F1" value={pct(g.duplicates.f1)} accent="#16a06a" />
              <Kpi label="Threshold (calibrated)" value={g.duplicates.threshold.toFixed(3)} accent="#8a87a3"
                sub={`${g.duplicates.n_pairs} repeats · ${g.duplicates.n_non_dup} new`} />
            </div>
          </section>
          <p className="text-xs text-ink-mute">Computed {new Date(e.at).toLocaleString()} in {e.seconds}s. Re-run any time; all vectors are cached.</p>
        </>
      )}
    </div>
  );
}

function Compare({ title, a, b }: { title: string; a: number; b: number }) {
  return (
    <div className="card p-5">
      <div className="label">{title}</div>
      <div className="mt-3 space-y-3">
        <div>
          <div className="flex justify-between text-sm"><span className="font-semibold">Param 2 Embedding</span><span className="font-bold tabular-nums">{pct(a)}</span></div>
          <Bar value={a} color="#4b3df0" className="mt-1 h-3" />
        </div>
        <div>
          <div className="flex justify-between text-sm text-ink-mute"><span>Keyword search</span><span className="tabular-nums">{pct(b)}</span></div>
          <Bar value={b} color="#c9c5e0" className="mt-1 h-3" />
        </div>
      </div>
    </div>
  );
}
