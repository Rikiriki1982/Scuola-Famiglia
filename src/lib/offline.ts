// Ultima versione vista di calendario e avvisi, solo su questo telefono, per quando manca la rete.
// Si cancella quando si esce dall'app.
const PREFIX = 'copia:';

export function saveCopy(key: string, data: unknown) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), data })); } catch { /* memoria piena: pazienza */ }
}
export function readCopy<T>(key: string): { at: number; data: T } | null {
  try { const raw = localStorage.getItem(PREFIX + key); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export function clearCopies() {
  Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
}
