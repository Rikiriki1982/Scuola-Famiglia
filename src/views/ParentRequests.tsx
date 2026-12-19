import ClaimChild from './ClaimChild';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { CalEvent, Ctx, Req, Resp } from '../lib/types';
import { KIND_LABEL } from '../lib/types';
import { dateTime, isOpen, longDay, dayNum } from '../lib/format';
import { AttachmentLink } from '../Attachment';
import { Icon } from '../Icon';
import { KIND_ICON } from './TeacherRequests';
import Empty from '../Empty';
import { ParentNotices } from './FamilyNotices';

export function useRequests(classId: string, staff: boolean) {
  const [requests, setRequests] = useState<Req[]>([]);
  const [responses, setResponses] = useState<Resp[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    let q = supabase.from('requests').select('*, request_options(*)').eq('class_id', classId)
      .order('created_at', { ascending: false });
    if (!staff) q = q.neq('status', 'draft');
    const { data: reqs } = await q;
    const list = ((reqs ?? []) as Req[]).map((r) => ({
      ...r, request_options: [...r.request_options].sort((a, b) => a.position - b.position),
    }));
    const ids = list.map((r) => r.id);
    const { data: resp } = ids.length
      ? await supabase.from('responses').select('*').in('request_id', ids)
      : { data: [] };
    setRequests(list);
    setResponses((resp ?? []) as Resp[]);
    setLoading(false);
  }, [classId, staff]);

  useEffect(() => { load(); }, [load]);
  return { requests, responses, loading, reload: load };
}

export default function ParentRequests({ ctx }: { ctx: Ctx }) {
  const { requests, responses, loading, reload } = useRequests(ctx.classId, false);
  const open = requests.filter((r) => isOpen(r));
  const past = requests.filter((r) => !isOpen(r));
  const [focus] = useState(() => { const f = sessionStorage.getItem('focusRequest'); sessionStorage.removeItem('focusRequest'); return f; });
  useEffect(() => {
    if (focus && !loading) document.getElementById('req-' + focus)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [focus, loading]);
  const card = (r: Req) => <div key={r.id} id={'req-' + r.id} className={focus === r.id ? 'focus-wrap' : undefined}><RequestCard r={r} responses={responses} ctx={ctx} onChange={reload} /></div>;
  const todo = open.filter((r) => ctx.myChildren.some((c) => !responses.some((x) => x.request_id === r.id && x.child_id === c.id && x.user_id === ctx.userId))).length;

  if (loading) return <p className="sub">Caricamento…</p>;
  if (!ctx.myChildren.length) {
    return ctx.readOnly
      ? <div className="card"><p>Questo account non è ancora collegato a un bambino della classe.</p></div>
      : <ClaimChild ctx={ctx} />;
  }

  return (
    <>
      <ParentNotices ctx={ctx} />
      <div className="sec-head"><h3>Da fare</h3>{todo > 0 && <span className="count">{todo} ★</span>}</div>
      {open.length === 0 && <Empty figure icon="check" title="Tutto fatto" text="Non ci sono richieste a cui rispondere. Ti avvisiamo quando ne arriva una." />}
      {open.map(card)}
      <Upcoming ctx={ctx} />
      {past.length > 0 && <div className="sec-head"><h3>Chiuse</h3></div>}
      {past.map(card)}
    </>
  );
}

function RequestCard({ r, responses, ctx, onChange }: { r: Req; responses: Resp[]; ctx: Ctx; onChange: () => void }) {
  const mine = responses.filter((x) => x.request_id === r.id);
  const openNow = isOpen(r);
  const canAnswer = openNow && !ctx.readOnly;
  const textOnly = r.request_options.length === 0;

  const answer = async (childId: string, optionId: string | null, text?: string) => {
    const existing = mine.find((x) => x.child_id === childId && x.user_id === ctx.userId);
    const row = { option_id: optionId, text_answer: text ?? null, updated_at: new Date().toISOString() };
    if (existing) await supabase.from('responses').update(row).eq('id', existing.id);
    else await supabase.from('responses').insert({ ...row, request_id: r.id, child_id: childId, user_id: ctx.userId });
    onChange();
  };

  const counts = r.request_options.map((o) => ({
    label: o.label,
    n: new Set(mine.filter((x) => x.option_id === o.id).map((x) => x.child_id)).size,
  }));

  return (
    <section className={'card todo-card' + (openNow ? '' : ' past')}>
      {openNow && (
        <div className={'todo-top k-' + r.kind}>
          <i className="tp1" /><i className="tp2" />
          {r.kind === 'gita' ? <img src="/img/bus-carta.webp" alt="" width={560} height={408} /> : <span className="todo-ic"><Icon name={KIND_ICON[r.kind]} size={40} /></span>}
          {r.deadline && <span className="deadline">Scadenza: {dateTime(r.deadline)}</span>}
        </div>
      )}
      <div className="todo-body">
        <div className="kicker"><Icon name={KIND_ICON[r.kind]} size={17} /> {KIND_LABEL[r.kind]}{r.status === 'cancelled' ? ' · annullata' : !openNow ? ' · chiusa' : ''}</div>
        <h4 className={r.status === 'cancelled' ? 'cancelled' : ''}>{r.title}</h4>
        {r.description && <p className="desc" style={{ whiteSpace: 'pre-line' }}>{r.description}</p>}
        {r.event_date && <div className="meta"><span><Icon name="calendar" size={17} /> {longDay(r.event_date)}{r.event_time ? ' · ' + r.event_time : ''}</span></div>}
        <AttachmentLink path={r.attachment_path} name={r.attachment_name} />

      {ctx.myChildren.map((child) => {
        const myResp = mine.find((x) => x.child_id === child.id && x.user_id === ctx.userId);
        const otherGuardian = mine.find((x) => x.child_id === child.id && x.user_id !== ctx.userId);
        const chosen = r.request_options.find((o) => o.id === myResp?.option_id);
        const negative = chosen ? /^non\b|^no\b/i.test(chosen.label) : false;
        return (
          <div key={child.id}>
            {ctx.myChildren.length > 1 && <b style={{ display: 'block', marginTop: 12 }}>{child.first_name}</b>}
            {textOnly ? (
              <TextAnswer disabled={!canAnswer} initial={myResp?.text_answer ?? ''} onSave={(t) => answer(child.id, null, t)} />
            ) : chosen ? (
              <div className={'answered ' + (negative ? 'no' : 'yes')}>
                <Icon name={negative ? 'x' : 'check'} size={20} stroke={3} /> {chosen.label}
                {canAnswer && <button className="change" onClick={() => answer(child.id, null)}>Cambia</button>}
              </div>
            ) : (
              <div className={'answer-row' + (r.request_options.length === 1 ? ' single' : r.request_options.length > 2 ? ' many' : '')}>
                {r.request_options.map((o) => {
                  const no = /^non\b|^no\b/i.test(o.label);
                  return (
                    <button key={o.id} className={no ? 'btn-no' : 'btn-yes'} disabled={!canAnswer} onClick={() => answer(child.id, o.id)}>
                      <Icon name={no ? 'x' : 'check'} size={19} stroke={2.6} /> {o.label}
                    </button>
                  );
                })}
              </div>
            )}
            {r.require_both_guardians && (
              <div className="todo-note" style={{ marginTop: 8 }}>
                Servono entrambi i genitori: {myResp ? 'tu hai risposto' : 'manca la tua risposta'},
                {' '}{otherGuardian ? 'l\'altro genitore ha risposto' : 'manca l\'altro genitore'}.
              </div>
            )}
          </div>
        );
      })}

      {r.kind === 'info'
        ? <div className="sub">Le risposte a questa richiesta sono visibili solo alla maestra.</div>
        : !textOnly && (
          <>
            <div className="sub">In classe: {counts.map((c) => `${c.n} ${c.label.toLowerCase()}`).join(' · ')}</div>
            <details>
              <summary className="sub" style={{ cursor: 'pointer' }}>Vedi le risposte della classe</summary>
              <div className="row wrap" style={{ marginTop: 8 }}>
                {r.request_options.flatMap((o) =>
                  [...new Set(mine.filter((x) => x.option_id === o.id).map((x) => x.child_id))].map((cid) => (
                    <span key={o.id + cid} className={'chip' + (o.position === 0 ? ' ok' : '')}>
                      {ctx.names.get('child:' + cid) ?? 'Bambino'}: {o.label}
                    </span>
                  )),
                )}
              </div>
            </details>
          </>
        )}
      {openNow && <p className="todo-note">Potrai modificare la scelta entro la scadenza.</p>}
      </div>
    </section>
  );
}

function Upcoming({ ctx }: { ctx: Ctx }) {
  const [events, setEvents] = useState<CalEvent[]>([]);
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    supabase.from('events').select('*').eq('school_id', ctx.schoolId)
      .or(`class_id.eq.${ctx.classId},class_id.is.null`).gte('starts_on', today).eq('cancelled', false).order('starts_on').limit(3)
      .then(({ data }) => setEvents((data ?? []) as CalEvent[]));
  }, [ctx.classId, ctx.schoolId]);
  if (!events.length) return null;
  const wd = (iso: string) => new Intl.DateTimeFormat('it-IT', { weekday: 'short' }).format(new Date(iso + 'T12:00:00')).replace('.', '');
  return (
    <>
      <div className="sec-head"><h3>Prossimi giorni</h3></div>
      {events.map((e, i) => (
        <button key={e.id} className="card req-card" aria-label={`Apri ${e.title} nel calendario`}
          onClick={() => { sessionStorage.setItem('focusEvent', e.id); window.dispatchEvent(new CustomEvent('goto', { detail: 'calendar' })); }}>
          <div className="day-row">
            <div className={'date-box c' + (i % 3)}><small>{wd(e.starts_on).replace(/^./, (c) => c.toUpperCase())}</small><b>{dayNum(e.starts_on)}</b></div>
            <div className="req-main"><h4>{e.title}</h4>{e.event_time && <p>ore {e.event_time}</p>}</div>
            <span className="chev"><Icon name="chev" size={20} /></span>
          </div>
        </button>
      ))}
    </>
  );
}

function TextAnswer({ initial, disabled, onSave }: { initial: string; disabled: boolean; onSave: (t: string) => void }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(false);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <textarea className="input" rows={3} aria-label="Risposta" value={text} disabled={disabled}
        onChange={(e) => { setText(e.target.value); setSaved(false); }} />
      <div className="row">
        <button className="btn primary" disabled={disabled || !text.trim()} onClick={() => { onSave(text.trim()); setSaved(true); }}>Invia</button>
        {saved && <span className="sub">Inviato</span>}
      </div>
    </div>
  );
}
