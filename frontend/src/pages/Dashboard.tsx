import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Layers, RefreshCw } from "lucide-react";
import { DeptCtx } from "../App";
import { api, Grievance, liveSocket } from "../api";
import { LANG_LABEL, useT } from "../i18n";
import { Bar, DeptBadge, Kpi, LangBadge, SectionTitle, timeAgo } from "../components";

const STATUS_STYLE: Record<string, string> = {
  open: "bg-rose-50 text-rose-600", in_progress: "bg-amber-50 text-amber-700", resolved: "bg-leaf-50 text-leaf-600",
};

export default function Dashboard() {
  const t = useT();
  const depts = useContext(DeptCtx);
  const [ins, setIns] = useState<any>(null);
  const [rows, setRows] = useState<Grievance[]>([]);
  const [filter, setFilter] = useState<string>("");
  const [pulse, setPulse] = useState(0);
  const timer = useRef<number>();

  const load = useCallback(async () => {
    const [i, g] = await Promise.all([api.insights(), api.grievances(100)]);
    setIns(i); setRows(g);
  }, []);

  useEffect(() => {
    load().catch(() => {});
    return liveSocket(() => {
      setPulse((p) => p + 1);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => load().catch(() => {}), 400);
    });
  }, [load]);

  const update = async (id: number, body: { status?: string; dept_id?: string }) => {
    const g = await api.updateGrievance(id, body);
    setRows((xs) => xs.map((x) => (x.id === id ? { ...x, ...g } : x)));
  };

  if (!ins) return <div className="mx-auto max-w-7xl space-y-4 px-4 py-10 sm:px-6">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-32" />)}</div>;
  const tot = ins.totals;
  const maxDept = Math.max(1, ...ins.by_dept.map((d: any) => d.n));
  const maxLang = Math.max(1, ...ins.by_lang.map((d: any) => d.n));
  const shown = rows.filter((r) => !filter || r.dept_id === filter);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t("d_title")}</h1>
          <p className="mt-1 text-ink-soft">{t("d_sub")}</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-ink-mute">
          <span key={pulse} className="h-2.5 w-2.5 animate-pulseDot rounded-full bg-leaf-500" /> live
          <button onClick={() => load()} className="btn-ghost py-2"><RefreshCw size={15} /></button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <Kpi label={t("total")} value={tot.total} accent="#4b3df0" />
        <Kpi label={t("open")} value={tot.open} accent="#e11d48" />
        <Kpi label={t("urgent")} value={tot.urgent} accent="#ff7a1a" />
        <Kpi label={t("repeats")} value={tot.repeats} accent="#16a06a" sub="merged across languages" />
        <Kpi label={t("review")} value={tot.review} accent="#8a87a3" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <SectionTitle title={t("by_dept")} />
          <div className="space-y-2.5">
            {ins.by_dept.map((d: any) => (
              <button key={d.dept_id} onClick={() => setFilter(filter === d.dept_id ? "" : d.dept_id)}
                className={`grid w-full grid-cols-[180px_1fr_40px] items-center gap-3 rounded-lg px-1 py-0.5 text-left text-sm transition hover:bg-cream ${filter === d.dept_id ? "bg-indigox-50" : ""}`}>
                <DeptBadge id={d.dept_id} />
                <Bar value={d.n / maxDept} color={depts[d.dept_id]?.color} className="h-3" />
                <span className="text-right font-semibold tabular-nums">{d.n}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="card p-5">
          <SectionTitle title={t("by_lang")} sub={`${ins.by_lang.length} languages`} />
          <div className="space-y-2.5">
            {ins.by_lang.map((d: any) => (
              <div key={d.lang} className="grid grid-cols-[90px_1fr_32px] items-center gap-3 text-sm">
                <span className="font-medium">{LANG_LABEL[d.lang] ?? d.lang}</span>
                <Bar value={d.n / maxLang} color="#ff7a1a" className="h-3" />
                <span className="text-right tabular-nums">{d.n}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div>
        <SectionTitle title={t("themes")} sub="Complaints grouped by meaning (k-means on Param 2 vectors). Same issue, any language, one theme." />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ins.themes.map((th: any, i: number) => (
            <div key={i} className="card animate-rise p-5" style={{ animationDelay: `${i * 40}ms` }}>
              <div className="flex items-center gap-2">
                <Layers size={16} className="text-indigox-500" />
                <DeptBadge id={th.top_dept} />
                <span className="ml-auto text-2xl font-extrabold tabular-nums">{th.size}</span>
              </div>
              <p className="mt-3 line-clamp-3 text-sm">“{th.examples[0]?.text}”</p>
              <div className="mt-3 flex flex-wrap gap-1">
                {Object.entries(th.langs).map(([l, n]: any) => (
                  <span key={l} className="rounded-md bg-indigox-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigox-700">
                    {LANG_LABEL[l] ?? l} ×{n}
                  </span>
                ))}
              </div>
              {Object.keys(th.districts).length > 0 &&
                <div className="mt-2 text-xs text-ink-mute">📍 {Object.keys(th.districts).join(" · ")}</div>}
            </div>
          ))}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-ink/5 px-5 py-4">
          <h2 className="font-bold">{t("recent")}</h2>
          {filter && <button onClick={() => setFilter("")} className="chip chip-on">✕ <DeptBadge id={filter} /></button>}
          <span className="ml-auto text-xs text-ink-mute">{shown.length} shown</span>
        </div>
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-cream text-left text-xs uppercase tracking-wider text-ink-mute">
              <tr><th className="px-5 py-3">Ticket</th><th className="px-3 py-3">Complaint</th><th className="px-3 py-3">Department</th>
                <th className="px-3 py-3">Flags</th><th className="px-3 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-ink/5">
              {shown.map((g) => (
                <tr key={g.id} className="align-top hover:bg-cream/60">
                  <td className="px-5 py-3">
                    <div className="font-bold">{g.ticket}</div>
                    <div className="text-xs text-ink-mute">{timeAgo(g.created_at)}</div>
                  </td>
                  <td className="max-w-md px-3 py-3">
                    <p className="line-clamp-2">{g.text}</p>
                    <div className="mt-1 flex items-center gap-2 text-xs text-ink-mute"><LangBadge lang={g.lang} />{g.district}</div>
                  </td>
                  <td className="px-3 py-3">
                    <select value={g.dept_id ?? ""} onChange={(e) => update(g.id, { dept_id: e.target.value })}
                      className="rounded-lg border-0 bg-transparent py-1 pl-1 pr-7 text-sm ring-1 ring-ink/10 focus:ring-indigox-500">
                      {Object.values(depts).map((d) => <option key={d.id} value={d.id}>{d.icon} {d.name_en}</option>)}
                    </select>
                    {g.dept_confidence != null && <div className="mt-1 text-xs text-ink-mute">{(g.dept_confidence * 100).toFixed(0)}% confidence</div>}
                  </td>
                  <td className="space-y-1 px-3 py-3 text-xs">
                    {g.urgency === "urgent" && <div className="w-fit rounded bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-600">urgent</div>}
                    {g.duplicate_ticket && <div className="w-fit rounded bg-saffron-50 px-1.5 py-0.5 font-semibold text-saffron-600">repeat of {g.duplicate_ticket}</div>}
                    {!!g.repeat_count && <div className="w-fit rounded bg-indigox-50 px-1.5 py-0.5 font-semibold text-indigox-700">+{g.repeat_count} repeats</div>}
                    {g.needs_review && <div className="w-fit rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700">check dept</div>}
                  </td>
                  <td className="px-3 py-3">
                    <select value={g.status} onChange={(e) => update(g.id, { status: e.target.value })}
                      className={`rounded-lg border-0 py-1 pl-2 pr-7 text-xs font-semibold ${STATUS_STYLE[g.status]}`}>
                      <option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
