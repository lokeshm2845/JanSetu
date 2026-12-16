import { useEffect, useState } from "react";
import { Cpu, Database, ShieldCheck } from "lucide-react";
import { api } from "../api";
import { useT } from "../i18n";
import { SectionTitle, timeAgo } from "../components";

const CALLS = [
  ["Scheme search", "POST /api/schemes/search", "1 text (the question), role=query", "search:schemes"],
  ["Complaint filing", "POST /api/grievances", "1 text (the complaint), role=query", "grievance:analyse"],
  ["Indexing at start-up", "background", "scheme passages, department & urgency examples, seed complaints", "index:*"],
  ["Evaluation", "POST /api/eval/run", "test questions & complaints, batched", "eval:*"],
];

const STEPS = [
  { t: "Embed", d: "The citizen's text goes to Param 2 Embedding once and comes back as a vector of meaning. Repeated text is served from the Postgres cache." },
  { t: "Compare", d: "pgvector compares that vector with every scheme passage (English + regional language) by cosine similarity." },
  { t: "Route", d: "Complaints are scored against 5 example complaints per department (centroid + nearest examples). Low-margin cases go to a human." },
  { t: "Link & group", d: "Very close complaints are linked as repeats; k-means on the vectors groups them into themes for officers." },
];

export default function HowItWorks() {
  const t = useT();
  const [mc, setMc] = useState<any>(null);
  useEffect(() => {
    const load = () => api.modelCalls().then(setMc).catch(() => {});
    load();
    const h = setInterval(load, 5000);
    return () => clearInterval(h);
  }, []);
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t("h_title")}</h1>
        <p className="mt-2 max-w-3xl text-ink-soft">
          One AI model, used for one thing: turning text into meaning vectors. Everything after that is transparent
          math in Postgres and numpy. JanSetu never writes text, so it cannot invent a scheme or a rule.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {STEPS.map((s, i) => (
          <div key={s.t} className="card p-5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-saffron-500 to-indigox-500 font-bold text-white">{i + 1}</div>
            <div className="mt-3 font-bold">{s.t}</div>
            <p className="mt-1 text-sm text-ink-soft">{s.d}</p>
          </div>
        ))}
      </div>

      <section>
        <SectionTitle title="Every model call the product makes" sub="All go through one function: backend/app/embeddings.py → embed()" />
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-cream text-left text-xs uppercase tracking-wider text-ink-mute">
              <tr><th className="px-5 py-3">Feature</th><th className="px-3 py-3">Trigger</th><th className="px-3 py-3">What is embedded</th><th className="px-3 py-3">Log tag</th></tr>
            </thead>
            <tbody className="divide-y divide-ink/5">
              {CALLS.map((c) => (
                <tr key={c[0]}>{c.map((x, i) => <td key={i} className={`${i ? "px-3" : "px-5 font-semibold"} py-3`}>{i === 3 ? <code className="text-xs">{x}</code> : x}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex items-start gap-2 text-sm text-ink-soft">
          <ShieldCheck size={18} className="shrink-0 text-leaf-500" />
          No LLM, no other embedding model, no re-ranker, no translation or speech model. Language labels come from Unicode script ranges; themes from k-means.
        </div>
      </section>

      <section>
        <SectionTitle title="Live model-call log" sub={mc ? `${mc.model}${mc.endpoint ? " · " + mc.endpoint : ""} · ${mc.cached_vectors} vectors cached` : "loading…"} />
        {mc && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <div className="mb-3 flex items-center gap-2 font-semibold"><Cpu size={16} /> Totals by purpose</div>
              <div className="space-y-2 text-sm">
                {mc.summary.map((s: any) => (
                  <div key={s.purpose + s.model} className="flex items-center gap-3">
                    <code className="text-xs">{s.purpose}</code>
                    <span className="ml-auto tabular-nums text-ink-soft">{s.calls} calls · {s.texts} texts · {s.avg_ms} ms avg</span>
                    {s.errors > 0 && <span className="text-xs text-rose-600">{s.errors} errors</span>}
                  </div>
                ))}
                {!mc.summary.length && <p className="text-ink-mute">No calls yet.</p>}
              </div>
            </div>
            <div className="card p-5">
              <div className="mb-3 flex items-center gap-2 font-semibold"><Database size={16} /> Most recent</div>
              <ul className="scrollbar-thin max-h-72 space-y-1.5 overflow-y-auto text-xs">
                {mc.recent.map((r: any, i: number) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 rounded-full ${r.ok ? "bg-leaf-500" : "bg-rose-500"}`} />
                    <code>{r.purpose}</code><span className="text-ink-mute">{r.n_texts} texts · {r.ms} ms</span>
                    <span className="ml-auto text-ink-mute">{timeAgo(r.at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
