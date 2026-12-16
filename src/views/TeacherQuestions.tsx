import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx, Question } from '../lib/types';
import { dateTime } from '../lib/format';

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
      <p className="sub">Solo le domande a cui l'assistente non ha saputo rispondere, o che riguardano un singolo bambino.</p>
      <div className="row">
        <button className={'btn grow' + (!showDone ? ' selected' : '')} onClick={() => setShowDone(false)}>Da rispondere</button>
        <button className={'btn grow' + (showDone ? ' selected' : '')} onClick={() => setShowDone(true)}>Già risposte</button>
      </div>
      {list.length === 0 && <p className="sub">{showDone ? 'Nessuna domanda risposta.' : 'Nessuna domanda in attesa.'}</p>}
      {list.map((q) => <QuestionCard key={q.id} q={q} ctx={ctx} onDone={load} />)}
    </>
  );
}

function QuestionCard({ q, ctx, onDone }: { q: Question; ctx: Ctx; onDone: () => void }) {
  const [answer, setAnswer] = useState(q.teacher_answer ?? '');
  const [faq, setFaq] = useState(false);
  const [toRep, setToRep] = useState(false);

  const reply = async () => {
    if (!answer.trim()) return;
    await supabase.from('questions').update({
      status: 'answered', teacher_answer: answer.trim(), answered_by: ctx.userId, answered_at: new Date().toISOString(),
    }).eq('id', q.id);
    if (faq) await supabase.from('faqs').insert({ school_id: ctx.schoolId, class_id: ctx.classId, question: q.body, answer: answer.trim(), created_by: ctx.userId });
    if (toRep) await supabase.from('staff_messages').insert({
      class_id: ctx.classId, author_id: ctx.userId,
      body: `Alcuni genitori chiedono: «${q.body}»\nRisposta: ${answer.trim()}\nPuoi farne un avviso per la classe?`,
    });
    onDone();
  };

  return (
    <section className="card">
      <div className="sub">{ctx.names.get(q.asked_by) ?? 'Genitore'} · {dateTime(q.created_at)}{q.escalation_reason ? ' · ' + q.escalation_reason : ''}</div>
      <div style={{ fontWeight: 600 }}>{q.body}</div>
      {q.ai_answer && <div className="sub" style={{ background: 'var(--ground)', borderRadius: 10, padding: '8px 10px' }}>Risposta dell'assistente: {q.ai_answer}</div>}
      {q.status === 'answered' ? (
        <div>{q.teacher_answer}</div>
      ) : (
        <>
          <textarea className="input" rows={3} aria-label="Risposta" value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <label className="row sub"><input type="checkbox" checked={faq} onChange={(e) => setFaq(e.target.checked)} /> Salva come risposta frequente: l'assistente la userà per le prossime domande</label>
          <label className="row sub"><input type="checkbox" checked={toRep} onChange={(e) => setToRep(e.target.checked)} /> Vale per tutti: manda anche al rappresentante per un avviso</label>
          <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={!answer.trim()} onClick={reply}>Rispondi in privato</button>
        </>
      )}
    </section>
  );
}
