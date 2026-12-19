import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Child, Ctx, Req, RequestKind, Resp } from '../lib/types';
import { DEFAULT_OPTIONS, KIND_LABEL } from '../lib/types';
import { dateTime, isOpen, longDay } from '../lib/format';
import { useRequests } from './ParentRequests';
import Compose from './Compose';
import { ROUTE_INFO } from '../lib/classify';
import { AttachmentLink } from '../Attachment';
import { Icon, type IconName } from '../Icon';
import Empty from '../Empty';
import { TeacherNotices } from './FamilyNotices';

export default function TeacherRequests({ ctx }: { ctx: Ctx }) {
  const { requests, responses, reload } = useRequests(ctx.classId, true);
  const [children, setChildren] = useState<Child[]>([]);
  const [mode, setMode] = useState<'list' | 'new' | 'compose' | string>(() => { const f = sessionStorage.getItem('focusRequest'); sessionStorage.removeItem('focusRequest'); return f || 'list'; });
  const [sent, setSent] = useState('');

  useEffect(() => {
    supabase.from('children').select('*').eq('class_id', ctx.classId).order('first_name')
      .then(({ data }) => setChildren((data ?? []) as Child[]));
  }, [ctx.classId]);

  if (mode === 'compose') return <Compose ctx={ctx} onManual={() => setMode('new')} onDone={(to) => { setMode('list'); setSent(to ? 'Inviato a ' + to + '.' : ''); reload(); }} />;
  if (mode.startsWith('new')) return <NewRequest ctx={ctx} initialKind={(mode.split(':')[1] || 'presenza') as RequestKind} onDone={() => { setMode('list'); reload(); }} />;
  const detail = requests.find((r) => r.id === mode);
  if (detail) return <Detail r={detail} responses={responses} kids={children} ctx={ctx} onBack={() => setMode('list')} onChange={reload} />;

  return (
    <>
      <button className="big-cta" onClick={() => { setSent(''); setMode('compose'); }}>
        <span className="mega" aria-hidden="true"><Icon name="pen" size={26} /></span>
        <span className="bt">Cosa vuoi comunicare?<small>Scrivi, incolla o allega un PDF</small></span>
        <span className="go" aria-hidden="true"><Icon name="chev" size={22} stroke={2.6} /></span>
      </button>
      <div className="shortcuts">
        {QUICK.map((q) => (
          <button key={q.label} className="shortcut" onClick={() => { setSent(''); setMode('new:' + q.kind); }}>
            <span className={'sic k-' + q.kind} aria-hidden="true"><Icon name={q.icon} size={26} /></span>{q.label}
          </button>
        ))}
      </div>
      {sent && <div className="notice">✓ {sent}</div>}
      {ctx.roles.has('teacher') && <TeacherNotices ctx={ctx} />}
      <div className="sec-head"><h3>Richieste inviate</h3></div>
      {requests.length === 0 && <Empty icon="pen" title="Ancora nessuna comunicazione" text="Premi il pulsante giallo qui sopra per mandare la prima." />}
      {requests.map((r) => {
        const answered = new Set(responses.filter((x) => x.request_id === r.id).map((x) => x.child_id)).size;
        const pct = children.length ? Math.round((answered / children.length) * 100) : 0;
        const live = r.status !== 'draft' && r.status !== 'cancelled';
        return (
          <button key={r.id} className="card req-card" onClick={() => setMode(r.id)}>
            <div className="req-row">
              <span className={'req-ic k-' + r.kind} aria-hidden="true"><Icon name={KIND_ICON[r.kind]} size={26} /></span>
              <span className="req-main">
                <h4 className={r.status === 'cancelled' ? 'cancelled' : ''}>{r.title}</h4>
                <p>{r.event_date ? longDay(r.event_date) + ' · ' : ''}{statusText(r)}</p>
                {live
                  ? <span className={'pill ' + (answered >= children.length && children.length ? 'green' : 'amber')}>{answered >= children.length && children.length > 0 && <Icon name="check" size={13} stroke={3} />} {answered} su {children.length} risposte</span>
                  : <span className="pill blue">{r.status === 'draft' ? 'Bozza' : 'Annullata'}</span>}
              </span>
              <span className="chev"><Icon name="chev" size={20} /></span>
            </div>
            {live && <div className="progress"><i style={{ width: pct + '%' }} /></div>}
          </button>
        );
      })}
      <p className="sub">Alla scadenza le richieste si chiudono da sole.</p>
    </>
  );
}

const QUICK: { kind: RequestKind; label: string; icon: IconName }[] = [
  { kind: 'avviso', label: 'Avviso', icon: 'mega' }, { kind: 'avviso', label: 'Evento', icon: 'calendar' },
  { kind: 'gita', label: 'Gita', icon: 'bus' }, { kind: 'presenza', label: 'Presenze', icon: 'hand' },
];
export const KIND_ICON: Record<RequestKind, IconName> = {
  avviso: 'mega', gita: 'bus', presenza: 'hand', sondaggio: 'chart', info: 'lock', personalizzato: 'list',
};

function statusText(r: Req) {
  if (r.status === 'draft') return 'Bozza';
  if (r.status === 'cancelled') return 'Annullata';
  if (!isOpen(r)) return 'Chiusa';
  return r.deadline ? 'entro ' + dateTime(r.deadline) : 'Aperta';
}

function NewRequest({ ctx, onDone, initialKind = 'presenza' }: { ctx: Ctx; onDone: () => void; initialKind?: RequestKind }) {
  const [kind, setKind] = useState<RequestKind>(initialKind);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [deadline, setDeadline] = useState('');
  const [both, setBoth] = useState(false);
  const [options, setOptions] = useState<string[]>(DEFAULT_OPTIONS[initialKind]);
  const [error, setError] = useState('');

  const changeKind = (k: RequestKind) => { setKind(k); setOptions(DEFAULT_OPTIONS[k]); };

  const save = async (status: 'draft' | 'published') => {
    if (!title.trim()) { setError('Manca il titolo.'); return; }
    if (kind !== 'info' && options.filter((o) => o.trim()).length === 0) { setError('Aggiungi almeno una risposta possibile.'); return; }
    const { data, error } = await supabase.from('requests').insert({
      class_id: ctx.classId, created_by: ctx.userId, kind, title: title.trim(), description: description.trim(),
      event_date: eventDate || null, event_time: eventTime || null,
      deadline: deadline ? new Date(deadline).toISOString() : null,
      require_both_guardians: both, status: 'draft',
    }).select().single();
    if (error || !data) { setError('Non è stato possibile salvare la richiesta.'); return; }
    const opts = options.map((o) => o.trim()).filter(Boolean).map((label, position) => ({ request_id: data.id, label, position }));
    if (opts.length) await supabase.from('request_options').insert(opts);
    if (status === 'published') await supabase.from('requests').update({ status: 'published' }).eq('id', data.id);
    onDone();
  };

  return (
    <div className="card">
      <div className="between"><h2>Nuova richiesta</h2><button className="btn link" onClick={onDone}>Annulla</button></div>
      <label className="field">Tipo
        <select className="input" value={kind} onChange={(e) => changeKind(e.target.value as RequestKind)}>
          {(Object.keys(KIND_LABEL) as RequestKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <label className="field">Titolo<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Es. Gita al museo" /></label>
      <label className="field">Dettagli<textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Orari, quota, cosa portare…" /></label>
      <div className="grid2">
        <label className="field">Data evento<input className="input" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} /></label>
        <label className="field">Ora<input className="input" value={eventTime} onChange={(e) => setEventTime(e.target.value)} placeholder="Es. 8:30" /></label>
      </div>
      <label className="field">Scadenza delle risposte<input className="input" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
      {kind === 'info' ? (
        <p className="sub">Le famiglie rispondono con un testo. Solo tu vedi le risposte (adatto ad allergie o informazioni private).</p>
      ) : (
        <div className="field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Risposte possibili</span>
          {options.map((o, i) => (
            <div key={i} className="row">
              <input className="input grow" aria-label={'Risposta ' + (i + 1)} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
              <button className="btn" aria-label="Togli risposta" onClick={() => setOptions(options.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
          <button className="btn link" style={{ alignSelf: 'flex-start' }} onClick={() => setOptions([...options, ''])}>+ Aggiungi una risposta</button>
        </div>
      )}
      <label className="row"><input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} /> Richiedi la risposta di entrambi i genitori</label>
      {eventDate && <p className="sub">Con la data, l'evento entra da solo nel calendario della classe.</p>}
      {error && <div className="error">{error}</div>}
      <div className="row">
        <button className="btn grow" onClick={() => save('draft')}>Salva bozza</button>
        <button className="btn primary grow" onClick={() => save('published')}>Pubblica</button>
      </div>
    </div>
  );
}

function Detail({ r, responses, kids, ctx, onBack, onChange }: { r: Req; responses: Resp[]; kids: Child[]; ctx: Ctx; onBack: () => void; onChange: () => void }) {
  const rs = responses.filter((x) => x.request_id === r.id);
  const optLabel = new Map(r.request_options.map((o) => [o.id, o.label]));
  const missing = kids.filter((k) => !rs.some((x) => x.child_id === k.id));

  const setStatus = async (status: string, extra: Record<string, unknown> = {}) => {
    await supabase.from('requests').update({ status, ...extra }).eq('id', r.id);
    onChange();
  };
  const reopen = async () => {
    const d = new Date(); d.setDate(d.getDate() + 3);
    await setStatus('published', { deadline: d.toISOString(), reopened: true });
  };

  return (
    <>
      <button className="btn link" style={{ alignSelf: 'flex-start' }} onClick={onBack}>← Tutte le richieste</button>
      <section className="card">
        <div className="between"><span className="tag">{KIND_LABEL[r.kind]}</span><span className="sub">{statusText(r)}</span></div>
        <h2 className={r.status === 'cancelled' ? 'cancelled' : ''}>{r.title}</h2>
        {r.event_date && <div className="sub">{longDay(r.event_date)}{r.event_time ? ', ' + r.event_time : ''}</div>}
        {r.description && <div style={{ whiteSpace: 'pre-line' }}>{r.description}</div>}
        <AttachmentLink path={r.attachment_path} name={r.attachment_name} />
        <div className="row wrap">
          {r.request_options.map((o) => (
            <span key={o.id} className="chip">{o.label}: {new Set(rs.filter((x) => x.option_id === o.id).map((x) => x.child_id)).size}</span>
          ))}
          <span className="chip wait">In attesa: {missing.length}</span>
        </div>
        <div className="row wrap">
          {r.status === 'draft' && <button className="btn primary" onClick={() => setStatus('published')}>Pubblica</button>}
          {isOpen(r) && <button className="btn" onClick={() => setStatus('closed')}>Chiudi ora</button>}
          {r.status === 'closed' && !r.reopened && <button className="btn" onClick={reopen}>Riapri per 3 giorni</button>}
          {r.status !== 'cancelled' && r.status !== 'draft' && (
            <button className="btn" onClick={() => { if (confirm('Annullare la richiesta? Le famiglie la vedranno come annullata.')) setStatus('cancelled'); }}>Annulla</button>
          )}
        </div>
      </section>
      {r.status !== 'draft' && (
        <section className="card">
          <h2>Risposte</h2>
          <table className="list">
            <thead><tr><th>Bambino</th><th>Risposta</th><th>Da</th></tr></thead>
            <tbody>
              {kids.map((k) => {
                const mine = rs.filter((x) => x.child_id === k.id);
                if (!mine.length) return <tr key={k.id}><td>{k.first_name} {k.last_initial}</td><td><span className="chip wait">In attesa</span></td><td /></tr>;
                return mine.map((x, i) => (
                  <tr key={x.id}>
                    <td>{i === 0 ? `${k.first_name} ${k.last_initial}` : ''}</td>
                    <td>{x.option_id ? optLabel.get(x.option_id) : x.text_answer}</td>
                    <td className="sub">{ctx.names.get(x.user_id) ?? ''}</td>
                  </tr>
                ));
              })}
            </tbody>
          </table>
          {r.require_both_guardians && <p className="sub">Questa richiesta chiede la risposta di entrambi i genitori.</p>}
        </section>
      )}
    </>
  );
}
