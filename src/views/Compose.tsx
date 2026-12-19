import { Icon } from '../Icon';
import { useRef, useState } from 'react';
import Mic, { append } from '../Mic';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/types';
import { classify, ROUTE_INFO, type Proposal, type Route } from '../lib/classify';
import { DEFAULT_OPTIONS } from '../lib/types';
import { pdfText, uploadPdf } from '../lib/attachments';

const ROUTES: Route[] = ['gita', 'presenza', 'sondaggio', 'avviso', 'info', 'rappresentante'];

export default function Compose({ ctx, onDone, onManual }: { ctx: Ctx; onDone: (sentTo: string) => void; onManual: () => void }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [pdfBody, setPdfBody] = useState('');
  const [p, setP] = useState<Proposal | null>(null);
  const [both, setBoth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const pick = async (f: File | undefined) => {
    setError('');
    if (!f) return;
    if (f.type !== 'application/pdf') { setError('Si possono allegare solo file PDF.'); return; }
    if (f.size > 10 * 1024 * 1024) { setError('Il PDF è troppo grande (massimo 10 MB).'); return; }
    setFile(f);
    try { setPdfBody(await pdfText(f)); } catch { setPdfBody(''); }
  };

  const next = () => {
    const source = [text, pdfBody].filter(Boolean).join('\n');
    if (!source.trim() && !file) { setError('Scrivi qualcosa o allega un PDF.'); return; }
    const prop = classify(source || (file?.name ?? ''));
    if (!text.trim()) prop.description = '';
    else prop.description = text.trim();
    if (!text.trim() && file) prop.title = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
    setP(prop); setError('');
  };

  const setRoute = (route: Route) => {
    if (!p) return;
    const kind = route === 'rappresentante' ? 'avviso' : route;
    setP({ ...p, route, options: [...DEFAULT_OPTIONS[kind]], reason: 'Scelto da te.' });
  };

  const send = async () => {
    if (!p) return;
    if (!p.title.trim()) { setError('Manca il titolo.'); return; }
    setBusy(true); setError('');
    try {
      const att = file ? await uploadPdf(ctx.classId, file) : null;
      if (p.route === 'rappresentante') {
        const body = [p.title.trim(), p.description.trim()].filter((x, i, a) => x && (i === 0 || x !== a[0])).join('\n\n');
        const { error } = await supabase.from('staff_messages').insert({
          class_id: ctx.classId, author_id: ctx.userId, body, attachment_path: att?.path ?? null, attachment_name: att?.name ?? null,
        });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('requests').insert({
          class_id: ctx.classId, created_by: ctx.userId, kind: p.route, title: p.title.trim(), description: p.description.trim(),
          event_date: p.eventDate || null, event_time: p.eventTime || null,
          deadline: p.deadline ? new Date(p.deadline).toISOString() : null,
          require_both_guardians: both, status: 'draft',
          attachment_path: att?.path ?? null, attachment_name: att?.name ?? null,
        }).select().single();
        if (error || !data) throw error;
        const opts = p.route === 'info' ? [] : p.options.map((o) => o.trim()).filter(Boolean).map((label, position) => ({ request_id: data.id, label, position }));
        if (opts.length) await supabase.from('request_options').insert(opts);
        const { error: e2 } = await supabase.from('requests').update({ status: 'published' }).eq('id', data.id);
        if (e2) throw e2;
      }
      onDone(ROUTE_INFO[p.route].to);
    } catch {
      setError('Invio non riuscito. Controlla la connessione e riprova.');
    } finally { setBusy(false); }
  };

  if (!p) {
    return (
      <section className="card compose">
        <div className="between"><h2>Cosa vuoi comunicare?</h2><button className="btn link" onClick={() => onDone('')}>Chiudi</button></div>
        <textarea className="input" rows={6} autoFocus value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'Scrivi o incolla qui il messaggio.\nEs. "Il 12 marzo andiamo al museo di scienze, partenza ore 8:30. Autorizzazioni entro il 5 marzo."'} />
        <Mic onText={(t) => setText((v) => append(v, t))} />
        <input ref={input} type="file" accept="application/pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
        {file
          ? <div className="between attach-row"><span className="ic-line"><Icon name="file" size={18} /> {file.name}</span><button className="btn link" onClick={() => { setFile(null); setPdfBody(''); }}>Togli</button></div>
          : <button className="btn" onClick={() => input.current?.click()}><Icon name="clip" size={18} /> Allega un PDF</button>}
        {error && <div className="error">{error}</div>}
        <button className="btn primary big" onClick={next}>Avanti</button>
        <button className="btn link" style={{ alignSelf: 'center' }} onClick={onManual}>Preferisco creare un modulo a mano</button>
      </section>
    );
  }

  const info = ROUTE_INFO[p.route];
  const structured = p.route !== 'info' && p.route !== 'rappresentante';
  return (
    <section className="card compose">
      <div className="between"><h2>Controlla e invia</h2><button className="btn link" onClick={() => setP(null)}>← Indietro</button></div>
      <div className={'proposal r-' + p.route}>
        <span className="emoji" aria-hidden="true">{info.emoji}</span>
        <div>
          <div><b>{info.label}</b></div>
          <div className="sub">Va a: <b>{info.to}</b>. {p.reason}</div>
        </div>
      </div>
      <div className="sub">Non è giusto? Scegli tu:</div>
      <div className="row wrap">
        {ROUTES.map((r) => (
          <button key={r} className={'chip-btn' + (r === p.route ? ' on' : '')} onClick={() => setRoute(r)}>{ROUTE_INFO[r].emoji} {ROUTE_INFO[r].label}</button>
        ))}
      </div>
      <label className="field">Titolo<input className="input" value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} /></label>
      <label className="field">Testo<textarea className="input" rows={4} value={p.description} onChange={(e) => setP({ ...p, description: e.target.value })} /></label>
      {file && <div className="attach-row ic-line"><Icon name="file" size={18} /> {file.name}</div>}
      {p.route !== 'rappresentante' && (
        <>
          <div className="grid2">
            <label className="field">Data<input className="input" type="date" value={p.eventDate} onChange={(e) => setP({ ...p, eventDate: e.target.value })} /></label>
            <label className="field">Ora<input className="input" value={p.eventTime} onChange={(e) => setP({ ...p, eventTime: e.target.value })} placeholder="Es. 8:30" /></label>
          </div>
          <label className="field">Rispondere entro<input className="input" type="datetime-local" value={p.deadline} onChange={(e) => setP({ ...p, deadline: e.target.value })} /></label>
        </>
      )}
      {structured && (
        <div className="field" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Risposte possibili</span>
          {p.options.map((o, i) => (
            <div key={i} className="row">
              <input className="input grow" aria-label={'Risposta ' + (i + 1)} value={o} onChange={(e) => setP({ ...p, options: p.options.map((x, j) => (j === i ? e.target.value : x)) })} />
              <button className="btn" aria-label="Togli risposta" onClick={() => setP({ ...p, options: p.options.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
          <button className="btn link" style={{ alignSelf: 'flex-start' }} onClick={() => setP({ ...p, options: [...p.options, ''] })}>+ Aggiungi una risposta</button>
        </div>
      )}
      {p.route === 'gita' && <label className="row"><input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} /> Serve la firma di entrambi i genitori</label>}
      {p.route === 'info' && <p className="sub">Le famiglie rispondono con un testo. Le risposte le vedi solo tu.</p>}
      {p.route === 'rappresentante' && <p className="sub">Il rappresentante lo riceve nella vostra chat privata e lo gira ai genitori come avviso.</p>}
      {p.eventDate && p.route !== 'rappresentante' && <p className="sub">Con la data, l'evento entra da solo nel calendario della classe.</p>}
      {error && <div className="error">{error}</div>}
      <button className="btn primary big" disabled={busy} onClick={send}>{busy ? 'Invio…' : 'Invia a ' + info.to}</button>
    </section>
  );
}
