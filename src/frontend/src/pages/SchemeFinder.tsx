import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ExternalLink, FileText, Languages, Loader2, Phone, Search, Sparkles, X } from "lucide-react";
import { api, Scheme, SearchResult, Stats } from "../api";
import { LANG_LABEL, TAG_LABEL, UiCtx, useT } from "../i18n";
import { Bar, CallBadge, LangBadge } from "../components";

const EXAMPLES = [
  { lang: "hi", q: "मेरी फसल बारिश से खराब हो गई, मुआवज़ा कैसे मिलेगा?" },
  { lang: "ta", q: "என் வயதான தாய்க்கு மாதாந்திர ஓய்வூதியம் வேண்டும்" },
  { lang: "bn", q: "ব্যাংক অ্যাকাউন্ট নেই, বিনা টাকায় অ্যাকাউন্ট খুলতে চাই" },
  { lang: "mr", q: "मी गरोदर आहे, सरकारकडून आर्थिक मदत मिळेल का?" },
  { lang: "hinglish", q: "dukaan kholne ke liye bina guarantee loan chahiye" },
  { lang: "en", q: "My husband beats me, where can I get shelter and legal help?" },
  { lang: "te", q: "కాలేజీ ఫీజు కట్టలేకపోతున్నాను, నేను ఎస్సీ విద్యార్థిని" },
  { lang: "gu", q: "મારા દાદાને સાંભળવાનું મશીન જોઈએ છે" },
];
const FILTERS = ["farmer", "women", "senior", "student", "youth", "worker", "disabled", "business", "health", "housing"];

export default function SchemeFinder({ ready }: { ready: boolean }) {
  const t = useT();
  const ui = useContext(UiCtx);
  const [q, setQ] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ query: string; query_lang: string; results: SearchResult[]; stats: Stats } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const reqId = useRef(0);
  const lastRun = useRef("");

  const run = async (text = q, tg = tags) => {
    const query = text.trim();
    if (query.length < 2) return;
    const sig = query + "|" + tg.join(",");
    if (sig === lastRun.current) return;
    lastRun.current = sig;
    const id = ++reqId.current;
    setLoading(true); setErr(null);
    try {
      const r = await api.search(query, tg);
      if (id === reqId.current) setRes(r);
    } catch (e: any) {
      if (id === reqId.current) setErr(e.message);
      lastRun.current = "";
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  };

  // real-time: search automatically once the user pauses typing
  useEffect(() => {
    // wait until the user has clearly stopped typing: each new question costs one Param 2 call
    if (q.trim().length < 10 || !ready) return;
    const h = setTimeout(() => run(), 1400);
    return () => clearTimeout(h);
  }, [q, ready]); // eslint-disable-line

  const toggle = (tag: string) => {
    const next = tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag];
    setTags(next);
    if (q.trim().length >= 2) run(q, next);
  };

  return (
    <>
      <section className="hero-mesh grain relative overflow-hidden text-white">
        <div className="relative mx-auto max-w-5xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium ring-1 ring-white/20 backdrop-blur">
            <Sparkles size={14} className="text-saffron-400" /> 42 central schemes · 11 languages · 1 AI model
          </div>
          <h1 className="max-w-3xl text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">{t("hero_title")}</h1>
          <p className="mt-4 max-w-2xl text-base text-indigox-100 sm:text-lg">{t("hero_sub")}</p>

          <form onSubmit={(e) => { e.preventDefault(); lastRun.current = ""; run(); }}
            className="mt-8 flex flex-col gap-2 rounded-2xl bg-white p-2 shadow-2xl sm:flex-row">
            <div className="flex flex-1 items-center gap-3 px-3">
              <Search className="shrink-0 text-ink-mute" size={20} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_ph")} autoFocus
                className="w-full bg-transparent py-3 text-base text-ink placeholder:text-ink-mute focus:outline-none sm:text-lg" />
              {q && <button type="button" onClick={() => { setQ(""); setRes(null); lastRun.current = ""; }} className="text-ink-mute hover:text-ink"><X size={18} /></button>}
            </div>
            <button className="btn-primary px-6 py-3 text-base" disabled={!ready || q.trim().length < 2}>
              {loading ? <Loader2 className="animate-spin" size={18} /> : <ArrowRight size={18} />} {t("search")}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigox-100/80">{t("try")}</span>
            {EXAMPLES.map((e) => (
              <button key={e.q} onClick={() => { setQ(e.q); lastRun.current = ""; run(e.q); }}
                className="max-w-[260px] truncate rounded-full bg-white/10 px-3 py-1.5 text-left text-sm text-white ring-1 ring-white/20 transition hover:bg-white/20">
                <span className="mr-1.5 text-[10px] font-bold uppercase text-saffron-400">{LANG_LABEL[e.lang]}</span>{e.q}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="-mt-6 card relative flex flex-wrap items-center gap-2 p-3">
          <span className="label mr-1 px-1">{t("filter")}</span>
          <button onClick={() => { setTags([]); if (q.trim()) run(q, []); }} className={`chip ${tags.length === 0 ? "chip-on" : ""}`}>{t("all")}</button>
          {FILTERS.map((tag) => (
            <button key={tag} onClick={() => toggle(tag)} className={`chip ${tags.includes(tag) ? "chip-on" : ""}`}>
              <span>{TAG_LABEL[tag].icon}</span>{ui === "en" ? TAG_LABEL[tag].en : TAG_LABEL[tag].hi}
            </button>
          ))}
        </div>

        {loading && (
          <div className="mt-6 flex items-center gap-3 rounded-xl bg-indigox-50 px-4 py-3 text-sm text-indigox-700 ring-1 ring-indigox-100">
            <Loader2 size={16} className="animate-spin" />
            Understanding your question with Param 2 Embedding and comparing it with 126 passages in 11 languages…
          </div>
        )}
        {err && <div className="mt-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700 ring-1 ring-rose-200">{err}</div>}

        {loading && !res && (
          <div className="mt-8 grid gap-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-36" />)}</div>
        )}

        {res && (
          <div className={`mt-8 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
              <span className="font-semibold text-ink">{t("results_for")}</span>
              <span>“{res.query}”</span>
              <LangBadge lang={res.query_lang} />
              <span className="ml-auto"><CallBadge stats={res.stats} /></span>
            </div>
            {res.results.length === 0 && <p className="card p-8 text-center text-ink-mute">{t("no_results")}</p>}
            <div className="grid gap-4">
              {res.results.map((r, i) => <ResultCard key={r.id} r={r} rank={i} queryLang={res.query_lang} onOpen={() => setOpen(r.id)} />)}
            </div>
          </div>
        )}

        {!res && !loading && <EmptyState />}
      </section>
      {open && <SchemeDrawer id={open} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </>
  );
}

function ResultCard({ r, rank, queryLang, onOpen }: { r: SearchResult; rank: number; queryLang: string; onOpen: () => void }) {
  const t = useT();
  const s = r.scheme;
  const cross = r.best_passage.lang !== queryLang && !(queryLang === "hi" && r.best_passage.lang === "mr");
  const tone = r.match === "strong" ? "#16a06a" : r.match === "good" ? "#4b3df0" : "#8a87a3";
  return (
    <button onClick={onOpen} style={{ animationDelay: `${rank * 50}ms` }}
      className="card group animate-rise p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lift sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide" style={{ background: `${tone}14`, color: tone }}>
              {t(r.match)}
            </span>
            {s.tags.slice(0, 3).map((tg) => <span key={tg} className="text-xs text-ink-mute">{TAG_LABEL[tg]?.icon} {TAG_LABEL[tg]?.en}</span>)}
          </div>
          <h3 className="mt-2 text-lg font-bold leading-snug tracking-tight group-hover:text-indigox-700">{s.name_en}</h3>
          <div className="text-sm text-ink-soft">{s.name_local} · {s.ministry}</div>
        </div>
        <div className="w-28 shrink-0 text-right">
          <div className="text-xs text-ink-mute">relevance</div>
          <div className="text-lg font-bold tabular-nums">{(r.score * 100).toFixed(0)}</div>
          <Bar value={r.relative} color={tone} />
        </div>
      </div>
      <p className="mt-3 line-clamp-2 text-[15px] text-ink-soft">{s.overview}</p>
      <div className="mt-4 rounded-xl bg-cream p-3 ring-1 ring-ink/5">
        <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-ink-mute">
          <Languages size={13} /> {t("matched_in")} <LangBadge lang={r.best_passage.lang} />
          {cross && <span className="rounded bg-saffron-50 px-1.5 py-0.5 normal-case tracking-normal text-saffron-600">cross-lingual match</span>}
        </div>
        <p className="line-clamp-2 text-sm text-ink">{r.best_passage.text}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {s.benefits.slice(0, 2).map((b) => <span key={b} className="rounded-lg bg-leaf-50 px-2 py-1 text-xs font-medium text-leaf-600">✓ {b}</span>)}
      </div>
    </button>
  );
}

function EmptyState() {
  const cards = [
    { k: "Search by meaning", v: "“I lost my husband” finds the widow pension, even though the words never match." },
    { k: "Across languages", v: "Ask in Tamil, get a scheme described in Bengali. Every result shows which passage matched." },
    { k: "No made-up answers", v: "No chatbot writes text. You only see real scheme facts with the official link." },
  ];
  return (
    <div className="mt-10 grid gap-4 sm:grid-cols-3">
      {cards.map((c) => (
        <div key={c.k} className="card p-5">
          <div className="font-bold">{c.k}</div>
          <p className="mt-1 text-sm text-ink-soft">{c.v}</p>
        </div>
      ))}
    </div>
  );
}

function SchemeDrawer({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const t = useT();
  const [d, setD] = useState<{ scheme: Scheme; similar: any[] } | null>(null);
  useEffect(() => {
    setD(null);
    api.scheme(id).then(setD).catch(() => {});
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [id]); // eslint-disable-line
  const s = d?.scheme;
  // portal to <body>: an animated (transformed) page wrapper would otherwise make "fixed" page-relative
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm" onClick={onClose}>
      <aside onClick={(e) => e.stopPropagation()}
        className="scrollbar-thin h-full w-full max-w-xl animate-slideIn overflow-y-auto bg-cream shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-ink/5 bg-cream/90 px-6 py-4 backdrop-blur">
          <span className="label">{s?.ministry ?? "…"}</span>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white" aria-label={t("close")}><X size={20} /></button>
        </div>
        {!s ? <div className="space-y-3 p-6">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-16" />)}</div> : (
          <div className="space-y-6 p-6">
            <div>
              <h2 className="text-2xl font-extrabold leading-tight tracking-tight">{s.name_en}</h2>
              <div className="mt-1 text-ink-soft">{s.name_local}</div>
              <p className="mt-3 text-[15px] leading-relaxed">{s.overview}</p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-ink/5">
              <div className="mb-1 flex items-center gap-2"><LangBadge lang={s.local.lang} /><span className="text-xs text-ink-mute">original text</span></div>
              <p className="text-[15px] leading-relaxed">{s.local.text}</p>
            </div>
            <List title={t("benefits")} items={s.benefits} tone="text-leaf-600" mark="✓" />
            <List title={t("eligibility")} items={s.eligibility} tone="text-indigox-600" mark="•" />
            <List title={t("documents")} items={s.documents} tone="text-saffron-600" mark="▸" icon={<FileText size={14} />} />
            <div>
              <div className="label mb-2">{t("how_apply")}</div>
              <p className="text-[15px] leading-relaxed">{s.apply}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={s.url} target="_blank" rel="noreferrer" className="btn-primary"><ExternalLink size={16} /> {t("official")}</a>
              {s.helpline && <a href={`tel:${s.helpline}`} className="btn-ghost"><Phone size={16} /> {t("helpline")} {s.helpline}</a>}
            </div>
            {d!.similar.length > 0 && (
              <div>
                <div className="label mb-2">{t("similar")}</div>
                <div className="grid gap-2">
                  {d!.similar.map((x) => (
                    <button key={x.id} onClick={() => onOpen(x.id)} className="card flex items-center gap-3 p-3 text-left hover:shadow-lift">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{x.name_en}</div>
                        <div className="truncate text-xs text-ink-mute">{x.name_local}</div>
                      </div>
                      <span className="text-xs tabular-nums text-ink-mute">{(x.sim * 100).toFixed(0)}</span>
                      <ArrowRight size={16} className="text-ink-mute" />
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-mute">Found by comparing stored Param 2 vectors — no extra model call.</p>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}

function List({ title, items, tone, mark, icon }: { title: string; items: string[]; tone: string; mark: string; icon?: React.ReactNode }) {
  return (
    <div>
      <div className="label mb-2 flex items-center gap-1.5">{icon}{title}</div>
      <ul className="space-y-1.5">
        {items.map((b) => <li key={b} className="flex gap-2 text-[15px]"><span className={`${tone} font-bold`}>{mark}</span><span>{b}</span></li>)}
      </ul>
    </div>
  );
}
