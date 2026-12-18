// Funzioni lato server (Cloudflare Pages Functions). Leggono il database con il token dell'utente,
// quindi valgono le stesse regole di accesso dell'app.
export const SUPABASE_URL = 'https://satuqgqtdwdnncfqzagg.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_gt2r_K3W9VVKh8L3Y8eIfQ_CXckwt9M';
// Mistral Small 3.1 (Mistral AI, UE), eseguito da Cloudflare. Il modello Qwen3 previsto è stato ritirato il 20/11/2026.
export const MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';

export interface Env { AI: { run: (model: string, input: unknown) => Promise<any> } }

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

export async function db(token: string, path: string, init: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error('db ' + r.status);
  return r.json();
}

export function tokenOf(request: Request): string | null {
  const h = request.headers.get('authorization') ?? '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

export interface Doc { id: string; title: string; content: string }

export async function loadKnowledge(token: string, classId: string) {
  const id = encodeURIComponent(classId);
  const [docs, faqs] = await Promise.all([
    db(token, `knowledge_docs?class_id=eq.${id}&select=id,title,content&order=updated_at.desc`) as Promise<Doc[]>,
    db(token, `faqs?class_id=eq.${id}&select=question,answer&order=created_at.desc&limit=60`) as Promise<{ question: string; answer: string }[]>,
  ]);
  return { docs, faqs };
}

export async function isStaff(token: string, classId: string, fn = 'is_staff'): Promise<boolean> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_class: classId }),
  });
  return r.ok && (await r.json()) === true;
}

// Maestre, supervisore e chi ha il permesso "istruire"
export const canTeach = (token: string, classId: string) => isStaff(token, classId, 'can_teach');

// Estrae l'oggetto JSON dalla risposta del modello (toglie eventuale ragionamento <think>).
export function parseJson(raw: unknown): any {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(clean.slice(start, end + 1)); } catch { return null; }
}

export async function chat(env: Env, system: string, user: string, maxTokens = 400) {
  const out = await env.AI.run(MODEL, {
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    max_tokens: maxTokens,
    temperature: 0.1,
  });
  const choice = out?.choices?.[0]?.message?.content ?? out?.response ?? out;
  return parseJson(choice);
}

const STOP = new Set(['della', 'delle', 'dello', 'degli', 'alla', 'alle', 'nella', 'nelle', 'sono', 'come', 'quando', 'dove', 'cosa', 'anche', 'questo', 'questa', 'quale', 'quali', 'perche']);
const words = (s: string) => new Set(s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w)));

// Tiene il contesto entro ~12.000 caratteri, preferendo le schede più vicine alla domanda.
export function pick(docs: Doc[], question: string, limit = 12000): Doc[] {
  const q = words(question);
  const scored = docs.map((d) => {
    const w = words(d.title + ' ' + d.content);
    return { d, s: [...q].filter((x) => w.has(x)).length };
  }).sort((a, b) => b.s - a.s);
  const out: Doc[] = []; let size = 0;
  for (const { d } of scored) {
    const len = d.title.length + d.content.length;
    if (size + len > limit) continue;
    out.push(d); size += len;
  }
  return out;
}
