import { useEffect, useRef, useState } from 'react';
import Mic, { append } from '../Mic';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/types';
import { api } from '../lib/api';
import { pdfText } from '../lib/attachments';
import { imageToDataUrl, pdfPagesToImages } from '../lib/images';
import { dateTime } from '../lib/format';
import { Icon } from '../Icon';
import Empty from '../Empty';

interface Doc { id: string; title: string; content: string; updated_at: string; created_by: string | null; updated_by: string | null }
interface Proposal {
  azione: 'nuova' | 'aggiungi' | 'conflitto'; id: string | null; titolo: string; testo: string;
  prima: string | null; ora: string | null; attuale: string | null; senza_ia?: boolean;
}

export default function Teach({ ctx }: { ctx: Ctx }) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [p, setP] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [edit, setEdit] = useState<Doc | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // PDF: il testo viene diviso in parti; ognuna passa dal controllo delle contraddizioni
  const [queue, setQueue] = useState<{ name: string; parts: string[]; i: number } | null>(null);
  // Foto: testo letto, da controllare prima di andare avanti
  const photo = useRef<HTMLInputElement>(null);
  const [read, setRead] = useState<{ name: string; text: string } | null>(null);
  const [reading, setReading] = useState('');
  // Avvisa anche le famiglie (avviso con notifica)
  const [notify, setNotify] = useState(false);
  const [notifyText, setNotifyText] = useState('');

  const load = async () => {
    const { data } = await supabase.from('knowledge_docs').select('id, title, content, updated_at, created_by, updated_by').eq('class_id', ctx.classId).order('title');
    setDocs((data ?? []) as Doc[]);
  };
  useEffect(() => { load(); }, [ctx.classId]);
  const staff = ctx.roles.has('teacher') || ctx.roles.has('admin');
  const who = (id: string | null) => (id === ctx.userId ? 'te' : id ? ctx.names.get(id) ?? 'qualcuno' : '');
  const by = (d: Doc) => d.updated_by && d.updated_by !== d.created_by && d.created_by
    ? `Scritto da ${who(d.created_by)}, aggiornato da ${who(d.updated_by)}`
    : `Scritto da ${who(d.created_by ?? d.updated_by)}`;

  const reset = () => { setNotify(false); setNotifyText(''); setOpen(false); setText(''); setP(null); setBusy(false); setQueue(null); setRead(null); setReading(''); };

  const check = async (t: string, fallbackTitle?: string) => {
    setBusy(true); setMsg(''); setText(t);
    try { setP(await api<Proposal>('/api/teach', { classId: ctx.classId, text: t })); }
    catch { setP({ azione: 'nuova', id: null, titolo: fallbackTitle ?? t.split(/[.\n]/)[0].slice(0, 40), testo: t, prima: null, ora: null, attuale: null, senza_ia: true }); }
    setBusy(false);
  };
  const analyze = async () => { if (text.trim()) await check(text.trim()); };

  const fromPdf = async (f: File | undefined) => {
    if (!f) return;
    if (file.current) file.current.value = '';
    setBusy(true); setMsg(''); setOpen(true);
    try {
      const t = await pdfText(f, 40);
      const name = f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').slice(0, 50);
      if (t.replace(/\s/g, '').length < 40) {
        // PDF fotografato: leggo le pagine come immagini
        setBusy(false);
        await readImages(name, () => pdfPagesToImages(f));
        return;
      }
      await startParts(name, t);
    } catch { setMsg('PDF non leggibile.'); setBusy(false); setOpen(false); }
  };

  const startParts = async (name: string, t: string) => {
    const parts = splitText(t, 3500);
    setQueue({ name, parts, i: 0 });
    await check(parts[0], parts.length > 1 ? `${name} (1)` : name);
  };

  const readImages = async (name: string, make: () => Promise<string[]>) => {
    setMsg(''); setOpen(true); setReading('Leggo il foglio…');
    try {
      const imgs = await make();
      const texts: string[] = [];
      for (let i = 0; i < imgs.length; i++) {
        if (imgs.length > 1) setReading(`Leggo la pagina ${i + 1} di ${imgs.length}…`);
        const r = await api<{ testo: string }>('/api/read-image', { classId: ctx.classId, image: imgs[i] });
        if (r.testo) texts.push(r.testo);
      }
      setReading('');
      if (!texts.length) { setOpen(false); setMsg('Non riesco a leggere testo in questa foto. Prova con una foto più vicina e dritta, con più luce.'); return; }
      setRead({ name, text: texts.join('\n\n') });
    } catch { setReading(''); setOpen(false); setMsg('Lettura non riuscita, riprova tra poco.'); }
  };

  const fromPhoto = async (f: File | undefined) => {
    if (!f) return;
    if (photo.current) photo.current.value = '';
    const name = 'Foglio del ' + new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
    await readImages(name, async () => [await imageToDataUrl(f)]);
  };

  const confirmRead = async () => {
    if (!read) return;
    const r = read; setRead(null);
    await startParts(r.name, r.text.trim());
  };

  // Dopo aver salvato o saltato una parte del PDF, passa alla successiva
  const next = async () => {
    if (!queue || queue.i + 1 >= queue.parts.length) { const n = queue?.parts.length ?? 0; reset(); load(); if (n) setMsg(`✓ PDF finito: ${n === 1 ? 'una parte controllata' : n + ' parti controllate'}. Da adesso l'assistente lo sa.`); return; }
    const i = queue.i + 1;
    setQueue({ ...queue, i }); setP(null);
    await check(queue.parts[i], `${queue.name} (${i + 1})`);
  };

  const save = async (mode: 'update' | 'both') => {
    if (!p) return;
    setBusy(true);
    const now = new Date().toISOString();
    let error;
    if (p.id && mode === 'update') {
      ({ error } = await supabase.from('knowledge_docs').update({ title: p.titolo, content: p.testo, updated_at: now }).eq('id', p.id));
    } else if (p.id && mode === 'both') {
      // Tiene il testo attuale e aggiunge la nuova informazione in fondo
      ({ error } = await supabase.from('knowledge_docs').update({ content: `${p.attuale}\n\nAggiornamento: ${p.ora || text.trim()}`, updated_at: now }).eq('id', p.id));
    } else {
      ({ error } = await supabase.from('knowledge_docs').insert({ school_id: ctx.schoolId, class_id: ctx.classId, title: p.titolo, content: p.testo }));
    }
    if (error) { setMsg('Non salvato, riprova.'); setBusy(false); return; }
    if (queue) { await load(); await next(); return; }
    if (notify && notifyText.trim()) {
      const { error: nErr } = await supabase.rpc('notify_update', { p_class: ctx.classId, p_title: 'Aggiornamento: ' + p.titolo, p_body: notifyText.trim() });
      setNotify(false); setNotifyText('');
      setMsg(nErr ? '✓ L\'assistente lo sa, ma l\'avviso alle famiglie non è partito. Riprova da Avvisi.' : '✓ Fatto: l\'assistente lo sa e le famiglie hanno ricevuto l\'avviso.');
      reset(); load(); return;
    }
    setMsg('✓ Fatto: da adesso l\'assistente lo sa.');
    reset(); load();
  };

  const saveEdit = async () => {
    if (!edit) return;
    await supabase.from('knowledge_docs').update({ title: edit.title, content: edit.content, updated_at: new Date().toISOString() }).eq('id', edit.id);
    setEdit(null); load();
  };
  const remove = async (d: Doc) => {
    if (!confirm(`Cancellare "${d.title}"? L'assistente non lo saprà più.`)) return;
    await supabase.from('knowledge_docs').delete().eq('id', d.id);
    load();
  };

  return (
    <>
      <input ref={file} type="file" accept="application/pdf" hidden onChange={(e) => fromPdf(e.target.files?.[0])} />
      <input ref={photo} type="file" accept="image/*" hidden onChange={(e) => fromPhoto(e.target.files?.[0])} />
      {!open && (
        <div className="teach-actions">
          <button className="teach-btn write" onClick={() => { setOpen(true); setMsg(''); }}>
            <span className="tb-ic" aria-hidden="true"><Icon name="pen" size={26} /></span>
            <span className="tb-title">Scrivi</span>
            <span className="tb-sub">Un'informazione veloce</span>
          </button>
          <button className="teach-btn pdf" onClick={() => file.current?.click()}>
            <span className="tb-ic" aria-hidden="true"><Icon name="file" size={26} /></span>
            <span className="tb-title">Carica un PDF</span>
            <span className="tb-sub">Menù, regolamento, orari</span>
          </button>
          <button className="teach-btn photo wide" onClick={() => photo.current?.click()}>
            <span className="tb-ic" aria-hidden="true"><Icon name="camera" size={26} /></span>
            <span className="tb-title">Fai una foto</span>
            <span className="tb-sub">A un avviso o un foglio: leggo io il testo. Fotografa solo il foglio, senza bambini o persone.</span>
          </button>
        </div>
      )}
      {reading && <div className="notice">{reading}</div>}
      {read && (
        <section className="card compose">
          <div className="between"><h2>Ecco cosa ho letto</h2><button className="btn link" onClick={reset}>Annulla</button></div>
          <p className="sub">Controlla e correggi se serve: la foto non viene salvata, solo questo testo.</p>
          <textarea className="input" rows={9} value={read.text} onChange={(e) => setRead({ ...read, text: e.target.value })} />
          <button className="btn primary big" disabled={!read.text.trim()} onClick={confirmRead}>Avanti</button>
        </section>
      )}
      {msg && <div className="notice">{msg}</div>}
      {busy && !p && queue && <div className="notice">Leggo il PDF e controllo cosa sa già l'assistente…</div>}
      {queue && queue.parts.length > 1 && p && <div className="part-pill">PDF "{queue.name}" · parte {queue.i + 1} di {queue.parts.length}</div>}

      {open && !p && !queue && !read && !reading && (
        <section className="card compose">
          <div className="between"><h2>Cosa deve sapere?</h2><button className="btn link" onClick={reset}>Chiudi</button></div>
          <textarea className="input" rows={5} autoFocus value={text} onChange={(e) => setText(e.target.value)}
            placeholder={'Scrivi o detta, anche in modo veloce.\nEs. "da gennaio il venerdì escono alle 12:30"'} />
          <Mic onText={(t) => setText((v) => append(v, t))} />
          <button className="btn primary big" disabled={busy || !text.trim()} onClick={analyze}>{busy ? 'Controllo cosa sa già…' : 'Avanti'}</button>
        </section>
      )}

      {p && (
        <section className="card compose">
          <div className="between"><h2>{p.azione === 'conflitto' ? 'C\'è un conflitto' : 'Controlla e salva'}</h2><button className="btn link" onClick={() => setP(null)}>← Indietro</button></div>
          {p.azione === 'conflitto' ? (
            <>
              <p>Questa informazione cambia qualcosa che l'assistente sapeva già, nella scheda <b>{p.titolo}</b>.</p>
              <div className="conflict"><div className="sub">Prima</div><div>{p.prima || p.attuale}</div></div>
              <div className="conflict new"><div className="sub">Ora</div><div>{p.ora || text}</div></div>
              <label className="field">Scheda aggiornata<textarea className="input" rows={5} value={p.testo} onChange={(e) => setP({ ...p, testo: e.target.value })} /></label>
              {!queue && (
                <div className="notify-box">
                  <label className="consent"><input type="checkbox" checked={notify} onChange={(e) => { setNotify(e.target.checked); if (e.target.checked && !notifyText) setNotifyText((p.ora || text).trim()); }} /><span>📣 <b>Avvisa anche le famiglie</b>: arriva come avviso, con notifica sul telefono.</span></label>
                  {notify && <textarea className="input" rows={3} aria-label="Testo dell'avviso" value={notifyText} onChange={(e) => setNotifyText(e.target.value)} />}
                </div>
              )}
              <div className="row wrap">
                <button className="btn primary grow" disabled={busy} onClick={() => save('update')}>Aggiorna</button>
                <button className="btn grow" disabled={busy} onClick={() => save('both')}>Tieni tutte e due</button>
                <button className="btn link" onClick={queue ? next : reset}>{queue ? 'Salta questa parte' : 'Annulla'}</button>
              </div>
            </>
          ) : (
            <>
              <p className="sub">{p.senza_ia ? 'Lo salvo come nuova scheda: puoi sistemare titolo e testo.' : p.azione === 'aggiungi' ? `Lo aggiungo alla scheda "${p.titolo}" che c'era già.` : 'È un argomento nuovo: creo una scheda.'}</p>
              <label className="field">Titolo<input className="input" value={p.titolo} onChange={(e) => setP({ ...p, titolo: e.target.value })} /></label>
              <label className="field">Testo<textarea className="input" rows={6} value={p.testo} onChange={(e) => setP({ ...p, testo: e.target.value })} /></label>
              {!queue && (
                <div className="notify-box">
                  <label className="consent"><input type="checkbox" checked={notify} onChange={(e) => { setNotify(e.target.checked); if (e.target.checked && !notifyText) setNotifyText((p.ora || text).trim()); }} /><span>📣 <b>Avvisa anche le famiglie</b>: arriva come avviso, con notifica sul telefono.</span></label>
                  {notify && <textarea className="input" rows={3} aria-label="Testo dell'avviso" value={notifyText} onChange={(e) => setNotifyText(e.target.value)} />}
                </div>
              )}
              <button className="btn primary big" disabled={busy} onClick={() => save('update')}>Salva</button>
              {queue && <button className="btn link" disabled={busy} onClick={next}>Salta questa parte</button>}
            </>
          )}
        </section>
      )}

      {(ctx.roles.has('teacher') || ctx.roles.has('admin')) && <MenuWeek ctx={ctx} />}
      <div className="section-label">Cosa sa l'assistente ({docs.length})</div>
      {docs.length === 0 && <Empty icon="star" title="L'assistente non sa ancora niente" text="Inizia da orari, cosa portare, mensa, contatti della scuola. Oppure carica un PDF o fai una foto a un foglio." />}
      {docs.map((d) => edit?.id === d.id ? (
        <section key={d.id} className="card">
          <input className="input" aria-label="Titolo" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
          <textarea className="input" rows={6} aria-label="Testo" value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
          <div className="row"><button className="btn primary" onClick={saveEdit}>Salva</button><button className="btn link" onClick={() => setEdit(null)}>Annulla</button></div>
        </section>
      ) : (
        <section key={d.id} className="card">
          <div className="between"><h2>{d.title}</h2><span className="sub">{dateTime(d.updated_at)}</span></div>
          {(d.updated_by || d.created_by) && <div className="sub doc-by">{by(d)}</div>}
          <div className="clamp" style={{ whiteSpace: 'pre-line' }}>{d.content}</div>
          <div className="row"><button className="btn link" onClick={() => setEdit(d)}>Modifica</button>{(staff || d.created_by === ctx.userId) && <button className="btn link" style={{ color: 'var(--warn)' }} onClick={() => remove(d)}>Cancella</button>}</div>
        </section>
      ))}
    </>
  );
}

// Divide un testo lungo in parti, senza spezzare i paragrafi quando possibile.
function splitText(t: string, max: number): string[] {
  const paras = t.split(/\n\s*\n|\n(?=[A-ZÀ-Ý0-9])/).map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const p of paras) {
    if (p.length > max) { if (cur) { out.push(cur); cur = ''; } for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max)); continue; }
    if ((cur + '\n' + p).length > max) { out.push(cur); cur = p; } else cur = cur ? cur + '\n' + p : p;
  }
  if (cur) out.push(cur);
  return out.slice(0, 12);
}

// Menù a rotazione: la maestra dice quale settimana è adesso, l'assistente calcola le altre date
const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI'];
function MenuWeek({ ctx }: { ctx: Ctx }) {
  const [cur, setCur] = useState<{ week: number; weeks: number } | null>(null);
  const [edit, setEdit] = useState(false);
  const [week, setWeek] = useState(1);
  const [weeks, setWeeks] = useState(4);
  const load = async () => {
    const { data } = await supabase.from('classes').select('menu_anchor, menu_weeks').eq('id', ctx.classId).single();
    if (!data?.menu_anchor) { setCur(null); return; }
    const now = new Date(); const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    const anchor = new Date(data.menu_anchor + 'T00:00:00');
    const n = Math.round((monday.getTime() - anchor.getTime()) / (7 * 864e5));
    setCur({ week: ((n % data.menu_weeks) + data.menu_weeks) % data.menu_weeks + 1, weeks: data.menu_weeks });
  };
  useEffect(() => { load(); }, [ctx.classId]);
  const save = async () => {
    await supabase.rpc('set_menu_week', { p_class: ctx.classId, p_week: week, p_weeks: weeks });
    setEdit(false); load();
  };
  return (
    <section className="card">
      <div className="between">
        <h2>🍝 Menù a rotazione</h2>
        {!edit && !ctx.readOnly && <button className="btn small" onClick={() => { setWeek(cur?.week ?? 1); setWeeks(cur?.weeks ?? 4); setEdit(true); }}>{cur ? 'Cambia' : 'Imposta'}</button>}
      </div>
      {!edit && (cur
        ? <p>Questa settimana è la <b>{ROM[cur.week - 1]}</b> di {cur.weeks}. L'assistente calcola da solo le altre date.</p>
        : <p className="sub">Se il menù della mensa gira su più settimane, dì all'assistente quale settimana è adesso: così risponde a "cosa mangiano oggi?".</p>)}
      {edit && (
        <>
          <div className="row wrap">
            <label className="field">Questa settimana è la
              <select className="input" value={week} onChange={(e) => setWeek(+e.target.value)}>
                {ROM.slice(0, weeks).map((r, i) => <option key={r} value={i + 1}>{r}</option>)}
              </select>
            </label>
            <label className="field">Il menù gira su
              <select className="input" value={weeks} onChange={(e) => { setWeeks(+e.target.value); setWeek(Math.min(week, +e.target.value)); }}>
                {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} settimane</option>)}
              </select>
            </label>
          </div>
          <div className="row"><button className="btn primary" onClick={save}>Salva</button><button className="btn" onClick={() => setEdit(false)}>Annulla</button></div>
        </>
      )}
    </section>
  );
}
