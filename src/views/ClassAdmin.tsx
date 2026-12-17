import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Child, Ctx, Role } from '../lib/types';
import { InviteLink, JoinRequests } from './JoinAdmin';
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
  const [child, setChild] = useState('');
  const [msg, setMsg] = useState('');
  const [ver, setVer] = useState(0);
  const people = usePeople(ctx, ver);
  const changed = () => { load(); setVer((v) => v + 1); ctx.refreshClass(); };

  const load = async () => {
    const [{ data: k }, { data: i }, { data: m }] = await Promise.all([
      supabase.from('children').select('*').eq('class_id', ctx.classId).order('first_name'),
      supabase.from('invitations').select('*').eq('class_id', ctx.classId).order('created_at', { ascending: false }),
      supabase.from('class_members').select('user_id, role, profiles(email, full_name)').eq('class_id', ctx.classId),
    ]);
    setKids((k ?? []) as Child[]); setInvs((i ?? []) as Inv[]); setMembers((m ?? []) as unknown as Member[]);
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const addChild = async (e: React.FormEvent) => {
    e.preventDefault();
    await supabase.from('children').insert({ class_id: ctx.classId, first_name: name.trim(), last_initial: initial.trim() });
    setName(''); setInitial(''); load();
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from('invitations').insert({
      class_id: ctx.classId, email: email.trim().toLowerCase(), role, child_id: role === 'parent' && child ? child : null, created_by: ctx.userId,
    });
    setMsg(error ? 'Invito non salvato.' : `Fatto. Manda a ${email.trim()} l'indirizzo ${window.location.origin}. Al primo accesso tocca "Primo accesso o password dimenticata", riceve un codice e sceglie la password.`);
    setEmail(''); setChild(''); load(); ctx.refreshClass();
  };

  const guardiansOf = (id: string) => invs.filter((i) => i.child_id === id).map((i) => i.email);

  return (
    <div className="admin-grid">
      <div className="admin-col">
        <JoinRequests ctx={ctx} kids={kids} onChange={changed} />
        <InviteLink ctx={ctx} />
        <form className="card" onSubmit={invite}>
          <h2>Invita per email</h2>
          <label className="field">Email<input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <div className="grid2">
            <label className="field">Ruolo
              <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {(['parent', 'rep'] as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </label>
            {role === 'parent' && (
              <label className="field">Genitore di
                <select className="input" value={child} required onChange={(e) => setChild(e.target.value)}>
                  <option value="">Scegli…</option>
                  {kids.map((k) => <option key={k.id} value={k.id}>{k.first_name} {k.last_initial}</option>)}
                </select>
              </label>
            )}
          </div>
          <p className="sub">Di solito basta il link di invito. Il rappresentante lo nomini anche dall'elenco delle persone.</p>
          {msg && <div className="notice">{msg}</div>}
          <button className="btn primary">Invita</button>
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
        {invs.some((i) => !i.claimed_at) && (
          <section className="card">
            <h2>Invitati, non ancora entrati</h2>
            {invs.filter((i) => !i.claimed_at).map((i) => (
              <div key={i.id} className="between"><span>{i.email}</span><span className="sub">{ROLE_LABEL[i.role]}</span></div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
