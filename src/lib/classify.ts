// Smistamento automatico del messaggio della maestra. Gira sul dispositivo: il testo non esce.
import type { RequestKind } from './types';
import { DEFAULT_OPTIONS } from './types';

export type Route = RequestKind | 'rappresentante';

export interface Proposal {
  route: Route;
  reason: string;
  title: string;
  description: string;
  eventDate: string; // yyyy-mm-dd
  eventTime: string;
  deadline: string; // yyyy-mm-ddThh:mm
  options: string[];
}

export const ROUTE_INFO: Record<Route, { label: string; to: string; emoji: string }> = {
  gita: { label: 'Gita con autorizzazione', to: 'tutte le famiglie', emoji: '🚌' },
  presenza: { label: 'Presenza', to: 'tutte le famiglie', emoji: '🙋' },
  sondaggio: { label: 'Sondaggio', to: 'tutte le famiglie', emoji: '📊' },
  info: { label: 'Raccolta informazioni privata', to: 'le famiglie (risposte visibili solo a te)', emoji: '🔒' },
  avviso: { label: 'Avviso con presa visione', to: 'tutte le famiglie', emoji: '📣' },
  personalizzato: { label: 'Modulo personalizzato', to: 'tutte le famiglie', emoji: '📝' },
  rappresentante: { label: 'Messaggio al rappresentante', to: 'il rappresentante dei genitori', emoji: '💬' },
};

const RULES: { route: Route; re: RegExp; reason: string }[] = [
  { route: 'info', re: /allergi|intolleran|farmac|medicin|salute|dieta|celiac|certificat|patologi|taglia|numero di telefono|recapit/i, reason: 'parla di informazioni personali o sanitarie' },
  { route: 'gita', re: /\bgit[ae]\b|uscita didattica|uscita|escursion|museo|teatro|fattoria|visita guidata|autorizz/i, reason: 'parla di una gita o di un\'autorizzazione' },
  { route: 'rappresentante', re: /regalo|colletta|raccolta (?:soldi|fondi)|organizz|rappresentant|potete (?:dire|chiedere)|puoi (?:dire|chiedere|girare)|discuter|lamentel|problema con/i, reason: 'è una cosa da organizzare tra genitori' },
  { route: 'sondaggio', re: /sondaggio|preferite|scegliete|votate|quale (?:giorno|data|orario)|cosa preferi|opzion/i, reason: 'chiede di scegliere tra più possibilità' },
  { route: 'presenza', re: /festa|recita|riunion|colloqui|assemblea|chi (?:viene|partecipa|c'è)|partecip|presenz|saggio|open day|laboratori/i, reason: 'chiede chi ci sarà' },
  { route: 'avviso', re: /ricord|portare|sciopero|chiusur|chius[ao]|avvis|comunic|vacanz|orario|uscita anticipata|pidocchi|grembiul/i, reason: 'è un avviso da leggere' },
];

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function mkDate(day: number, month: number, year?: number): Date | null {
  const now = new Date();
  let y = year ?? now.getFullYear();
  if (y < 100) y += 2000;
  const d = new Date(y, month, day, 12);
  if (d.getMonth() !== month) return null;
  if (year === undefined && d < new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) d.setFullYear(y + 1);
  return d;
}

interface Found { date: Date; index: number }

function findDates(text: string): Found[] {
  const out: Found[] = [];
  const t = text.toLowerCase();
  for (const m of t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/g)) {
    const d = mkDate(+m[1], +m[2] - 1, m[3] ? +m[3] : undefined);
    if (d) out.push({ date: d, index: m.index ?? 0 });
  }
  const mre = new RegExp(`\\b(\\d{1,2})(?:°|º)?\\s+(${MONTHS.join('|')})(?:\\s+(\\d{4}))?`, 'g');
  for (const m of t.matchAll(mre)) {
    const d = mkDate(+m[1], MONTHS.indexOf(m[2]), m[3] ? +m[3] : undefined);
    if (d) out.push({ date: d, index: m.index ?? 0 });
  }
  const rel: [RegExp, number][] = [[/\bdopodomani\b/, 2], [/\bdomani\b/, 1], [/\boggi\b/, 0]];
  for (const [re, add] of rel) {
    const m = re.exec(t);
    if (m) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + add); out.push({ date: d, index: m.index }); }
  }
  const days = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  for (const m of t.matchAll(/\b(domenica|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato)(?![a-zà-ù])/g)) {
    if (out.some((o) => Math.abs(o.index - (m.index ?? 0)) < 14)) continue; // "lunedì 3 marzo": vale la data
    const want = days.indexOf(m[1].replace(/i$/, 'ì'));
    const d = new Date(); d.setHours(12, 0, 0, 0);
    const add = (want - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + add);
    out.push({ date: d, index: m.index ?? 0 });
  }
  return out.sort((a, b) => a.index - b.index);
}

function findTime(text: string): string {
  const m = /\b(?:ore|alle|dalle|h)\s*(\d{1,2})(?:[:.](\d{2}))?/i.exec(text);
  if (!m) return '';
  const h = +m[1];
  if (h > 23) return '';
  return `${h}:${m[2] ?? '00'}`;
}

function makeTitle(text: string, route: Route): string {
  const first = text.split(/\n|(?<=[.!?])\s/).map((s) => s.trim()).find((s) => s.length > 3) ?? '';
  const clean = first.replace(/^(gentili|cari|care)\s+(genitori|famiglie)[,!]?\s*/i, '').replace(/[.!?]+$/, '');
  if (clean.length >= 4 && clean.length <= 70) return clean[0].toUpperCase() + clean.slice(1);
  if (clean.length > 70) return clean.slice(0, 67).replace(/\s+\S*$/, '') + '…';
  return ROUTE_INFO[route].label;
}

export function classify(text: string): Proposal {
  const body = text.trim();
  const rule = RULES.find((r) => r.re.test(body));
  const route: Route = rule?.route ?? 'avviso';
  const dates = findDates(body);
  const deadlineMatch = /\bentro\b|\bscadenza\b|\brispondete\b/i.exec(body);
  let deadlineDate: Date | undefined;
  let eventDate: Date | undefined;
  if (deadlineMatch) {
    deadlineDate = dates.find((d) => d.index > deadlineMatch.index)?.date;
    eventDate = dates.find((d) => d.date !== deadlineDate)?.date;
  } else {
    eventDate = dates[0]?.date;
  }
  if (!deadlineDate && eventDate && route !== 'avviso' && route !== 'rappresentante') {
    const d = new Date(eventDate); d.setDate(d.getDate() - 3);
    if (d > new Date()) deadlineDate = d;
  }
  const kind = route === 'rappresentante' ? 'avviso' : route;
  return {
    route,
    reason: rule ? 'Il testo ' + rule.reason + '.' : 'Non ho trovato parole chiave: lo propongo come avviso.',
    title: makeTitle(body, route),
    description: body,
    eventDate: eventDate ? iso(eventDate) : '',
    eventTime: findTime(body),
    deadline: deadlineDate ? iso(deadlineDate) + 'T20:00' : '',
    options: route === 'sondaggio' ? pollOptions(body) : [...DEFAULT_OPTIONS[kind]],
  };
}

function pollOptions(text: string): string[] {
  const m = /\b(?:tra|fra)\s+(.+?)(?:[.?!\n]|$)/i.exec(text);
  if (m) {
    const parts = m[1].split(/\s*,\s*|\s+o\s+|\s+oppure\s+/i).map((x) => x.trim()).filter(Boolean);
    if (parts.length >= 2 && parts.length <= 6) return parts.map((x) => x[0].toUpperCase() + x.slice(1));
  }
  return [...DEFAULT_OPTIONS.sondaggio];
}
