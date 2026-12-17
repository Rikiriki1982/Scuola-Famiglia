import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/types';
import { Icon } from '../Icon';

interface Slot { id: string; teacher_id: string; starts_at: string; minutes: number; place: string; booked_by: string | null; child_id: string | null }

const dayKey = (iso: string) => new Date(iso).toLocaleDateString('sv-SE');
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const hour = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const group = (slots: Slot[]) => {
  const m = new Map<string, Slot[]>();
  slots.forEach((s) => m.set(dayKey(s.starts_at), [...(m.get(dayKey(s.starts_at)) ?? []), s]));
  return [...m.entries()];
};

export default function Meetings({ ctx }: { ctx: Ctx }) {
  return ctx.roles.has('teacher') ? <TeacherMeetings ctx={ctx} /> : ctx.myChildren.length ? <ParentMeetings ctx={ctx} /> : null;
}

function TeacherMeetings({ ctx }: { ctx: Ctx }) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [from, setFrom] = useState('16:30');
  const [to, setTo] = useState('18:00');
  const [len, setLen] = useState(15);
  const [place, setPlace] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const { data } = await supabase.from('meeting_slots').select('*').eq('class_id', ctx.classId).gte('starts_at', new Date().toISOString()).order('starts_at');
    setSlots((data ?? []) as Slot[]);
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg('');
    const start = new Date(`${day}T${from}`); const end = new Date(`${day}T${to}`);
    const rows = [];
    for (let t = start.getTime(); t + len * 60000 <= end.getTime(); t += len * 60000) {
      rows.push({ class_id: ctx.classId, teacher_id: ctx.userId, starts_at: new Date(t).toISOString(), minutes: len, place: place.trim() });
    }
    if (!rows.length) { setMsg('Controlla gli orari: non ci sta nessun colloquio.'); return; }
    const { error } = await supabase.from('meeting_slots').insert(rows);
    if (error) { setMsg('Non salvato, riprova.'); return; }
    setOpen(false); setMsg(`✓ ${rows.length} colloqui aperti: le famiglie possono prenotare.`); load();
  };
  const remove = async (s: Slot) => {
    if (s.booked_by && !confirm('Questo colloquio è prenotato. Cancellarlo? Avvisa tu la famiglia.')) return;
    await supabase.from('meeting_slots').delete().eq('id', s.id); load();
  };
  const booked = slots.filter((s) => s.booked_by).length;

  return (
    <section className="card meetings">
      <div className="between"><h2><Icon name="users" size={22} /> Colloqui</h2>{!open && <button className="btn" onClick={() => setOpen(true)}>Apri orari</button>}</div>
      <p className="sub">{slots.length ? `${booked} prenotati su ${slots.length} orari aperti.` : 'Apri degli orari: le famiglie prenotano con un tocco.'}</p>
      {msg && <div className="notice">{msg}</div>}
      {open && (
        <form className="compose" onSubmit={create}>
          <label className="field">Giorno<input className="input" type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <div className="grid2">
            <label className="field">Dalle<input className="input" type="time" required value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field">Alle<input className="input" type="time" required value={to} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
          <div className="row wrap">
            {[10, 15, 20, 30].map((m) => <button type="button" key={m} className={'chip-btn' + (len === m ? ' on' : '')} onClick={() => setLen(m)}>{m} minuti</button>)}
          </div>
          <label className="field">Dove (facoltativo)<input className="input" maxLength={60} placeholder="Es. in classe, oppure online" value={place} onChange={(e) => setPlace(e.target.value)} /></label>
          <div className="row"><button className="btn primary grow">Apri gli orari</button><button type="button" className="btn" onClick={() => setOpen(false)}>Annulla</button></div>
        </form>
      )}
      {group(slots).map(([d, list]) => (
        <div key={d} className="slot-day">
          <div className="slot-date">{dayLabel(list[0].starts_at)}</div>
          {list.map((s) => (
            <div key={s.id} className={'slot-row' + (s.booked_by ? ' booked' : '')}>
              <b>{hour(s.starts_at)}</b>
              <span className="grow">{s.booked_by ? `${ctx.names.get('child:' + s.child_id) ?? ''} · ${ctx.names.get(s.booked_by) ?? 'genitore'}` : 'Libero'}</span>
              <button className="btn link" aria-label="Cancella orario" onClick={() => remove(s)}>Togli</button>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}

function ParentMeetings({ ctx }: { ctx: Ctx }) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [child, setChild] = useState(ctx.myChildren[0]?.id ?? '');
  const [msg, setMsg] = useState('');
  const [show, setShow] = useState(false);
  const load = async () => {
    const { data } = await supabase.from('meeting_slots').select('*').eq('class_id', ctx.classId).gte('starts_at', new Date().toISOString()).order('starts_at');
    setSlots((data ?? []) as Slot[]);
  };
  useEffect(() => { load(); }, [ctx.classId]);
  const mine = slots.filter((s) => s.booked_by === ctx.userId);
  const free = slots.filter((s) => !s.booked_by);
  if (!mine.length && !free.length) return null;

  const book = async (s: Slot) => {
    setMsg('');
    const { error } = await supabase.rpc('book_slot', { p_slot: s.id, p_child: child });
    setMsg(error ? (error.message.includes('già un colloquio') ? 'Hai già un colloquio prenotato: annulla quello se vuoi cambiare orario.' : 'Questo orario non è più libero.') : '✓ Prenotato. Lo trovi qui, in cima al Calendario.');
    setShow(false); load();
  };
  const cancel = async (s: Slot) => { if (!confirm('Annullare il colloquio?')) return; await supabase.rpc('cancel_booking', { p_slot: s.id }); load(); };

  return (
    <section className="card meetings">
      <h2><Icon name="users" size={22} /> Colloqui con la maestra</h2>
      {msg && <div className="notice">{msg}</div>}
      {mine.map((s) => (
        <div key={s.id} className="my-meeting">
          <div className="grow"><b>{dayLabel(s.starts_at)}, ore {hour(s.starts_at)}</b><div className="sub">{s.minutes} minuti{s.place ? ' · ' + s.place : ''} · con {ctx.names.get(s.teacher_id) ?? 'la maestra'}</div></div>
          <button className="btn link" disabled={ctx.readOnly} onClick={() => cancel(s)}>Annulla</button>
        </div>
      ))}
      {!mine.length && !show && <button className="btn primary" disabled={ctx.readOnly} onClick={() => setShow(true)}>Prenota un colloquio ({free.length} orari liberi)</button>}
      {show && (
        <>
          {ctx.myChildren.length > 1 && (
            <label className="field">Per
              <select className="input" value={child} onChange={(e) => setChild(e.target.value)}>{ctx.myChildren.map((c) => <option key={c.id} value={c.id}>{c.first_name}</option>)}</select>
            </label>
          )}
          {group(free).map(([d, list]) => (
            <div key={d} className="slot-day">
              <div className="slot-date">{dayLabel(list[0].starts_at)}</div>
              <div className="slot-chips">{list.map((s) => <button key={s.id} className="chip-btn" onClick={() => book(s)}>{hour(s.starts_at)}</button>)}</div>
            </div>
          ))}
          <button className="btn link" onClick={() => setShow(false)}>Chiudi</button>
        </>
      )}
    </section>
  );
}
