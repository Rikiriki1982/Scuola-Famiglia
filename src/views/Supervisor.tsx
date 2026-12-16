import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx, Role } from '../lib/types';
import { dateTime } from '../lib/format';

interface Row { email: string; role: Role; invited_at: string; first_access: string | null; last_access: string | null; requests_sent: number; messages_sent: number }
const LABEL: Record<Role, string> = { teacher: 'Maestra', admin: 'Supervisore', rep: 'Rappresentante', parent: 'Genitore' };

export default function Supervisor({ ctx }: { ctx: Ctx }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'teacher' | 'admin'>('teacher');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    const { data } = await supabase.rpc('supervisor_overview', { p_class: ctx.classId });
    setRows((data ?? []) as Row[]);
  };
  useEffect(() => { load(); }, [ctx.classId]);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    const addr = email.trim().toLowerCase();
    const { error } = await supabase.from('invitations').insert({ class_id: ctx.classId, email: addr, role, created_by: ctx.userId });
    if (error) { setErr('Invito non salvato.'); return; }
    setMsg(`Fatto. Manda a ${addr} questo indirizzo: ${window.location.origin}. Al primo accesso tocca "Primo accesso o password dimenticata", riceve un codice via email e sceglie la password.`);
    setEmail(''); load(); ctx.refreshClass();
  };

  const otherAdmins = rows.filter((r) => r.role === 'admin' && r.first_access && r.email.toLowerCase() !== ctx.email.toLowerCase());
  const leave = async () => {
    if (!confirm('Lasci il ruolo di supervisore di questa classe. Continuare?')) return;
    const { error } = await supabase.rpc('leave_admin', { p_class: ctx.classId });
    if (error) setErr('Non è stato possibile: serve prima un altro supervisore che sia già entrato.');
    else ctx.refreshClass();
  };

  const staff = rows.filter((r) => r.role === 'teacher' || r.role === 'admin');
  const families = rows.filter((r) => r.role === 'parent' || r.role === 'rep');
  const entered = families.filter((r) => r.first_access).length;

  return (
    <>
      <form className="card" onSubmit={invite}>
        <h2>Invita una maestra o un supervisore</h2>
        <p className="sub">Solo le persone invitate possono entrare nell'app.</p>
        <label className="field">Email<input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <div className="row">
          <button type="button" className={'chip-btn' + (role === 'teacher' ? ' on' : '')} onClick={() => setRole('teacher')}>Maestra</button>
          <button type="button" className={'chip-btn' + (role === 'admin' ? ' on' : '')} onClick={() => setRole('admin')}>Supervisore</button>
        </div>
        {msg && <div className="notice">{msg}</div>}
        {err && <div className="error">{err}</div>}
        <button className="btn primary">Invita</button>
      </form>

      <section className="card">
        <h2>Accessi di maestre e supervisori</h2>
        {staff.map((r) => (
          <div key={r.email + r.role} className="person">
            <div className="between"><b>{r.email}</b><span className="tag">{LABEL[r.role]}</span></div>
            {r.first_access
              ? <div className="sub">Primo accesso {dateTime(r.first_access)}{r.last_access ? ' · ultimo ' + dateTime(r.last_access) : ''}{r.role === 'teacher' ? ` · ${r.requests_sent} comunicazioni, ${r.messages_sent} messaggi al rappresentante` : ''}</div>
              : <div className="sub" style={{ color: 'var(--warn)' }}>Invitata il {dateTime(r.invited_at)}, non è ancora entrata</div>}
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Famiglie</h2>
        <p>{entered} su {families.length} inviti usati.</p>
        <p className="sub">Genitori e rappresentante li invitano le maestre dalla pagina Classe.</p>
      </section>

      <section className="card">
        <h2>Passaggio di consegne</h2>
        <p className="sub">1. Invita la nuova persona come Supervisore. 2. Aspetta che faccia il primo accesso. 3. Premi il pulsante qui sotto.</p>
        <button className="btn" disabled={!otherAdmins.length} onClick={leave}>Lascia il ruolo di supervisore</button>
        {!otherAdmins.length && <p className="sub">Il pulsante si attiva quando un altro supervisore è entrato almeno una volta.</p>}
      </section>
    </>
  );
}
