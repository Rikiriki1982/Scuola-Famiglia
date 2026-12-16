import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { CalEvent, Ctx, Req, Resp } from '../lib/types';
import { KIND_LABEL } from '../lib/types';
import { dateTime, isOpen, longDay, dayNum } from '../lib/format';
import { AttachmentLink } from '../Attachment';
import { ROUTE_INFO } from '../lib/classify';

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
  const todo = open.filter((r) => ctx.myChildren.some((c) => !responses.some((x) => x.request_id === r.id && x.child_id === c.id && x.user_id === ctx.userId))).length;

  if (loading) return <p className="sub">Caricamento…</p>;
  if (!ctx.myChildren.length) {
    return <div className="card"><p>Il tuo account non è ancora collegato a un bambino della classe. Chiedi alla maestra di collegarlo.</p></div>;
  }

  return (
    <>
      <div className="section-label">Da fare{todo > 0 && <span className="count-badge">{todo} ★</span>}</div>
      {open.length === 0 && <p className="sub">Nessuna richiesta aperta. Tutto fatto!</p>}
      {open.map((r) => <RequestCard key={r.id} r={r} responses={responses} ctx={ctx} onChange={reload} />)}
      <Upcoming ctx={ctx} />
      {past.length > 0 && <div className="section-label">Chiuse</div>}
      {past.map((r) => <RequestCard key={r.id} r={r} responses={responses} ctx={ctx} onChange={reload} />)}
    </>
  );
}

function RequestCard({ r, responses, ctx, onChange }: { r: Req; responses: Resp[]; ctx: Ctx; onChange: () => void }) {
  const mine = responses.filter((x) => x.request_id === r.id);
  const openNow = isOpen(r);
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
    <section className={'card' + (openNow ? ' todo' : '')}>
      <div className={openNow ? 'todo-head' : ''} style={openNow ? undefined : { display: 'contents' }}>
      {openNow && <div className={'todo-art' + (r.kind === 'gita' ? '' : ' other k-' + r.kind)} aria-hidden="true">{r.kind === 'gita' ? '' : ROUTE_INFO[r.kind].emoji}</div>}
      <div style={openNow ? { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 } : { display: 'contents' }}>
      <div className="between">
        <span className={'tag k-' + r.kind}>{ROUTE_INFO[r.kind].emoji} {KIND_LABEL[r.kind]}</span>
        <span className="sub">
          {r.status === 'cancelled' ? 'Annullata' : openNow ? '' : 'Chiusa'}
        </span>
      </div>
      <h2 className={r.status === 'cancelled' ? 'cancelled' : ''}>{r.title}</h2>
      {(r.event_date || r.description) && (
        <div className="sub" style={{ whiteSpace: 'pre-line' }}>
          {r.event_date && <>{longDay(r.event_date)}{r.event_time ? ', ' + r.event_time : ''}{r.description ? ' · ' : ''}</>}
          {r.description}
        </div>
      )}
      {openNow && r.deadline && <span className="deadline" style={{ alignSelf: 'flex-start' }}>Rispondi entro {dateTime(r.deadline)}</span>}
      </div>
      </div>
      <AttachmentLink path={r.attachment_path} name={r.attachment_name} />

      {ctx.myChildren.map((child) => {
        const myResp = mine.find((x) => x.child_id === child.id && x.user_id === ctx.userId);
        const otherGuardian = mine.find((x) => x.child_id === child.id && x.user_id !== ctx.userId);
        return (
          <div key={child.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {ctx.myChildren.length > 1 && <b>{child.first_name}</b>}
            {textOnly ? (
              <TextAnswer disabled={!openNow} initial={myResp?.text_answer ?? ''} onSave={(t) => answer(child.id, null, t)} />
            ) : (
              <div className="row wrap">
                {r.request_options.map((o) => (
                  <button key={o.id} className={'btn grow answer' + (/^non\b|^no\b/i.test(o.label) ? ' no' : ' yes') + (myResp?.option_id === o.id ? ' selected' : myResp ? ' dim' : '')}
                    disabled={!openNow} onClick={() => answer(child.id, o.id)}>{myResp?.option_id === o.id ? '✓ ' : ''}{o.label}</button>
                ))}
              </div>
            )}
            {r.require_both_guardians && (
              <div className="sub">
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
      {openNow && <div className="sub" style={{ textAlign: 'center' }}>Puoi cambiare la risposta fino alla scadenza.</div>}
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
      <div className="section-label">Prossimi giorni</div>
      {events.map((e) => (
        <div key={e.id} className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '10px 14px' }}>
          <div className="date-box"><div className="m">{wd(e.starts_on)}</div><div className="d">{dayNum(e.starts_on)}</div></div>
          <div className="grow"><b>{e.title}</b>{e.event_time && <div className="sub">ore {e.event_time}</div>}</div>
        </div>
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
