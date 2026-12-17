import { useEffect, useState } from 'react';
import Mic, { append } from '../Mic';
import { supabase } from '../lib/supabase';
import type { Ctx, Question } from '../lib/types';
import { api } from '../lib/api';

// L'assistente chiede la risposta al modello IA (Cloudflare Workers AI, /api/ask) usando solo le schede della classe.
// Se il servizio non risponde, ripiega sulla ricerca semplice tra le risposte frequenti.
const STOP = new Set(['della', 'delle', 'dello', 'degli', 'alla', 'alle', 'allo', 'agli', 'nella', 'nelle', 'sono', 'come', 'quando', 'dove', 'cosa', 'anche', 'questo', 'questa', 'quale', 'quali', 'perché', 'posso', 'può', 'deve', 'devo', 'serve', 'bisogna', 'mio', 'mia', 'figlio', 'figlia', 'bambino', 'bambina']);
const words = (s: string) => new Set(s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w)));

interface Faq { id: string; question: string; answer: string }

function bestFaq(q: string, faqs: Faq[]): Faq | null {
  const qw = words(q);
  let best: Faq | null = null; let score = 0;
  for (const f of faqs) {
    const fw = words(f.question + ' ' + f.answer);
    const shared = [...qw].filter((w) => fw.has(w)).length;
    const s = shared / Math.max(qw.size, 1);
    if (shared >= 2 && s > score) { best = f; score = s; }
  }
  return score >= 0.5 ? best : null;
}

export default function Assistant({ ctx }: { ctx: Ctx }) {
  const [list, setList] = useState<Question[]>([]);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [text, setText] = useState('');
  const [personal, setPersonal] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [{ data: q }, { data: f }] = await Promise.all([
      supabase.from('questions').select('*').eq('class_id', ctx.classId).eq('asked_by', ctx.userId).order('created_at'),
      supabase.from('faqs').select('id, question, answer, class_id, created_at').eq('school_id', ctx.schoolId).order('created_at', { ascending: false }),
    ]);
    setList((q ?? []) as Question[]);
    setFaqs((f ?? []) as Faq[]);
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    let answer: string | null = null; let source: string | null = null; let reason: string | null = null;
    if (personal) reason = 'Riguarda il singolo bambino';
    else {
      try {
        const r = await api<{ risposta?: string; fonte?: string; non_so?: boolean; motivo?: string }>('/api/ask', { classId: ctx.classId, question: text.trim() });
        if (r.risposta) { answer = r.risposta; source = r.fonte ?? null; } else reason = r.motivo ?? 'Nessuna risposta trovata nelle informazioni della classe';
      } catch {
        const match = bestFaq(text, faqs);
        if (match) { answer = match.answer; source = 'Risposta frequente della maestra'; } else reason = 'Assistente non disponibile in questo momento';
      }
    }
    await supabase.from('questions').insert({
      class_id: ctx.classId, asked_by: ctx.userId, body: text.trim(),
      status: answer ? 'answered_by_ai' : 'escalated', ai_answer: answer, ai_source: source, escalation_reason: answer ? null : reason,
    });
    setText(''); setPersonal(false); setBusy(false);
    load();
  };

  const notEnough = async (q: Question) => {
    await supabase.from('questions').update({ status: 'escalated', escalation_reason: 'Il genitore ha indicato che la risposta non basta' }).eq('id', q.id);
    load();
  };

  return (
    <>
      <p className="sub">L'assistente risponde con le informazioni della classe. Se non basta, la domanda passa alla maestra, che ti risponde qui.</p>
      {list.map((q) => (
        <div key={q.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="bubble me">{q.body}</div>
          {q.ai_answer && (
            <div className="bubble other">
              <div className="who">Assistente</div>
              <div>{q.ai_answer}</div>
              {q.ai_source && <div className="src">Fonte: {q.ai_source}</div>}
            </div>
          )}
          {q.status === 'answered_by_ai' && (
            <div className="row">
              <span className="sub grow">Ti basta questa risposta?</span>
              <button className="btn" onClick={() => notEnough(q)}>Non mi basta</button>
            </div>
          )}
          {q.status === 'escalated' && (
            <div className="bubble other"><div className="who">Assistente</div>Ho passato la domanda alla maestra. Riceverai la risposta qui.</div>
          )}
          {q.status === 'answered' && q.teacher_answer && (
            <div className="bubble other"><div className="who" style={{ color: 'var(--warn)' }}>Maestra</div>{q.teacher_answer}</div>
          )}
        </div>
      ))}
      {faqs.length > 0 && (
        <details className="card">
          <summary style={{ fontWeight: 800, cursor: 'pointer' }}>Risposte della maestra per tutta la classe ({faqs.length})</summary>
          {faqs.slice(0, 20).map((f) => (
            <div key={f.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 }}>
              <b>«{f.question}»</b>
              <div>{f.answer}</div>
            </div>
          ))}
        </details>
      )}
      <form className="card" onSubmit={ask}>
        <label className="field">La tua domanda
          <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Es. a che ora parte il pullman per la gita?" />
        </label>
        <Mic onText={(t) => setText((v) => append(v, t))} label="Detta la domanda" />
        <label className="row sub"><input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} /> Riguarda solo mio figlio (salute, comportamento): mandala direttamente alla maestra</label>
        <button className="btn primary" disabled={busy || !text.trim()}>{busy ? 'Cerco la risposta…' : 'Chiedi'}</button>
      </form>
    </>
  );
}
