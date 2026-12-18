import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Child, Ctx, Role } from '../lib/types';
import { InviteLink } from './JoinAdmin';
import { ChildrenTable, PeopleTable, usePeople } from './People';

const ROLE_LABEL: Record<Role, string> = { teacher: 'Maestra', rep: 'Rappresentante', parent: 'Genitore', admin: 'Supervisore' };

interface Inv { id: string; email: string; role: Role; child_id: string | null; claimed_at: string | null }
interface Member { user_id: string; role: Role; profiles: { email: string; full_name: string } | null }

export default function ClassAdmin({ ctx }: { ctx: Ctx }) {
  const [kids, setKids] = useState<Child[]>([]);
  const [invs, setInvs] = useState<Inv[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [name, setName] = useState('');
  const [initial, setInitial] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('parent');
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');
  const [ver, setVer] = useState(0);
  const [pending, setPending] = useState(0);
  const people = usePeople(ctx, ver);
  const changed = () => { load(); setVer((v) => v + 1); ctx.refreshClass(); };

  const load = async () => {
    const [{ data: k }, { data: i }, { data: m }] = await Promise.all([
      supabase.from('children').select('*').eq('class_id', ctx.classId).order('first_name'),
      supabase.from('invitations').select('*').eq('class_id', ctx.classId).order('created_at', { ascending: false }),
      supabase.from('class_members').select('user_id, role, profiles(email, full_name)').eq('class_id', ctx.classId),
    ]);
    setKids((k ?? []) as Child[]); setInvs((i ?? []) as Inv[]); setMembers((m ?? []) as unknown as Member[]);
    const { count } = await supabase.from('join_requests').select('id', { count: 'exact', head: true }).eq('class_id', ctx.classId).eq('status', 'pending');
    setPending(count ?? 0);
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const addChild = async (e: React.FormEvent) => {
    e.preventDefault();
    await supabase.from('children').insert({ class_id: ctx.classId, first_name: name.trim(), last_initial: initial.trim() });
    setName(''); setInitial(''); load();
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    const to = email.trim().toLowerCase();
    setSending(true); setMsg('');
    const { error } = await supabase.from('invitations').insert({ class_id: ctx.classId, email: to, role, child_id: null, created_by: ctx.userId });
    if (error) { setSending(false); setMsg('Invito non salvato. Forse questa email è già invitata.'); return; }
    const { error: mailErr } = await supabase.auth.signInWithOtp({ email: to, options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + '/?imposta-password=1' } });
    setSending(false);
    setMsg(mailErr
      ? `Invito salvato, ma l'email non è partita (troppe email in un'ora). Riprova più tardi oppure di' a ${to} di aprire ${window.location.origin} e toccare "Primo accesso".`
      : `Fatto: a ${to} arriva ora un'email da "Scuola Comunicazioni" con il codice per entrare. Al primo accesso scriverà lui il nome del figlio.`);
    setEmail(''); load(); ctx.refreshClass();
  };

  const guardiansOf = (id: string) => invs.filter((i) => i.child_id === id).map((i) => i.email);

  return (
    <div className="admin-grid">
      <div className="admin-col">
        <button className="card ap-banner" onClick={() => window.dispatchEvent(new CustomEvent('goto', { detail: 'approvals' }))}>
          <div className="grow">
            <b>Approvazioni</b>
            <span className="sub">{pending ? `${pending} da approvare` : 'Nessuna richiesta da approvare'} · {new Set(invs.filter((i) => !i.claimed_at).map((i) => i.email.toLowerCase())).size} in arrivo</span>
          </div>
          {pending > 0 && <span className="ap-count">{pending}</span>}
          <span aria-hidden="true">›</span>
        </button>
        <InviteLink ctx={ctx} />
        <form className="card" onSubmit={invite}>
          <h2>Invita per email</h2>
          <label className="field">Email<input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <div className="field">Ruolo
            <div className="row wrap">
              {(['parent', 'rep'] as Role[]).map((r) => (
                <button type="button" key={r} className={'chip-btn' + (role === r ? ' on' : '')} aria-pressed={role === r} onClick={() => setRole(r)}>{ROLE_LABEL[r]}</button>
              ))}
            </div>
          </div>
          <p className="sub">Gli arriva subito l'email con il codice. Il nome del figlio lo scrive lui al primo accesso.</p>
          {msg && <div className="notice">{msg}</div>}
          <button className="btn primary" disabled={sending}>{sending ? 'Invio…' : 'Invita'}</button>
        </form>
      </div>
      <div className="admin-col">
        <ChildrenTable ctx={ctx} kids={kids} people={people} onChange={changed} />
        {!ctx.readOnly && (
          <form className="card" onSubmit={addChild}>
            <h2>Aggiungi un bambino a mano</h2>
            <div className="row">
              <input className="input grow" required aria-label="Nome" placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} />
              <input className="input" style={{ width: 70 }} aria-label="Iniziale cognome" placeholder="R." value={initial} onChange={(e) => setInitial(e.target.value)} />
              <button className="btn primary">Aggiungi</button>
            </div>
          </form>
        )}
      </div>
      <div className="admin-col">
        <PeopleTable ctx={ctx} people={people} isAdmin={ctx.roles.has('admin')} onChange={changed} />
      </div>
    </div>
  );
}
