import { useContext } from "react";
import { Cpu, Database } from "lucide-react";
import { DeptCtx } from "./App";
import { Stats } from "./api";
import { LANG_LABEL, UiCtx } from "./i18n";

export function LangBadge({ lang, className = "" }: { lang: string; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-md bg-indigox-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigox-700 ${className}`}>
      {LANG_LABEL[lang] ?? lang}
    </span>
  );
}

export function DeptBadge({ id, size = "sm" }: { id: string | null; size?: "sm" | "lg" }) {
  const depts = useContext(DeptCtx);
  const ui = useContext(UiCtx);
  const d = id ? depts[id] : undefined;
  if (!d) return <span className="text-xs text-ink-mute">—</span>;
  const name = ui === "en" ? d.name_en : d.name_hi;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg font-semibold ${size === "lg" ? "px-3 py-1.5 text-base" : "px-2 py-0.5 text-xs"}`}
      style={{ background: `${d.color}14`, color: d.color }}>
      <span>{d.icon}</span>{name}
    </span>
  );
}

export function Bar({ value, color = "#4b3df0", className = "h-2" }: { value: number; color?: string; className?: string }) {
  return (
    <div className={`w-full overflow-hidden rounded-full bg-ink/5 ${className}`}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(2, Math.min(100, value * 100))}%`, background: color }} />
    </div>
  );
}

export function CallBadge({ stats }: { stats?: Stats }) {
  if (!stats) return null;
  const cached = stats.api_calls === 0;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-ink-soft ring-1 ring-ink/10"
      title={`model: ${stats.model}`}>
      {cached ? <Database size={12} /> : <Cpu size={12} />}
      {cached ? "cached vector · 0 model calls" : `${stats.api_calls} Param 2 call · ${stats.ms} ms`}
    </span>
  );
}

export function Kpi({ label, value, accent, sub }: { label: string; value: number | string; accent: string; sub?: string }) {
  return (
    <div className="card relative overflow-hidden p-4 sm:p-5">
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} />
      <div className="label">{label}</div>
      <div className="mt-1 text-3xl font-extrabold tabular-nums tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-mute">{sub}</div>}
    </div>
  );
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function pct(x: number | null | undefined, d = 0) {
  return x == null ? "—" : `${(x * 100).toFixed(d)}%`;
}

export function SectionTitle({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
        {sub && <p className="text-sm text-ink-mute">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
