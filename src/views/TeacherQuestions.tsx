import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx, Question } from '../lib/types';
import { dateTime } from '../lib/format';
import Empty from '../Empty';

export default function TeacherQuestions({ ctx }: { ctx: Ctx }) {
  const [list, setList] = useState<Question[]>([]);
  const [showDone, setShowDone] = useState(false);

  const load = async () => {
    const { data } = await supabase.from('questions').select('*').eq('class_id', ctx.classId)
      .in('status', showDone ? ['answered'] : ['escalated']).order('created_at', { ascending: !showDone });
    setList((data ?? []) as Question[]);
  };
  useEffect(() => { load(); }, [ctx.classId, showDone]);

  return (
    <>
      <p className="sub">Qui arrivano le domande a cui l'assistente non ha saputo rispondere. Per ognuna scegli se la risposta è per un solo genitore o per tutta la classe.</p>
      <div className="row">
        <button className={'btn grow' + (!showDone ? ' selected' : '')} onClick={() => setShowDone(false)}>Da rispondere</button>
        <button className={'btn grow' + (showDone ? ' selected' : '')} onClick={() => setShowDone(true)}>Già risposte</button>
      </div>
      {list.length === 0 && <Empty icon="star" title={showDone ? 'Nessuna domanda risposta' : 'Nessuna domanda in attesa'} text={showDone ? '' : 'Quando l\'assistente non sa rispondere, la domanda arriva qui.'} />}
      {list.map((q) => <QuestionCard key={q.id} q={q} ctx={ctx} onDone={load} />)}
    </>
  );
}

function QuestionCard({ q, ctx, onDone }: { q: Question; ctx: Ctx; onDone: () => void }) {
  const [answer, setAnswer] = useState(q.teacher_answer ?? '');
  const [scope, setScope] = useState<'' | 'singola' | 'collettiva'>('');
  const [teach, setTeach] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pickScope = (v: 'singola' | 'collettiva') => { setScope(v); setTeach(v === 'collettiva'); };

  const reply = async () => {
    if (!answer.trim() || !scope) return;
    setBusy(true); setError('');
    const text = answer.trim();
    const { error: e1 } = await supabase.from('questions').update({
      status: 'answered', teacher_answer: text, answered_by: ctx.userId, answered_at: new Date().toISOString(),
    }).eq('id', q.id);
    if (e1) { setBusy(false); setError('Risposta non salvata, riprova.'); return; }
    // Collettiva: la domanda (senza nome) e la risposta compaiono a tutte le famiglie nell'assistente
    if (scope === 'collettiva') await supabase.from('faqs').insert({ school_id: ctx.schoolId, class_id: ctx.classId, question: q.body, answer: text, created_by: ctx.userId });
    // Istruzioni: l'assistente la userà da solo per le prossime domande
    if (teach) {
      const title = q.body.length > 70 ? q.body.slice(0, 67) + '…' : q.body;
      await supabase.from('knowledge_docs').insert({ school_id: ctx.schoolId, class_id: ctx.classId, title, content: `Domanda: ${q.body}\nRisposta della maestra: ${text}` });
    }
    setBusy(false);
    onDone();
  };

  return (
    <section className="card qcard">
      <div className="sub">{ctx.names.get(q.asked_by) ?? 'Genitore'} · {dateTime(q.created_at)}</div>
      {q.escalation_reason && <span className="pill amber" style={{ alignSelf: 'flex-start' }}>{q.escalation_reason}</span>}
      <div className="qbody">«{q.body}»</div>
      {q.ai_answer && <div className="sub" style={{ background: 'var(--bg)', borderRadius: 12, padding: '8px 12px' }}>L'assistente aveva risposto: {q.ai_answer}</div>}
      {q.status === 'answered' ? (
        <div className="answered yes" style={{ marginTop: 0 }}>{q.teacher_answer}</div>
      ) : (
        <>
          <label className="field">La tua risposta
            <textarea className="input" rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </label>
          <div className="qlabel">A chi va la risposta?</div>
          <div className="scope">
            <button type="button" className={scope === 'singola' ? 'on' : ''} onClick={() => pickScope('singola')}>
              <b>👤 Singola</b><span>Solo a chi ha chiesto</span>
            </button>
            <button type="button" className={scope === 'collettiva' ? 'on' : ''} onClick={() => pickScope('collettiva')}>
              <b>👥 Collettiva</b><span>A tutte le famiglie, senza il nome di chi ha chiesto</span>
            </button>
          </div>
          <label className="switch-row">
            <input type="checkbox" checked={teach} onChange={(e) => setTeach(e.target.checked)} />
            <span className="switch" aria-hidden="true" />
            <span className="st"><b>Aggiungi alle istruzioni</b><small>L'assistente risponderà da solo la prossima volta</small></span>
          </label>
          {scope === 'singola' && teach && <p className="sub" style={{ margin: 0 }}>Attenzione: se la risposta riguarda un solo bambino, non aggiungerla alle istruzioni.</p>}
          {error && <div className="error">{error}</div>}
          <button className="btn-cta btn-block" disabled={busy || !answer.trim() || !scope} onClick={reply}>
            {busy ? 'Invio…' : scope === 'collettiva' ? 'Rispondi a tutte le famiglie' : scope === 'singola' ? 'Rispondi solo a questo genitore' : 'Scegli a chi rispondere'}
          </button>
        </>
      )}
    </section>
  );
}
