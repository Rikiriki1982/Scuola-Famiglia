import { useState } from 'react';
import { api } from '../lib/api';
import type { Role } from '../lib/types';
import Mic, { append } from '../Mic';

const TAB_NAME: Record<string, string> = { manage: 'Home', requests: 'Home', calendar: 'Calendario', questions: 'Assistente', assistant: 'Assistente', staff: 'Messaggi', news: 'Avvisi', class: 'Famiglie' };

const QUICK: Record<'staff' | 'family', string[]> = {
  staff: ['Come invito i genitori?', 'Come apro i colloqui?', "Come istruisco l'assistente?", 'Come mando una gita?'],
  family: ['Come avviso un\'assenza?', 'Come prenoto un colloquio?', 'Come metto un oggetto perso?', 'Come attivo le notifiche?'],
};

export default function Help({ roles, tabs, onGo }: { roles: Set<Role>; tabs: string[]; onGo: (tab: string) => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [ans, setAns] = useState<{ risposta: string; scheda: string } | null>(null);
  const [err, setErr] = useState('');
  const staff = roles.has('teacher') || roles.has('admin');

  const ask = async (question: string) => {
    if (!question.trim()) return;
    setQ(question); setBusy(true); setErr(''); setAns(null);
    try { setAns(await api('/api/help', { question, roles: [...roles] })); }
    catch { setErr('Ora non riesco a rispondere. Guarda la guida qui sotto.'); }
    setBusy(false);
  };
  const go = ans?.scheda && (tabs.includes(ans.scheda) || ans.scheda === 'class') ? ans.scheda : '';

  return (
    <form className="card help-card" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
      <h2>Come si fa…?</h2>
      <p className="sub">Scrivi o detta cosa vuoi fare nell'app.</p>
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Es. come prenoto un colloquio?" aria-label="Cosa vuoi fare" />
      <div className="row wrap">
        <button className="btn primary" disabled={busy || !q.trim()}>{busy ? 'Cerco…' : 'Chiedi'}</button>
        <Mic onText={(t) => { const v = append(q, t); setQ(v); ask(v); }} />
      </div>
      {!ans && !busy && (
        <div className="help-quick">
          {QUICK[staff ? 'staff' : 'family'].map((x) => <button type="button" key={x} className="chip-btn" onClick={() => ask(x)}>{x}</button>)}
        </div>
      )}
      {err && <div className="error">{err}</div>}
      {ans && (
        <div className="help-answer">
          {ans.risposta}
          {go && <div style={{ marginTop: 10 }}><button type="button" className="btn primary" onClick={() => onGo(go)}>Portami lì: {TAB_NAME[go] ?? go} →</button></div>}
        </div>
      )}
    </form>
  );
}
