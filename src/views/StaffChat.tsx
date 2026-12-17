import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/types';
import { dateTime } from '../lib/format';
import { AttachmentLink } from '../Attachment';

interface Msg { id: string; author_id: string; body: string; created_at: string; attachment_path: string | null; attachment_name: string | null }

export default function StaffChat({ ctx }: { ctx: Ctx }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [forwarded, setForwarded] = useState<Set<string>>(new Set());
  const isRep = ctx.roles.has('rep');
  const forward = async (m: Msg) => {
    const [first, ...rest] = m.body.split('\n');
    const { error } = await supabase.from('announcements').insert({
      class_id: ctx.classId, author_id: ctx.userId, title: first.slice(0, 120), body: rest.join('\n').trim() || first,
      on_behalf_of_teacher: true, attachment_path: m.attachment_path, attachment_name: m.attachment_name,
    });
    if (!error) setForwarded(new Set([...forwarded, m.id]));
  };
  const end = useRef<HTMLDivElement>(null);

  const load = async () => {
    const { data } = await supabase.from('staff_messages').select('*').eq('class_id', ctx.classId).order('created_at');
    setMsgs((data ?? []) as Msg[]);
    localStorage.setItem('staffSeen:' + ctx.classId, new Date().toISOString());
  };
  useEffect(() => {
    load();
    const ch = supabase.channel('staff-' + ctx.classId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'staff_messages', filter: `class_id=eq.${ctx.classId}` }, load)
      .subscribe();
    const t = setInterval(load, 30000);
    return () => { supabase.removeChannel(ch); clearInterval(t); };
  }, [ctx.classId]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    await supabase.from('staff_messages').insert({ class_id: ctx.classId, author_id: ctx.userId, body: text.trim() });
    setText(''); load();
  };

  return (
    <>
      <p className="sub">Chat privata tra maestre e rappresentante dei genitori. Le famiglie non la vedono.</p>
      {msgs.map((m) => (
        <div key={m.id} className={'bubble ' + (m.author_id === ctx.userId ? 'me' : 'other')}>
          {m.author_id !== ctx.userId && <div className="who">{ctx.names.get(m.author_id) ?? ''}</div>}
          <div style={{ whiteSpace: 'pre-line' }}>{m.body}</div>
          <AttachmentLink path={m.attachment_path} name={m.attachment_name} />
          {isRep && m.author_id !== ctx.userId && (
            forwarded.has(m.id)
              ? <div className="src">✓ Girato ai genitori come avviso</div>
              : <button className="btn link" style={{ alignSelf: 'flex-start' }} onClick={() => forward(m)}>Gira ai genitori come avviso</button>
          )}
          <div className="src" style={{ color: m.author_id === ctx.userId ? '#E3F1EE' : undefined }}>{dateTime(m.created_at)}</div>
        </div>
      ))}
      <div ref={end} />
      <form className="row" onSubmit={send}>
        <input className="input grow" aria-label="Messaggio" value={text} onChange={(e) => setText(e.target.value)} placeholder="Scrivi un messaggio" />
        <button className="btn primary">Invia</button>
      </form>
    </>
  );
}
