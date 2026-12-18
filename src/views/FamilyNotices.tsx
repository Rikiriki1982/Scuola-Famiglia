import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/types';
import { longDay } from '../lib/format';
import { Icon, type IconName } from '../Icon';

type Kind = 'assente' | 'uscita' | 'ritiro' | 'colloquio' | 'altro';
interface Notice { id: string; child_id: string; author_id: string; kind: Kind; day: string; at_time: string | null; pickup_by: string | null; note: string; seen_at: string | null; created_at: string }

export const NOTICE: Record<Kind, { label: string; icon: IconName; cls: string }> = {
  assente: { label: 'Sarà assente', icon: 'x', cls: 'n-red' },
  uscita: { label: 'Esce prima', icon: 'clock', cls: 'n-amber' },
  ritiro: { label: 'Lo prende un\'altra persona', icon: 'user', cls: 'n-blue' },
  colloquio: { label: 'Chiedo un colloquio', icon: 'chat', cls: 'n-green' },
  altro: { label: 'Altro', icon: 'pen', cls: 'n-grey' },
};
const today = () => new Date().toLocaleDateString('sv-SE');

// Genitore: avvisa la maestra
export function ParentNotices({ ctx }: { ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<Notice[]>([]);
  const [kind, setKind] = useState<Kind>('assente');
  const [child, setChild] = useState(ctx.myChildren[0]?.id ?? '');
  const [day, setDay] = useState(today());
  const [time, setTime] = useState('');
  const [pickup, setPickup] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabase.from('child_notices').select('*').eq('class_id', ctx.classId).gte('day', today()).order('day').limit(10);
    // Solo i propri figli (serve quando il supervisore guarda come un genitore)
    const ids = new Set(ctx.myChildren.map((c) => c.id));
    setMine(((data ?? []) as Notice[]).filter((n) => ids.has(n.child_id)));
  };
  useEffect(() => { load(); }, [ctx.classId, ctx.myChildren]);
  useEffect(() => { if (!child && ctx.myChildren[0]) setChild(ctx.myChildren[0].id); }, [ctx.myChildren]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg('');
    const { error } = await supabase.from('child_notices').insert({
      class_id: ctx.classId, child_id: child, author_id: ctx.userId, kind, day,
      at_time: kind === 'uscita' || kind === 'ritiro' ? time || null : null,
      pickup_by: kind === 'ritiro' ? pickup.trim() || null : null, note: note.trim(),
    });
    setBusy(false);
    if (error) { setMsg('Non inviato, riprova.'); return; }
    setOpen(false); setNote(''); setTime(''); setPickup(''); setMsg('✓ Inviato alla maestra.'); load();
  };
  const remove = async (n: Notice) => { await supabase.from('child_notices').delete().eq('id', n.id); load(); };

  if (!ctx.myChildren.length) return null;
  const kidName = (id: string) => ctx.myChildren.find((c) => c.id === id)?.first_name ?? '';

  return (
    <>
      {!open && (
        <button className="notice-cta" onClick={() => { setOpen(true); setMsg(''); }} disabled={ctx.readOnly}>
          <span className="nc-ic" aria-hidden="true"><Icon name="send" size={24} /></span>
          <span className="grow"><b>Avvisa la maestra</b><span>Assenza, uscita prima, chi viene a prenderlo, colloquio</span></span>
          <Icon name="chev" size={22} />
        </button>
      )}
      {msg && <div className="notice">{msg}</div>}
      {open && (
        <form className="card compose" onSubmit={send}>
          <div className="between"><h2>Avvisa la maestra</h2><button type="button" className="btn link" onClick={() => setOpen(false)}>Chiudi</button></div>
          <p className="sub">Lo legge solo la maestra.</p>
          <div className="kind-grid">
            {(Object.keys(NOTICE) as Kind[]).map((k) => (
              <button type="button" key={k} className={'kind-btn ' + NOTICE[k].cls + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>
                <Icon name={NOTICE[k].icon} size={20} />{NOTICE[k].label}
              </button>
            ))}
          </div>
          {ctx.myChildren.length > 1 && (
            <label className="field">Bambino
              <select className="input" value={child} onChange={(e) => setChild(e.target.value)}>
                {ctx.myChildren.map((c) => <option key={c.id} value={c.id}>{c.first_name}</option>)}
              </select>
            </label>
          )}
          {kind !== 'colloquio' && <label className="field">Giorno<input className="input" type="date" required min={today()} value={day} onChange={(e) => setDay(e.target.value)} /></label>}
          {(kind === 'uscita' || kind === 'ritiro') && <label className="field">Ora<input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>}
          {kind === 'ritiro' && <label className="field">Chi viene a prenderlo<input className="input" required maxLength={60} placeholder="Es. la nonna Maria" value={pickup} onChange={(e) => setPickup(e.target.value)} /></label>}
          <label className="field">{kind === 'colloquio' ? 'Di cosa vorresti parlare? (facoltativo)' : 'Nota (facoltativa)'}
            <textarea className="input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {kind === 'assente' && <p className="sub">Non serve scrivere il motivo. Se è per salute, basta "per salute".</p>}
          <button className="btn primary big" disabled={busy || !child}>{busy ? 'Invio…' : 'Invia alla maestra'}</button>
        </form>
      )}
      {mine.length > 0 && (
        <div className="mini-list">
          {mine.map((n) => (
            <div key={n.id} className="mini-row">
              <span className={'mini-ic ' + NOTICE[n.kind].cls}><Icon name={NOTICE[n.kind].icon} size={16} /></span>
              <span className="grow"><b>{kidName(n.child_id)}</b> · {NOTICE[n.kind].label}{n.kind !== 'colloquio' ? ' · ' + longDay(n.day) : ''}{n.at_time ? ' ' + n.at_time : ''}</span>
              {n.seen_at ? <span className="seen">✓ Vista</span> : n.author_id === ctx.userId && !ctx.readOnly && <button className="btn link" onClick={() => remove(n)}>Annulla</button>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// Maestra: avvisi dalle famiglie da oggi in avanti
export function TeacherNotices({ ctx }: { ctx: Ctx }) {
  const [list, setList] = useState<Notice[]>([]);
  const load = async () => {
    const { data } = await supabase.from('child_notices').select('*').eq('class_id', ctx.classId)
      .or(`day.gte.${today()},and(kind.eq.colloquio,seen_at.is.null)`).order('day').limit(30);
    setList((data ?? []) as Notice[]);
  };
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [ctx.classId]);
  const seen = async (n: Notice) => { await supabase.from('child_notices').update({ seen_at: new Date().toISOString() }).eq('id', n.id); load(); };
  const unseen = list.filter((n) => !n.seen_at).length;
  return (
    <section className="fam-notices">
      <div className="sec-head"><h3>Avvisi dalle famiglie</h3>{unseen > 0 && <span className="count-pill">{unseen} da leggere</span>}</div>
      {list.length === 0 && <p className="sub">Nessun avviso per oggi e i prossimi giorni.</p>}
      {list.map((n) => (
        <div key={n.id} className={'fam-row' + (n.seen_at ? ' seen' : '')}>
          <span className={'mini-ic ' + NOTICE[n.kind].cls}><Icon name={NOTICE[n.kind].icon} size={18} /></span>
          <div className="grow">
            <div><b>{ctx.names.get('child:' + n.child_id) ?? 'Bambino'}</b> · {NOTICE[n.kind].label}</div>
            <div className="sub">
              {n.kind === 'colloquio' ? 'Richiesta del ' + longDay(n.created_at.slice(0, 10)) : (n.day === today() ? 'Oggi' : longDay(n.day))}
              {n.at_time ? ' alle ' + n.at_time : ''}{n.pickup_by ? ' · lo prende: ' + n.pickup_by : ''}
            </div>
            {n.note && <div className="fam-note">“{n.note}”</div>}
            <div className="sub">da {ctx.names.get(n.author_id) ?? 'un genitore'}</div>
          </div>
          {!n.seen_at && <button className="btn" onClick={() => seen(n)}>Visto</button>}
        </div>
      ))}
    </section>
  );
}
