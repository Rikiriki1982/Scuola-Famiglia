import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Announcement, Ctx } from '../lib/types';
import { dateTime } from '../lib/format';
import { AttachmentLink } from '../Attachment';
import { readCopy, saveCopy } from '../lib/offline';
import Empty from '../Empty';

export default function Announcements({ ctx }: { ctx: Ctx }) {
  const [list, setList] = useState<Announcement[]>([]);
  const [reads, setReads] = useState<{ announcement_id: string; user_id: string }[]>([]);
  const [families, setFamilies] = useState(0);
  const isRep = ctx.roles.has('rep');
  const [offline, setOffline] = useState(0);

  const load = async () => {
    const { data, error } = await supabase.from('announcements').select('*').eq('class_id', ctx.classId).order('created_at', { ascending: false });
    if (error || !data) {
      const copy = readCopy<Announcement[]>('news:' + ctx.classId);
      if (copy) { setList(copy.data); setOffline(copy.at); }
      return;
    }
    const items = data as Announcement[];
    setList(items); setOffline(0);
    saveCopy('news:' + ctx.classId, items.slice(0, 30));
    if (items.length) {
      const { data: r } = await supabase.from('announcement_reads').select('announcement_id, user_id').in('announcement_id', items.map((a) => a.id));
      setReads(r ?? []);
    }
    const { count } = await supabase.from('class_members').select('user_id', { count: 'exact', head: true }).eq('class_id', ctx.classId).eq('role', 'parent');
    setFamilies(count ?? 0);
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const markRead = async (id: string) => {
    await supabase.from('announcement_reads').insert({ announcement_id: id, user_id: ctx.userId });
    load();
  };

  return (
    <>
      {isRep ? <Compose ctx={ctx} onSent={load} /> : <p className="sub">Avvisi del rappresentante dei genitori. Per domande usa l'assistente.</p>}
      {offline > 0 && <div className="notice">Sei senza rete: stai vedendo gli avvisi com'erano il {new Date(offline).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.</div>}
      {list.length === 0 && <Empty figure icon="mega" title="Nessun avviso per ora" text="Qui arrivano gli avvisi del rappresentante a tutta la classe." />}
      {list.map((a) => {
        const n = reads.filter((r) => r.announcement_id === a.id).length;
        const read = reads.some((r) => r.announcement_id === a.id && r.user_id === ctx.userId) || a.author_id === ctx.userId;
        return (
          <section key={a.id} className="card">
            <div className="sub">{ctx.names.get(a.author_id) ?? 'Rappresentante'}{a.on_behalf_of_teacher ? ' · su richiesta della maestra' : ''} · {dateTime(a.created_at)}</div>
            <h2>{a.title}</h2>
            <div style={{ whiteSpace: 'pre-line' }}>{a.body}</div>
            <AttachmentLink path={a.attachment_path} name={a.attachment_name} />
            {read
              ? <div className="sub" style={{ fontWeight: 600, color: 'var(--accent-ink)' }}>{isRep || ctx.roles.has('teacher') ? `Letto da ${n} su ${families}` : 'Letto'}</div>
              : <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={() => markRead(a.id)}>Presa visione</button>}
          </section>
        );
      })}
    </>
  );
}

function Compose({ ctx, onSent }: { ctx: Ctx; onSent: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [teacher, setTeacher] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    await supabase.from('announcements').insert({ class_id: ctx.classId, author_id: ctx.userId, title, body, on_behalf_of_teacher: teacher });
    setTitle(''); setBody(''); setTeacher(false); onSent();
  };
  return (
    <form className="card" onSubmit={send}>
      <h2>Nuovo avviso per la classe</h2>
      <label className="field">Titolo<input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="field">Testo<textarea className="input" rows={4} required value={body} onChange={(e) => setBody(e.target.value)} /></label>
      <label className="row"><input type="checkbox" checked={teacher} onChange={(e) => setTeacher(e.target.checked)} /> Su richiesta della maestra</label>
      <p className="sub">Arriva a tutte le famiglie. Non ci sono risposte pubbliche: chi ha domande usa l'assistente.</p>
      <button className="btn primary">Pubblica</button>
    </form>
  );
}
