import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, Link2, Loader2, Radio, Send, ShieldAlert, UserCheck } from "lucide-react";
import { Analysis, api, Grievance, liveSocket } from "../api";
import { LANG_LABEL, useT } from "../i18n";
import { Bar, CallBadge, DeptBadge, LangBadge, timeAgo } from "../components";

const SAMPLES = [
  { lang: "hi", district: "Pune", text: "हडपसर में पिछले चार-पाँच दिनों से नलों में पानी नहीं आ रहा, लोग टैंकर से पानी खरीद रहे हैं।" },
  { lang: "en", district: "Hyderabad", text: "Sparks are coming out of the Kukatpally transformer, it may explode anytime. Please send someone urgently." },
  { lang: "ta", district: "Chennai", text: "ரேஷன் கடையில் இந்த மாதம் அரிசி கொடுக்கவில்லை, கடை பெரும்பாலும் மூடியே இருக்கிறது." },
  { lang: "bn", district: "Kolkata", text: "আমাদের পাড়ায় রাতে চুরি বেড়ে গেছে, পুলিশ টহল দেয় না।" },
  { lang: "mr", district: "Nagpur", text: "शाळेतील मुलांना अजून पाठ्यपुस्तके मिळालेली नाहीत आणि शिक्षक वेळेवर येत नाहीत." },
  { lang: "kn", district: "Bengaluru", text: "ಆಸ್ಪತ್ರೆಯಲ್ಲಿ ವೈದ್ಯರಿಲ್ಲ, ಗರ್ಭಿಣಿಯರನ್ನು ಬೇರೆ ಊರಿಗೆ ಕಳುಹಿಸುತ್ತಿದ್ದಾರೆ." },
];

export default function GrievanceDesk() {
  const t = useT();
  const [text, setText] = useState("");
  const [district, setDistrict] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Analysis | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      setRes(await api.fileGrievance(text.trim(), district.trim(), name.trim()));
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t("c_title")}</h1>
          <p className="mt-2 max-w-2xl text-ink-soft">{t("c_sub")}</p>
        </div>

        <form onSubmit={submit} className="card space-y-4 p-5 sm:p-6">
          <div>
            <label className="label">{t("c_text")}</label>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} required minLength={8}
              className="input mt-2 resize-y text-[15px] leading-relaxed" placeholder="नल में पानी नहीं आ रहा… / No water supply since… / தண்ணீர் வரவில்லை…" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">{t("c_district")}</label>
              <input value={district} onChange={(e) => setDistrict(e.target.value)} className="input mt-2" placeholder="Pune" /></div>
            <div><label className="label">{t("c_name")}</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="input mt-2" /></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="label mr-1">{t("c_samples")}</span>
            {SAMPLES.map((s) => (
              <button type="button" key={s.text} onClick={() => { setText(s.text); setDistrict(s.district); setRes(null); }}
                className="chip max-w-[220px] truncate"><span className="text-[10px] font-bold text-saffron-600">{LANG_LABEL[s.lang]}</span>{s.text}</button>
            ))}
          </div>
          <div className="flex items-center justify-end gap-3">
            {err && <span className="text-sm text-rose-600">{err}</span>}
            <button className="btn-primary" disabled={busy || text.trim().length < 8}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} {t("c_submit")}
            </button>
          </div>
        </form>

        {res && <Result r={res} />}
      </div>
      <LiveFeed />
    </div>
  );
}

function Result({ r }: { r: Analysis }) {
  const t = useT();
  const urgent = r.urgency.level === "urgent";
  return (
    <div className="card animate-rise overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-ink/5 bg-gradient-to-r from-leaf-50 to-white px-5 py-4 sm:px-6">
        <CheckCircle2 className="text-leaf-500" />
        <div>
          <div className="label">{t("c_ticket")}</div>
          <div className="text-xl font-extrabold tracking-tight">{r.ticket}</div>
        </div>
        <button onClick={() => navigator.clipboard?.writeText(r.ticket || "")} className="rounded-lg p-1.5 text-ink-mute hover:bg-white" title="Copy"><Copy size={16} /></button>
        <div className="ml-auto flex items-center gap-2"><LangBadge lang={r.lang} /><CallBadge stats={r.stats} /></div>
      </div>

      <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-2">
        <div>
          <div className="label mb-2">{t("c_routed")}</div>
          <DeptBadge id={r.routing.dept_id} size="lg" />
          <div className="mt-4 space-y-2.5">
            {r.routing.top.map((x, i) => (
              <div key={x.dept_id} className="grid grid-cols-[1fr_120px_44px] items-center gap-3 text-sm">
                <DeptBadge id={x.dept_id} />
                <Bar value={x.prob} color={i === 0 ? "#4b3df0" : "#c9c5e0"} />
                <span className="text-right tabular-nums text-ink-soft">{(x.prob * 100).toFixed(0)}%</span>
              </div>
            ))}
          </div>
          {r.routing.needs_review && (
            <div className="mt-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-200">
              <UserCheck size={18} className="shrink-0" /> {t("c_review")}
            </div>
          )}
        </div>
        <div>
          <div className="label mb-2">Priority</div>
          <div className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 font-semibold ${urgent ? "bg-rose-50 text-rose-600" : "bg-ink/5 text-ink-soft"}`}>
            {urgent ? <ShieldAlert size={18} /> : <CheckCircle2 size={18} />} {urgent ? t("c_urgent") : t("c_normal")}
          </div>
          <div className="mt-3"><Bar value={r.urgency.score} color={urgent ? "#e11d48" : "#8a87a3"} /></div>
          <p className="mt-1 text-xs text-ink-mute">urgency score {(r.urgency.score * 100).toFixed(0)} / 100 — closeness to emergency vs routine examples</p>

          {r.duplicate && (
            <div className="mt-5 rounded-xl bg-saffron-50 p-4 ring-1 ring-saffron-100">
              <div className="flex items-center gap-2 font-semibold text-saffron-600"><Link2 size={16} /> {t("c_dup")} {r.duplicate.ticket}</div>
              <p className="mt-1 text-xs text-ink-soft">{t("c_dup_sub")}</p>
              <p className="mt-2 text-sm">“{r.duplicate.text}”</p>
              <div className="mt-2 flex items-center gap-2 text-xs text-ink-mute">
                <LangBadge lang={r.duplicate.lang} /> {r.duplicate.district} · similarity {(r.duplicate.sim * 100).toFixed(0)}
              </div>
            </div>
          )}
        </div>
      </div>

      {r.similar.length > 0 && (
        <div className="border-t border-ink/5 px-5 py-4 sm:px-6">
          <div className="label mb-3">{t("c_similar")}</div>
          <div className="grid gap-2">
            {r.similar.slice(0, 4).map((s) => (
              <div key={s.id} className="flex items-start gap-3 rounded-xl bg-cream p-3 text-sm">
                <span className="w-10 shrink-0 text-right font-bold tabular-nums text-indigox-600">{(s.sim * 100).toFixed(0)}</span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2">{s.text}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-mute">
                    <span className="font-semibold">{s.ticket}</span><LangBadge lang={s.lang} /><DeptBadge id={s.dept_id} />{s.district}
                  </div>
                </div>
                {s.sim >= r.dup_threshold && <AlertTriangle size={16} className="shrink-0 text-saffron-500" />}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function LiveFeed() {
  const t = useT();
  const [items, setItems] = useState<Grievance[]>([]);
  const [fresh, setFresh] = useState<number | null>(null);
  useEffect(() => {
    api.grievances(15).then(setItems).catch(() => {});
    return liveSocket((m) => {
      if (m.type === "grievance:new") {
        setItems((xs) => [m.item, ...xs].slice(0, 15));
        setFresh(m.item.id);
      }
    });
  }, []);
  return (
    <aside className="card h-fit overflow-hidden lg:sticky lg:top-24">
      <div className="flex items-center gap-2 border-b border-ink/5 px-5 py-4">
        <Radio size={16} className="text-rose-500" />
        <span className="font-bold">{t("live")}</span>
        <span className="ml-auto flex items-center gap-1.5 text-xs text-ink-mute"><span className="h-2 w-2 animate-pulseDot rounded-full bg-leaf-500" /> WebSocket</span>
      </div>
      <ul className="scrollbar-thin max-h-[640px] divide-y divide-ink/5 overflow-y-auto">
        {items.map((g) => (
          <li key={g.id} className={`px-5 py-3 ${g.id === fresh ? "animate-flash" : ""}`}>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold">{g.ticket}</span>
              <LangBadge lang={g.lang} />
              {g.urgency === "urgent" && <span className="rounded bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-600">urgent</span>}
              {g.duplicate_ticket && <span className="rounded bg-saffron-50 px-1.5 py-0.5 font-semibold text-saffron-600">↻ {g.duplicate_ticket}</span>}
              <span className="ml-auto text-ink-mute">{timeAgo(g.created_at)}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-sm">{g.text}</p>
            <div className="mt-1.5"><DeptBadge id={g.dept_id} /></div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
