// All requests go to the same origin under /api. nginx (Docker) or the Vite dev proxy forwards them
// to the FastAPI backend, so the frontend never needs to know the backend's address.

export type Stats = { model: string; texts: number; cached: number; api_texts: number; api_calls: number; ms: number };

export type Scheme = {
  id: string; name_en: string; name_local: string; ministry: string; tags: string[];
  overview: string; benefits: string[]; eligibility: string[]; documents: string[]; apply: string;
  url: string; helpline?: string; local: { lang: string; text: string };
};

export type SearchResult = {
  id: string; score: number; relative: number; match: "strong" | "good" | "possible";
  best_passage: { kind: string; lang: string; text: string; sim: number };
  scheme: Scheme;
};

export type Dept = { id: string; name_en: string; name_hi: string; icon: string; color: string };

export type Grievance = {
  id: number; ticket: string; text: string; lang: string; district: string | null; dept_id: string | null;
  dept_confidence: number | null; needs_review: boolean; urgency: string | null; urgency_score: number | null;
  duplicate_of: number | null; duplicate_ticket: string | null; dup_similarity: number | null;
  status: "open" | "in_progress" | "resolved"; created_at: string; repeat_count?: number;
};

export type Similar = {
  id: number; ticket: string; text: string; lang: string; district: string | null; dept_id: string;
  status: string; created_at: string; sim: number;
};

export type Analysis = {
  lang: string;
  routing: { dept_id: string; confidence: number; margin: number; needs_review: boolean;
    top: { dept_id: string; score: number; prob: number }[] };
  urgency: { level: string; score: number };
  similar: Similar[];
  duplicate: Similar | null;
  dup_threshold: number;
  stats: Stats;
  id?: number; ticket?: string; duplicate_of?: number | null;
};

export type Health = {
  status: "starting" | "indexing" | "evaluating" | "ready" | "error";
  detail: string; error: string | null; model: string; dev_mode: boolean;
  counts: { schemes: number; passages: number; passages_indexed: number; grievances: number; cached_vectors: number };
};

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try {
      const j = await r.json();
      msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail);
    } catch { /* not json */ }
    throw new Error(msg);
  }
  return r.json();
}

export const api = {
  health: () => req<Health>("/api/health"),
  meta: () => req<{ departments: Dept[]; tags: string[]; languages: Record<string, string> }>("/api/meta"),
  search: (q: string, tags: string[]) =>
    req<{ query: string; query_lang: string; results: SearchResult[]; stats: Stats }>("/api/schemes/search", {
      method: "POST", body: JSON.stringify({ q, tags, k: 8 }),
    }),
  scheme: (id: string) =>
    req<{ scheme: Scheme; similar: { id: string; sim: number; name_en: string; name_local: string; tags: string[] }[] }>(
      `/api/schemes/${id}`),
  fileGrievance: (text: string, district: string, name: string) =>
    req<Analysis>("/api/grievances", { method: "POST", body: JSON.stringify({ text, district, name }) }),
  grievances: (limit = 60) => req<Grievance[]>(`/api/grievances?limit=${limit}`),
  updateGrievance: (id: number, body: { status?: string; dept_id?: string }) =>
    req<Grievance>(`/api/grievances/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  insights: () => req<any>("/api/insights"),
  evalGet: () => req<any>("/api/eval"),
  evalRun: () => req<any>("/api/eval/run", { method: "POST" }),
  modelCalls: () => req<any>("/api/model-calls"),
};

export function liveSocket(onMsg: (m: any) => void): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let ping: number | undefined;
  const connect = () => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/api/ws`);
    ws.onmessage = (e) => { try { onMsg(JSON.parse(e.data)); } catch { /* ignore */ } };
    ws.onopen = () => { ping = window.setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25000); };
    ws.onclose = () => { window.clearInterval(ping); if (!closed) setTimeout(connect, 2000); };
  };
  connect();
  return () => { closed = true; window.clearInterval(ping); ws?.close(); };
}
