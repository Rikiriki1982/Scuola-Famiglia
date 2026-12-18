import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Child, Ctx } from '../lib/types';

interface Link { id: string; token: string; active: boolean; expires_at: string }
interface Req { id: string; email: string; parent_name: string; relation: string; child_first: string; child_last: string; created_at: string }
interface Priv { child_id: string; last_name: string }

const linkUrl = (t: string) => `${window.location.origin}/?invito=${t}`;
const dmy = (s: string) => new Date(s).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

export function InviteLink({ ctx }: { ctx: Ctx }) {
  const [link, setLink] = useState<Link | null>(null);
  const [copied, setCopied] = useState(false);
  const load = async () => {
    const { data } = await supabase.from('join_links').select('*').eq('class_id', ctx.classId).eq('active', true)
      .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1);
    setLink(((data ?? [])[0] as Link) ?? null);
  };
  useEffect(() => { load(); }, [ctx.classId]);
  if (ctx.readOnly) return null;

  const create = async () => {
    await supabase.from('join_links').update({ active: false }).eq('class_id', ctx.classId);
    await supabase.from('join_links').insert({ class_id: ctx.classId, created_by: ctx.userId });
    load();
  };
  const stop = async () => { if (link) { await supabase.from('join_links').update({ active: false }).eq('id', link.id); load(); } };
  const text = link ? `Ciao a tutti! Per la ${ctx.className} usiamo l'app Classe al posto di WhatsApp per avvisi, gite e presenze. Iscrivetevi da qui (serve qualche secondo): ${linkUrl(link.token)}` : '';
  const copy = async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); };

  return (
    <section className="card">
      <h2>Link di invito per i genitori</h2>
      {!link ? (
        <>
          <p className="sub">Crea un link da mettere nel gruppo WhatsApp della classe. Ogni genitore si iscrive da solo e tu approvi le richieste qui sotto. Il link dura 7 giorni.</p>
          <button className="btn primary" onClick={create}>Crea link di invito</button>
        </>
      ) : (
        <>
          <div className="invite-link">{linkUrl(link.token)}</div>
          <p className="sub">Valido fino al {dmy(link.expires_at)}. Chi lo apre può solo chiedere di entrare: decidi tu.</p>
          <div className="row wrap">
            <a className="btn primary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Condividi su WhatsApp</a>
            <button className="btn" onClick={copy}>{copied ? 'Copiato ✓' : 'Copia messaggio'}</button>
            <button className="btn" onClick={stop}>Disattiva</button>
            <button className="btn" onClick={create}>Nuovo link</button>
          </div>
        </>
      )}
    </section>
  );
}

export function JoinRequests({ ctx, kids, onChange, always }: { ctx: Ctx; kids: Child[]; onChange: () => void; always?: boolean }) {
  const [reqs, setReqs] = useState<Req[]>([]);
  const [priv, setPriv] = useState<Priv[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const [{ data: r }, { data: p }] = await Promise.all([
      supabase.from('join_requests').select('*').eq('class_id', ctx.classId).eq('status', 'pending').order('created_at'),
      supabase.from('child_private').select('*'),
    ]);
    setReqs((r ?? []) as Req[]); setPriv((p ?? []) as Priv[]);
  };
  useEffect(() => { load(); }, [ctx.classId, kids.length]);

  // Proposta: stesso nome e stesso cognome di un bambino già presente → stesso bambino (fratello/altro genitore)
  const guess = (r: Req) => {
    const same = kids.find((k) => k.first_name.toLowerCase() === r.child_first.toLowerCase()
      && priv.some((p) => p.child_id === k.id && p.last_name.toLowerCase() === r.child_last.toLowerCase()));
    return same?.id ?? '';
  };
  const lastOf = (id: string) => priv.find((p) => p.child_id === id)?.last_name;

  const approve = async (r: Req) => {
    setBusy(r.id); setMsg('');
    const choice = pick[r.id] ?? guess(r);
    const { error } = await supabase.rpc('approve_join', { p_request: r.id, p_child: choice || null });
    if (error) { setBusy(''); setMsg('Non sono riuscito ad approvare. Riprova.'); return; }
    // Manda al genitore l'email con il codice e il link per scegliere la password
    const { error: mailErr } = await supabase.auth.signInWithOtp({ email: r.email, options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + '/?imposta-password=1' } });
    setBusy('');
    setMsg(mailErr
      ? `Approvato. L'email a ${r.email} non è partita (troppe email in un'ora?): dì al genitore di aprire l'app e toccare "Ricevi il codice per entrare".`
      : `Approvato. ${r.parent_name} riceve ora l'email per entrare.`);
    load(); onChange();
  };
  const reject = async (r: Req) => { setBusy(r.id); await supabase.rpc('reject_join', { p_request: r.id }); setBusy(''); load(); };

  if (!reqs.length && !msg && !always) return null;
  return (
    <section className="card">
      <h2>Da approvare ({reqs.length})</h2>
      {msg && <div className="notice">{msg}</div>}
      {!reqs.length && !msg && <p className="sub">Nessuna richiesta in attesa. Quando un genitore si iscrive con il link del gruppo WhatsApp, la trovi qui.</p>}
      {reqs.map((r) => {
        const value = pick[r.id] ?? guess(r);
        return (
          <div key={r.id} className="join-req">
            <div><b>{r.parent_name}</b> <span className="sub">· {r.relation} · {r.email}</span></div>
            <div>Bambino: <b>{r.child_first} {r.child_last}</b></div>
            <label className="field">Collega a
              <select className="input" value={value} disabled={!!ctx.readOnly} onChange={(e) => setPick({ ...pick, [r.id]: e.target.value })}>
                <option value="">Nuovo bambino: {r.child_first} {r.child_last}</option>
                {kids.map((k) => <option key={k.id} value={k.id}>Già in classe: {k.first_name} {lastOf(k.id) ?? k.last_initial}</option>)}
              </select>
            </label>
            {!ctx.readOnly && (
              <div className="row">
                <button className="btn primary" disabled={busy === r.id} onClick={() => approve(r)}>Approva</button>
                <button className="btn" disabled={busy === r.id} onClick={() => reject(r)}>Rifiuta</button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
