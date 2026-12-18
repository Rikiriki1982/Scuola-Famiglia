import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx, Role } from '../lib/types';
import { dateTime } from '../lib/format';
import { usePeople } from './People';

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
      <ClassNames ctx={ctx} />

      <LookAs ctx={ctx} />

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

      <BackupCard ctx={ctx} />
      <YearEnd ctx={ctx} />

      <section className="card">
        <h2>Passaggio di consegne</h2>
        <p className="sub">1. Invita la nuova persona come Supervisore. 2. Aspetta che faccia il primo accesso. 3. Premi il pulsante qui sotto.</p>
        <button className="btn" disabled={!otherAdmins.length} onClick={leave}>Lascia il ruolo di supervisore</button>
        {!otherAdmins.length && <p className="sub">Il pulsante si attiva quando un altro supervisore è entrato almeno una volta.</p>}
      </section>
    </>
  );
}

function ClassNames({ ctx }: { ctx: Ctx }) {
  const [cls, setCls] = useState('');
  const [year, setYear] = useState('');
  const [school, setSchool] = useState('');
  const [edit, setEdit] = useState(false);
  const [msg, setMsg] = useState('');
  const load = async () => {
    const [{ data: c }, { data: s }] = await Promise.all([
      supabase.from('classes').select('name, school_year').eq('id', ctx.classId).single(),
      supabase.from('schools').select('name').eq('id', ctx.schoolId).single(),
    ]);
    setCls(c?.name ?? ''); setYear(c?.school_year ?? ''); setSchool(s?.name ?? '');
  };
  useEffect(() => { load(); }, [ctx.classId]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg('');
    const [{ error: e1 }, { error: e2 }] = await Promise.all([
      supabase.from('classes').update({ name: cls.trim(), school_year: year.trim() }).eq('id', ctx.classId),
      supabase.from('schools').update({ name: school.trim() }).eq('id', ctx.schoolId),
    ]);
    if (e1 || e2) { setMsg('Non salvato, riprova.'); return; }
    setEdit(false); setMsg('✓ Nomi aggiornati per tutti.'); ctx.refreshClass();
  };
  if (!edit) return (
    <section className="card">
      <div className="between"><h2>Classe e scuola</h2><button className="btn" onClick={() => setEdit(true)}>Modifica</button></div>
      <div className="kv"><span>Classe</span><b>{cls}</b></div>
      <div className="kv"><span>Anno scolastico</span><b>{year}</b></div>
      <div className="kv"><span>Scuola</span><b>{school}</b></div>
      {msg && <div className="notice">{msg}</div>}
    </section>
  );
  return (
    <form className="card" onSubmit={save}>
      <h2>Classe e scuola</h2>
      <label className="field">Nome della classe<input className="input" required maxLength={40} value={cls} onChange={(e) => setCls(e.target.value)} placeholder="Es. Classe 2ª B" /></label>
      <label className="field">Anno scolastico<input className="input" required maxLength={9} value={year} onChange={(e) => setYear(e.target.value)} placeholder="2026/27" /></label>
      <label className="field">Nome della scuola<input className="input" required maxLength={80} value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Es. Scuola primaria G. Rodari" /></label>
      {msg && <div className="error">{msg}</div>}
      <div className="row"><button className="btn primary grow">Salva</button><button type="button" className="btn" onClick={() => { setEdit(false); load(); }}>Annulla</button></div>
    </form>
  );
}

function BackupCard({ ctx }: { ctx: Ctx }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    const c = ctx.classId;
    const q = (t: string, sel = '*') => supabase.from(t).select(sel).eq('class_id', c).then((r) => r.data ?? []);
    const [classe, bambini, persone, inviti, richieste, eventi, avvisi, messaggi, domande, faq, istruzioni] = await Promise.all([
      supabase.from('classes').select('*').eq('id', c).then((r) => r.data ?? []),
      q('children'), q('class_members', 'role, user_id, profiles(full_name, email)'), q('invitations'),
      q('requests', '*, request_options(*)'), q('events'), q('announcements'), q('staff_messages'), q('questions'), q('faqs'), q('knowledge_docs'),
    ]);
    const ids = (richieste as unknown as { id: string }[]).map((r) => r.id);
    const risposte = ids.length ? (await supabase.from('responses').select('*').in('request_id', ids)).data ?? [] : [];
    const kidIds = (bambini as unknown as { id: string }[]).map((k) => k.id);
    const tutori = kidIds.length ? (await supabase.from('guardians').select('*').in('child_id', kidIds)).data ?? [] : [];
    const blob = new Blob([JSON.stringify({ esportato_il: new Date().toISOString(), classe, bambini, tutori, persone, inviti, richieste, risposte, eventi, avvisi, messaggi, domande, faq, istruzioni }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `copia-classe-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(a.href);
    localStorage.setItem('lastBackup', String(Date.now()));
    setBusy(false);
  };
  const last = Number(localStorage.getItem('lastBackup') || 0);
  const old = !last || Date.now() - last > 7 * 864e5;
  return (
    <section className="card">
      <h2>Copia di sicurezza</h2>
      <p className="sub">Scarica sul tuo computer una copia di tutti i dati della classe. Conservala in un posto sicuro: contiene dati delle famiglie.</p>
      {old && <div className="notice">{last ? 'L\'ultima copia ha più di una settimana.' : 'Non hai ancora fatto una copia.'} Ti consigliamo una copia ogni settimana.</div>}
      <button className="btn" disabled={busy} onClick={download}>{busy ? 'Preparo la copia…' : 'Scarica la copia dei dati'}</button>
    </section>
  );
}

function YearEnd({ ctx }: { ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const purge = async () => {
    setBusy(true); setMsg('');
    // Prima i file (PDF e foto), poi i dati
    const files: string[] = [];
    for (const dir of [ctx.classId, ctx.classId + '/bacheca']) {
      const { data } = await supabase.storage.from('allegati').list(dir, { limit: 1000 });
      (data ?? []).filter((f) => f.id).forEach((f) => files.push(dir + '/' + f.name));
    }
    if (files.length) await supabase.storage.from('allegati').remove(files);
    const { error } = await supabase.rpc('purge_class_year', { p_class: ctx.classId });
    setBusy(false);
    if (error) { setMsg('Non riuscito: ' + error.message); return; }
    setOpen(false); setWord(''); setMsg('✓ Dati dell\'anno cancellati.'); ctx.refreshClass();
  };
  return (
    <section className="card danger-card">
      <h2>Fine anno: cancella i dati</h2>
      <p className="sub">Cancella per sempre comunicazioni, risposte, eventi, avvisi, messaggi, domande, colloqui, bacheca, allegati e foto della classe. Restano bambini, famiglie e quello che sa l'assistente, per ripartire a settembre. Prima scarica la copia dei dati.</p>
      {msg && <div className="notice">{msg}</div>}
      {!open ? <button className="btn no" onClick={() => setOpen(true)}>Cancella i dati dell'anno…</button> : (
        <>
          <label className="field">Per confermare scrivi CANCELLA<input className="input" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" /></label>
          <div className="row"><button className="btn no grow" disabled={word !== 'CANCELLA' || busy} onClick={purge}>{busy ? 'Cancello…' : 'Cancella per sempre'}</button><button className="btn" onClick={() => { setOpen(false); setWord(''); }}>Annulla</button></div>
        </>
      )}
    </section>
  );
}

const ROLE_NAME: Record<string, string> = { admin: 'Supervisore', teacher: 'Maestra', rep: 'Rappresentante', parent: 'Genitore' };

// "Guarda come…": per ruolo (dati di esempio) o come una persona vera della classe (i suoi dati, sola lettura)
function LookAs({ ctx }: { ctx: Ctx }) {
  const people = usePeople(ctx, 0);
  const [q, setQ] = useState('');
  const others = people.filter((p) => p.user_id !== ctx.userId)
    .filter((p) => !q || (p.full_name + ' ' + p.email + ' ' + p.children.join(' ')).toLowerCase().includes(q.toLowerCase()));
  const order = ['admin', 'teacher', 'rep', 'parent'];
  return (
    <section className="card look-as">
      <h2>Guarda come…</h2>
      <p className="sub">Vedi l'app come la vede un ruolo o una persona. Solo per guardare: non puoi rispondere o scrivere al posto suo.</p>
      <div className="section-mini">Per ruolo (dati di esempio)</div>
      <div className="role-grid">
        {(['admin', 'teacher', 'rep', 'parent'] as Role[]).map((r) => (
          <button key={r} className="btn" onClick={() => ctx.previewAs?.({ kind: 'role', role: r })}><span className={'role-dot ' + r} />{ROLE_NAME[r]}</button>
        ))}
      </div>
      <div className="section-mini">Persone della classe ({people.length - 1})</div>
      {people.length > 8 && <input className="input" placeholder="Cerca per nome, email o bambino" value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="look-list">
        {others.map((p) => {
          const roles = [...p.roles].sort((a, b) => order.indexOf(a) - order.indexOf(b));
          return (
            <button key={p.user_id} className="look-row" onClick={() => ctx.previewAs?.({ kind: 'person', userId: p.user_id, name: p.full_name || p.email, roles: p.roles as Role[] })}>
              <span className="grow">
                <b>{p.full_name || p.email}</b>
                <span className="sub">{roles.map((r) => ROLE_NAME[r] ?? r).join(', ')}{p.children.length ? ' di ' + p.children.join(', ') : ''}</span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          );
        })}
        {others.length === 0 && <p className="sub">Nessun'altra persona nella classe.</p>}
      </div>
    </section>
  );
}
