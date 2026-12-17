import { createContext, useEffect, useState } from "react";
import { BarChart3, FlaskConical, Info, Megaphone, Menu, Search, X } from "lucide-react";
import { api, Dept, Health } from "./api";
import { UiCtx, UiLang, useT } from "./i18n";
import SchemeFinder from "./pages/SchemeFinder";
import GrievanceDesk from "./pages/GrievanceDesk";
import Dashboard from "./pages/Dashboard";
import Evaluation from "./pages/Evaluation";
import HowItWorks from "./pages/HowItWorks";

export const DeptCtx = createContext<Record<string, Dept>>({});

const ROUTES = [
  { id: "find", key: "nav_find", icon: Search },
  { id: "complain", key: "nav_complain", icon: Megaphone },
  { id: "dashboard", key: "nav_dash", icon: BarChart3 },
  { id: "evaluation", key: "nav_eval", icon: FlaskConical },
  { id: "how", key: "nav_how", icon: Info },
] as const;
type RouteId = (typeof ROUTES)[number]["id"];

function useRoute(): [RouteId, (r: RouteId) => void] {
  const read = () => (location.hash.replace("#/", "") || "find") as RouteId;
  const [r, setR] = useState<RouteId>(read);
  useEffect(() => {
    const on = () => { setR(read()); window.scrollTo({ top: 0 }); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return [r, (x) => { location.hash = `#/${x}`; }];
}

export default function App() {
  const [ui, setUi] = useState<UiLang>(() => (localStorage.getItem("ui") as UiLang) || "en");
  const [route, go] = useRoute();
  const [health, setHealth] = useState<Health | null>(null);
  const [depts, setDepts] = useState<Record<string, Dept>>({});

  useEffect(() => { localStorage.setItem("ui", ui); document.documentElement.lang = ui; }, [ui]);
  useEffect(() => {
    let t: number;
    const poll = async () => {
      try {
        const h = await api.health();
        setHealth(h);
        t = window.setTimeout(poll, h.status === "ready" ? 30000 : 2500);
      } catch {
        setHealth(null);
        t = window.setTimeout(poll, 3000);
      }
    };
    poll();
    api.meta().then((m) => setDepts(Object.fromEntries(m.departments.map((d) => [d.id, d])))).catch(() => {});
    return () => clearTimeout(t);
  }, []);

  return (
    <UiCtx.Provider value={ui}>
      <DeptCtx.Provider value={depts}>
        <div className="min-h-screen">
          <Header route={route} go={go} ui={ui} setUi={setUi} health={health} />
          <StatusBanner health={health} />
          <main key={route} className="animate-rise">
            {route === "find" && <SchemeFinder ready={health?.status === "ready"} />}
            {route === "complain" && <GrievanceDesk />}
            {route === "dashboard" && <Dashboard />}
            {route === "evaluation" && <Evaluation />}
            {route === "how" && <HowItWorks />}
          </main>
          <Footer />
        </div>
      </DeptCtx.Provider>
    </UiCtx.Provider>
  );
}

function Header({ route, go, ui, setUi, health }: {
  route: RouteId; go: (r: RouteId) => void; ui: UiLang; setUi: (l: UiLang) => void; health: Health | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-ink/5 bg-cream/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <a href="#/find" className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="h-9 w-9 rounded-xl shadow-lift" />
          <div className="leading-tight">
            <div className="whitespace-nowrap text-[17px] font-extrabold tracking-tight">JanSetu <span className="font-semibold text-saffron-500">जनसेतु</span></div>
            <div className="hidden whitespace-nowrap text-[11px] text-ink-mute sm:block">{t("tagline")}</div>
          </div>
        </a>
        <nav className="ml-4 hidden items-center gap-1 xl:flex">
          {ROUTES.map(({ id, key, icon: Icon }) => (
            <button key={id} onClick={() => go(id)}
              className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition ${
                route === id ? "bg-indigox-50 text-indigox-700" : "text-ink-soft hover:bg-white hover:text-ink"}`}>
              <Icon size={16} /> {t(key)}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ModelPill health={health} />
          <select value={ui} onChange={(e) => setUi(e.target.value as UiLang)} aria-label="Interface language"
            className="rounded-xl border-0 bg-white py-2 pl-3 pr-8 text-sm ring-1 ring-ink/10 focus:ring-2 focus:ring-indigox-500">
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
            <option value="mr">मराठी</option>
          </select>
          <button className="rounded-xl p-2 ring-1 ring-ink/10 xl:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="grid gap-1 border-t border-ink/5 px-4 py-3 xl:hidden">
          {ROUTES.map(({ id, key, icon: Icon }) => (
            <button key={id} onClick={() => { go(id); setOpen(false); }}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium ${
                route === id ? "bg-indigox-50 text-indigox-700" : "text-ink-soft"}`}>
              <Icon size={18} /> {t(key)}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
}

function ModelPill({ health }: { health: Health | null }) {
  if (!health) return <span className="hidden rounded-full bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 sm:inline">API offline</span>;
  const live = health.status === "ready";
  const color = health.dev_mode ? "bg-amber-50 text-amber-700 ring-amber-200" : live
    ? "bg-leaf-50 text-leaf-600 ring-leaf-500/20" : "bg-indigox-50 text-indigox-700 ring-indigox-100";
  const dot = health.dev_mode ? "bg-amber-500" : live ? "bg-leaf-500" : "bg-indigox-500";
  return (
    <span title={health.model} className={`hidden items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 sm:inline-flex ${color}`}>
      <span className={`h-2 w-2 rounded-full ${dot} ${live ? "" : "animate-pulseDot"}`} />
      {health.dev_mode ? "DEV MODE" : "Param 2 Embedding"}{!live && ` · ${health.status}`}
    </span>
  );
}

function StatusBanner({ health }: { health: Health | null }) {
  if (!health) return null;
  if (health.status === "error")
    return <div className="bg-rose-600 px-4 py-2 text-center text-sm text-white">Setup error: {health.error}</div>;
  if (health.dev_mode)
    return (
      <div className="bg-amber-100 px-4 py-2 text-center text-xs text-amber-900 sm:text-sm">
        DEV MODE: no <code className="font-mono">PARAM_API_KEY</code> set, so a non-AI character-hash vectoriser stands in.
        Add the key to <code className="font-mono">.env</code> and restart to use Param 2 Embedding.
      </div>
    );
  if (health.status !== "ready")
    return (
      <div className="bg-indigox-900 px-4 py-2 text-center text-xs text-indigox-100 sm:text-sm">
        <span className="mr-2 inline-block h-2 w-2 animate-pulseDot rounded-full bg-saffron-400" />
        Preparing the index with Param 2 Embedding: {health.status}… {health.counts.passages_indexed}/{health.counts.passages} passages
      </div>
    );
  return null;
}

function Footer() {
  return (
    <footer className="mt-20 border-t border-ink/5 py-10 text-center text-sm text-ink-mute">
      <p>JanSetu · Built for the BharatGen Embeddathon 2026 · The only AI model inside is <b className="text-ink-soft">Param 2 Embedding</b>.</p>
      <p className="mt-1">Scheme details are summaries — always confirm on the official portal before applying.</p>
    </footer>
  );
}
