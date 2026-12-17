import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/types';
import { dateTime } from '../lib/format';
import { imageToDataUrl } from '../lib/images';
import Empty from '../Empty';

type Kind = 'perso' | 'trovato' | 'passaggio' | 'scambio' | 'altro';
interface Post { id: string; author_id: string; kind: Kind; title: string; body: string; photo_path: string | null; closed: boolean; created_at: string; expires_at: string }
const KIND: Record<Kind, { label: string; cls: string }> = {
  perso: { label: 'Perso', cls: 'n-red' }, trovato: { label: 'Trovato', cls: 'n-green' },
  passaggio: { label: 'Passaggio', cls: 'n-blue' }, scambio: { label: 'Scambio / regalo', cls: 'n-amber' }, altro: { label: 'Altro', cls: 'n-grey' },
};

export default function Board({ ctx }: { ctx: Ctx }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('perso');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const canModerate = ctx.roles.has('rep') || ctx.roles.has('teacher') || ctx.roles.has('admin');

  const load = async () => {
    const { data } = await supabase.from('board_posts').select('*').eq('class_id', ctx.classId).order('created_at', { ascending: false });
    const list = (data ?? []) as Post[];
    setPosts(list);
    const paths = list.map((p) => p.photo_path).filter(Boolean) as string[];
    if (paths.length) {
      const { data: signed } = await supabase.storage.from('allegati').createSignedUrls(paths, 3600);
      const m: Record<string, string> = {};
      (signed ?? []).forEach((s) => { if (s.path && s.signedUrl) m[s.path] = s.signedUrl; });
      setUrls(m);
    }
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const publish = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg('');
    let photo_path: string | null = null;
    try {
      if (photo) {
        const blob = await (await fetch(await imageToDataUrl(photo))).blob();
        photo_path = `${ctx.classId}/bacheca/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from('allegati').upload(photo_path, blob, { contentType: 'image/jpeg' });
        if (error) throw error;
      }
      const { error } = await supabase.from('board_posts').insert({ class_id: ctx.classId, author_id: ctx.userId, kind, title: title.trim(), body: body.trim(), photo_path });
      if (error) throw error;
      setOpen(false); setTitle(''); setBody(''); setPhoto(null); load();
    } catch { setMsg('Non pubblicato, riprova.'); }
    setBusy(false);
  };
  const close = async (p: Post) => { await supabase.from('board_posts').update({ closed: true }).eq('id', p.id); load(); };
  const remove = async (p: Post) => {
    if (!confirm('Togliere questo annuncio dalla bacheca?')) return;
    if (p.photo_path && p.author_id === ctx.userId) await supabase.storage.from('allegati').remove([p.photo_path]);
    await supabase.from('board_posts').delete().eq('id', p.id); load();
  };

  return (
    <>
      <p className="sub">Bacheca tra genitori: oggetti persi e ritrovati, passaggi, scambi. Gli annunci spariscono da soli dopo 2 settimane.</p>
      {!open && <button className="btn primary big" disabled={ctx.readOnly} onClick={() => setOpen(true)}>+ Nuovo annuncio</button>}
      {open && (
        <form className="card compose" onSubmit={publish}>
          <div className="between"><h2>Nuovo annuncio</h2><button type="button" className="btn link" onClick={() => setOpen(false)}>Chiudi</button></div>
          <div className="row wrap">
            {(Object.keys(KIND) as Kind[]).map((k) => <button type="button" key={k} className={'chip-btn' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{KIND[k].label}</button>)}
          </div>
          <label className="field">Titolo<input className="input" required minLength={2} maxLength={80} placeholder={kind === 'perso' ? 'Es. Felpa blu con cappuccio' : kind === 'passaggio' ? 'Es. Cerco passaggio per la festa di sabato' : 'Titolo breve'} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="field">Dettagli (facoltativo)<textarea className="input" rows={3} maxLength={600} value={body} onChange={(e) => setBody(e.target.value)} /></label>
          <label className="field">Foto (facoltativa)<input className="input" type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label>
          <p className="sub">Fotografa solo l'oggetto, senza bambini o persone. Meglio non scrivere numeri di telefono: per accordarvi usate i contatti che avete già.</p>
          {msg && <div className="error">{msg}</div>}
          <button className="btn primary big" disabled={busy}>{busy ? 'Pubblico…' : 'Pubblica'}</button>
        </form>
      )}
      {posts.length === 0 && !open && <Empty icon="list" title="Bacheca vuota" text="Hai perso qualcosa o cerchi un passaggio? Scrivilo qui." />}
      {posts.map((p) => (
        <section key={p.id} className={'card board-post' + (p.closed ? ' closed' : '')}>
          {p.photo_path && urls[p.photo_path] && <img className="board-img" src={urls[p.photo_path]} alt="" loading="lazy" />}
          <div className="between"><span className={'kind-tag ' + KIND[p.kind].cls}>{p.closed ? 'Risolto' : KIND[p.kind].label}</span><span className="sub">{dateTime(p.created_at)}</span></div>
          <h3>{p.title}</h3>
          {p.body && <p style={{ whiteSpace: 'pre-line', margin: 0 }}>{p.body}</p>}
          <div className="sub">{ctx.names.get(p.author_id) ?? 'Un genitore'}</div>
          <div className="row wrap">
            {p.author_id === ctx.userId && !p.closed && <button className="btn" onClick={() => close(p)}>Risolto</button>}
            {(p.author_id === ctx.userId || canModerate) && <button className="btn link" style={{ color: 'var(--warn)' }} onClick={() => remove(p)}>Togli</button>}
          </div>
        </section>
      ))}
    </>
  );
}
