import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../Icon';
import type { CalEvent, Ctx } from '../lib/types';
import { day, dayNum, monthShort } from '../lib/format';
import { readCopy, saveCopy } from '../lib/offline';
import Empty from '../Empty';
import Meetings from './Meetings';

export default function Calendar({ ctx }: { ctx: Ctx }) {
  const [events, setEvents] = useState<CalEvent[]>([]);
  const openReq = (id: string) => {
    sessionStorage.setItem('focusRequest', id);
    window.dispatchEvent(new CustomEvent('goto', { detail: staff ? 'manage' : 'requests' }));
  };
  const [focus] = useState(() => { const f = sessionStorage.getItem('focusEvent'); sessionStorage.removeItem('focusEvent'); return f; });
  useEffect(() => {
    if (focus && events.some((e) => e.id === focus)) document.getElementById('ev-' + focus)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focus, events]);
  const [status, setStatus] = useState<Map<string, string>>(new Map());
  const [showPast, setShowPast] = useState(false);
  const [offline, setOffline] = useState(0);
  const staff = ctx.roles.has('teacher') || ctx.roles.has('admin');

  const load = async () => {
    const today = new Date().toISOString().slice(0, 10);
    let q = supabase.from('events').select('*').eq('school_id', ctx.schoolId)
      .or(`class_id.eq.${ctx.classId},class_id.is.null`).order('starts_on');
    if (!showPast) q = q.gte('starts_on', today);
    const { data, error } = await q;
    if (error || !data) {
      const copy = readCopy<CalEvent[]>('cal:' + ctx.classId);
      if (copy) { setEvents(copy.data); setOffline(copy.at); }
      return;
    }
    const list = data as CalEvent[];
    setEvents(list); setOffline(0);
    if (!showPast) saveCopy('cal:' + ctx.classId, list);

    // Stato personale o adesioni per gli eventi nati da una richiesta
    const reqIds = list.map((e) => e.request_id).filter(Boolean) as string[];
    if (!reqIds.length) return;
    const [{ data: resp }, { data: opts }] = await Promise.all([
      supabase.from('responses').select('request_id, child_id, user_id, option_id').in('request_id', reqIds),
      supabase.from('request_options').select('id, label, position, request_id').in('request_id', reqIds),
    ]);
    const label = new Map((opts ?? []).map((o) => [o.id, o]));
    const m = new Map<string, string>();
    for (const id of reqIds) {
      const rs = (resp ?? []).filter((r) => r.request_id === id);
      if (staff) {
        const first = (opts ?? []).find((o) => o.request_id === id && o.position === 0);
        const n = new Set(rs.filter((r) => r.option_id === first?.id).map((r) => r.child_id)).size;
        if (first) m.set(id, `${n} ${first.label.toLowerCase()}`);
      } else {
        const mine = rs.find((r) => r.user_id === ctx.userId);
        m.set(id, mine?.option_id ? (label.get(mine.option_id)?.label ?? 'Risposto') : mine ? 'Risposto' : 'Risposta mancante');
      }
    }
    setStatus(m);
  };

  useEffect(() => { load(); }, [ctx.classId, showPast]);

  return (
    <>
      <Meetings ctx={ctx} />
      <p className="sub">Gli eventi arrivano da soli dalle richieste della maestra e dal calendario della scuola.</p>
      {offline > 0 && <div className="notice">Sei senza rete: stai vedendo il calendario com'era il {new Date(offline).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.</div>}
      {events.length === 0 && <Empty icon="calendar" title="Nessun evento in programma" text="Gite, riunioni e feste compariranno qui da sole." />}
      {events.map((e) => {
        const st = e.request_id ? status.get(e.request_id) : undefined;
        return (
          <div key={e.id} id={'ev-' + e.id} className={'card' + (focus === e.id ? ' focus-card' : '') + (e.request_id ? ' clickable' : '')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}
            {...(e.request_id ? { role: 'button', tabIndex: 0, 'aria-label': `Apri la richiesta ${e.title}`, onClick: () => openReq(e.request_id!), onKeyDown: (k: React.KeyboardEvent) => { if (k.key === 'Enter') openReq(e.request_id!); } } : {})}>
            <div className="date-box"><div className="m">{monthShort(e.starts_on)}</div><div className="d">{dayNum(e.starts_on)}</div></div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className={e.cancelled ? 'cancelled' : ''} style={{ fontWeight: 600 }}>{e.title}</div>
              <div className="sub">
                {e.ends_on ? `Fino a ${day(e.ends_on)}` : e.event_time ?? ''}
                {!e.class_id ? ((e.ends_on || e.event_time) ? ' · ' : '') + 'tutta la scuola' : ''}
              </div>
              {e.cancelled ? <span className="tag grey">Annullato</span>
                : st && <span className={'tag' + (st === 'Risposta mancante' ? ' warn' : '')}>{st}</span>}
            </div>
            {e.request_id && <span className="chev" aria-hidden="true"><Icon name="chev" size={20} /></span>}
          </div>
        );
      })}
      <button className="btn link" onClick={() => setShowPast(!showPast)}>{showPast ? 'Nascondi eventi passati' : 'Mostra anche gli eventi passati'}</button>
      {staff && <SchoolEventForm ctx={ctx} onSaved={load} />}
    </>
  );
}

function SchoolEventForm({ ctx, onSaved }: { ctx: Ctx; onSaved: () => void }) {
  const [title, setTitle] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [all, setAll] = useState(false);
  const [error, setError] = useState('');
  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const { error } = await supabase.from('events').insert({
      school_id: ctx.schoolId, class_id: all ? null : ctx.classId, title, starts_on: from, ends_on: to || null,
    });
    if (error) { setError('Non salvato: solo la segreteria può aggiungere eventi per tutta la scuola.'); return; }
    setTitle(''); setFrom(''); setTo(''); setError(''); onSaved();
  };
  return (
    <form className="card" onSubmit={save}>
      <h2>Aggiungi un evento</h2>
      <p className="sub">Per chiusure, vacanze o eventi senza richiesta. Gli eventi con risposta si creano da Richieste.</p>
      <label className="field">Titolo<input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="grid2">
        <label className="field">Dal<input className="input" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field">Al (facoltativo)<input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      {ctx.roles.has('admin') && (
        <label className="row"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Vale per tutta la scuola</label>
      )}
      {error && <div className="error">{error}</div>}
      <button className="btn primary">Aggiungi al calendario</button>
    </form>
  );
}
