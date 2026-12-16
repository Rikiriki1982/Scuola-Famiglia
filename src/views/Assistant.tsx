import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx, Question } from '../lib/types';

// Versione base dell'assistente: cerca tra le risposte frequenti salvate dalle maestre.
// Nel passo 4 questa ricerca verrà sostituita dal modello AI (Cloudflare Workers AI).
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
      supabase.from('faqs').select('id, question, answer').eq('school_id', ctx.schoolId),
    ]);
    setList((q ?? []) as Question[]);
    setFaqs((f ?? []) as Faq[]);
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    const match = personal ? null : bestFaq(text, faqs);
    await supabase.from('questions').insert({
      class_id: ctx.classId, asked_by: ctx.userId, body: text.trim(),
      status: match ? 'answered_by_ai' : 'escalated',
      ai_answer: match?.answer ?? null,
      ai_source: match ? 'Risposta frequente della maestra' : null,
      escalation_reason: personal ? 'Riguarda il singolo bambino' : match ? null : 'Nessuna risposta trovata nelle informazioni della classe',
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
      <p className="sub">L'assistente risponde con le informazioni della classe. Se non basta, la domanda passa alla maestra, che ti risponde qui in privato.</p>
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
      <form className="card" onSubmit={ask}>
        <label className="field">La tua domanda
          <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Es. a che ora parte il pullman per la gita?" />
        </label>
        <label className="row sub"><input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} /> Riguarda solo mio figlio (salute, comportamento): mandala direttamente alla maestra</label>
        <button className="btn primary" disabled={busy || !text.trim()}>Chiedi</button>
      </form>
    </>
  );
}
