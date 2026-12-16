import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/types';
import { api } from '../lib/api';
import { pdfText } from '../lib/attachments';
import { dateTime } from '../lib/format';

interface Doc { id: string; title: string; content: string; updated_at: string }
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

  const load = async () => {
    const { data } = await supabase.from('knowledge_docs').select('id, title, content, updated_at').eq('class_id', ctx.classId).order('title');
    setDocs((data ?? []) as Doc[]);
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const reset = () => { setOpen(false); setText(''); setP(null); setBusy(false); };

  const analyze = async () => {
    if (!text.trim()) return;
    setBusy(true); setMsg('');
    try { setP(await api<Proposal>('/api/teach', { classId: ctx.classId, text: text.trim() })); }
    catch { setP({ azione: 'nuova', id: null, titolo: text.split(/[.\n]/)[0].slice(0, 40), testo: text.trim(), prima: null, ora: null, attuale: null, senza_ia: true }); }
    setBusy(false);
  };

  const fromPdf = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setMsg('');
    try {
      const t = (await pdfText(f)).slice(0, 8000);
      if (!t) { setMsg('Non riesco a leggere il testo di questo PDF (forse è una scansione).'); setBusy(false); return; }
      setOpen(true);
      setP({ azione: 'nuova', id: null, titolo: f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').slice(0, 60), testo: t, prima: null, ora: null, attuale: null });
    } catch { setMsg('PDF non leggibile.'); }
    setBusy(false);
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
    setMsg(error ? 'Non salvato, riprova.' : '✓ Fatto: da adesso l\'assistente lo sa.');
    if (!error) { reset(); load(); } else setBusy(false);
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
      {!open && (
        <button className="hero" onClick={() => { setOpen(true); setMsg(''); }}>
          <span className="hero-icon" aria-hidden="true">💡</span>
          <span><span className="hero-title">Istruisci l'assistente</span><span className="hero-sub">Scrivi quello che ti viene in mente: l'assistente lo userà per rispondere ai genitori.</span></span>
        </button>
      )}
      {msg && <div className="notice">{msg}</div>}

      {open && !p && (
        <section className="card compose">
          <div className="between"><h2>Cosa deve sapere?</h2><button className="btn link" onClick={reset}>Chiudi</button></div>
          <textarea className="input" rows={5} autoFocus value={text} onChange={(e) => setText(e.target.value)}
            placeholder={'Scrivi anche in modo veloce.\nEs. "da gennaio il venerdì escono alle 12:30"'} />
          <input ref={file} type="file" accept="application/pdf" hidden onChange={(e) => fromPdf(e.target.files?.[0])} />
          <button className="btn" onClick={() => file.current?.click()}>📎 Oppure carica un PDF (menù, regolamento…)</button>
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
              <div className="row wrap">
                <button className="btn primary grow" disabled={busy} onClick={() => save('update')}>Aggiorna</button>
                <button className="btn grow" disabled={busy} onClick={() => save('both')}>Tieni tutte e due</button>
                <button className="btn link" onClick={reset}>Annulla</button>
              </div>
            </>
          ) : (
            <>
              <p className="sub">{p.senza_ia ? 'Lo salvo come nuova scheda: puoi sistemare titolo e testo.' : p.azione === 'aggiungi' ? `Lo aggiungo alla scheda "${p.titolo}" che c'era già.` : 'È un argomento nuovo: creo una scheda.'}</p>
              <label className="field">Titolo<input className="input" value={p.titolo} onChange={(e) => setP({ ...p, titolo: e.target.value })} /></label>
              <label className="field">Testo<textarea className="input" rows={6} value={p.testo} onChange={(e) => setP({ ...p, testo: e.target.value })} /></label>
              <button className="btn primary big" disabled={busy} onClick={() => save('update')}>Salva</button>
            </>
          )}
        </section>
      )}

      <div className="section-label">Cosa sa l'assistente ({docs.length})</div>
      {docs.length === 0 && <p className="sub">Ancora niente. Inizia da orari, cosa portare, mensa, contatti della scuola.</p>}
      {docs.map((d) => edit?.id === d.id ? (
        <section key={d.id} className="card">
          <input className="input" aria-label="Titolo" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
          <textarea className="input" rows={6} aria-label="Testo" value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
          <div className="row"><button className="btn primary" onClick={saveEdit}>Salva</button><button className="btn link" onClick={() => setEdit(null)}>Annulla</button></div>
        </section>
      ) : (
        <section key={d.id} className="card">
          <div className="between"><h2>{d.title}</h2><span className="sub">{dateTime(d.updated_at)}</span></div>
          <div className="clamp" style={{ whiteSpace: 'pre-line' }}>{d.content}</div>
          <div className="row"><button className="btn link" onClick={() => setEdit(d)}>Modifica</button><button className="btn link" style={{ color: 'var(--warn)' }} onClick={() => remove(d)}>Cancella</button></div>
        </section>
      ))}
    </>
  );
}
