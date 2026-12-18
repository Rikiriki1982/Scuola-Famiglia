import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Child, Ctx, Role } from '../lib/types';
import { dateTime } from '../lib/format';
import { JoinRequests } from './JoinAdmin';
import { usePeople } from './People';

const ROLE_LABEL: Record<Role, string> = { teacher: 'Maestra', rep: 'Rappresentante', parent: 'Genitore', admin: 'Supervisore' };

interface Inv { id: string; email: string; role: Role; created_by: string | null; claimed_at: string | null; created_at: string }
interface Done { id: string; email: string; parent_name: string; relation: string; child_first: string; child_last: string; status: string; decided_by: string | null; decided_at: string | null; created_at: string }

interface Row { key: string; when: string; who: string; email: string; what: string; how: string; by: string; ok: boolean }

// Pagina unica per le approvazioni: chi aspetta, chi deve ancora entrare, chi è già stato approvato o rifiutato.
export default function Approvals({ ctx }: { ctx: Ctx }) {
  const [kids, setKids] = useState<Child[]>([]);
  const [invs, setInvs] = useState<Inv[]>([]);
  const [done, setDone] = useState<Done[]>([]);
  const [ver, setVer] = useState(0);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [filter, setFilter] = useState<'all' | 'ok' | 'no'>('all');
  const people = usePeople(ctx, ver);

  const load = async () => {
    const [{ data: k }, { data: i }, { data: d }] = await Promise.all([
      supabase.from('children').select('*').eq('class_id', ctx.classId).order('first_name'),
      supabase.from('invitations').select('id, email, role, created_by, claimed_at, created_at').eq('class_id', ctx.classId).order('created_at', { ascending: false }),
      supabase.from('join_requests').select('*').eq('class_id', ctx.classId).neq('status', 'pending').order('decided_at', { ascending: false }),
    ]);
    setKids((k ?? []) as Child[]); setInvs((i ?? []) as Inv[]); setDone((d ?? []) as Done[]);
  };
  useEffect(() => { load(); }, [ctx.classId, ver]);
  const changed = () => { setVer((v) => v + 1); ctx.refreshClass(); };

  const name = (id: string | null) => (id === ctx.userId ? 'te' : id ? ctx.names.get(id) ?? '—' : '—');
  const person = (email: string) => people.find((p) => p.email.toLowerCase() === email.toLowerCase());

  // In arrivo: invitati per email che non sono ancora entrati (una riga per email)
  const waiting = useMemo(() => {
    const m = new Map<string, Inv & { roles: Role[] }>();
    invs.filter((i) => !i.claimed_at).forEach((i) => {
      const k = i.email.toLowerCase();
      const cur = m.get(k);
      if (cur) cur.roles.push(i.role); else m.set(k, { ...i, roles: [i.role] });
    });
    return [...m.values()];
  }, [invs]);

  // Storico: richieste dal link (approvate o rifiutate) + inviti per email già usati
  const history = useMemo(() => {
    const fromLink = new Set(done.filter((d) => d.status === 'approved').map((d) => d.email.toLowerCase()));
    const rows: Row[] = done.map((d) => ({
      key: 'j' + d.id, when: d.decided_at ?? d.created_at, who: d.parent_name, email: d.email,
      what: `${d.relation} di ${d.child_first} ${d.child_last}`, how: 'Link WhatsApp', by: name(d.decided_by), ok: d.status === 'approved',
    }));
    const seen = new Set<string>();
    invs.filter((i) => i.claimed_at && !fromLink.has(i.email.toLowerCase())).forEach((i) => {
      const k = i.email.toLowerCase();
      if (seen.has(k)) return; seen.add(k);
      const p = person(i.email);
      const roles = invs.filter((x) => x.email.toLowerCase() === k).map((x) => ROLE_LABEL[x.role]);
      rows.push({
        key: 'i' + i.id, when: i.claimed_at!, who: p?.full_name || i.email, email: i.email,
        what: [...new Set(roles)].join(', ') + (p?.children.length ? ' · ' + p.children.join(', ') : ''),
        how: 'Invito per email', by: name(i.created_by), ok: true,
      });
    });
    return rows.sort((a, b) => b.when.localeCompare(a.when));
  }, [done, invs, people, ctx.names]);

  const shown = history.filter((r) => filter === 'all' || (filter === 'ok' ? r.ok : !r.ok));

  const resend = async (email: string) => {
    setBusy(email); setMsg('');
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + '/?imposta-password=1' } });
    setBusy('');
    setMsg(error ? `Email a ${email} non partita (troppe email in un'ora?). Riprova più tardi.` : `Email con il codice rimandata a ${email}.`);
  };
  const cancel = async (email: string) => {
    setBusy(email);
    await supabase.from('invitations').delete().eq('class_id', ctx.classId).ilike('email', email).is('claimed_at', null);
    setBusy(''); changed();
  };

  return (
    <div className="approvals">
      <div className="ap-col">
        <JoinRequests ctx={ctx} kids={kids} onChange={changed} always />
        <section className="card">
          <h2>In arrivo ({waiting.length})</h2>
          <p className="sub">Invitati per email che non sono ancora entrati.</p>
          {msg && <div className="notice">{msg}</div>}
          {waiting.length === 0 && <p className="sub">Nessuno in attesa.</p>}
          {waiting.map((w) => (
            <div key={w.id} className="ap-row">
              <div className="grow">
                <b>{w.email}</b>
                <span className="sub">{w.roles.map((r) => ROLE_LABEL[r]).join(', ')} · invitato il {dateTime(w.created_at)} da {name(w.created_by)}</span>
              </div>
              {!ctx.readOnly && (
                <div className="row wrap">
                  <button className="btn small" disabled={busy === w.email} onClick={() => resend(w.email)}>Rimanda email</button>
                  <button className="btn small" disabled={busy === w.email} onClick={() => cancel(w.email)}>Annulla invito</button>
                </div>
              )}
            </div>
          ))}
        </section>
      </div>
      <div className="ap-col">
        <section className="card">
          <div className="between wrap">
            <h2>Già decisi ({history.length})</h2>
            <div className="row">
              {([['all', 'Tutti'], ['ok', 'Approvati'], ['no', 'Rifiutati']] as const).map(([k, l]) => (
                <button key={k} className={'chip-btn' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
              ))}
            </div>
          </div>
          {shown.length === 0 && <p className="sub">Niente da mostrare.</p>}
          {shown.map((r) => (
            <div key={r.key} className="ap-row">
              <span className={'ap-dot ' + (r.ok ? 'ok' : 'no')} aria-hidden="true">{r.ok ? '✓' : '✕'}</span>
              <div className="grow">
                <div className="ap-head"><b>{r.who}</b><span className={'role-badge ' + (r.ok ? 'ap-ok' : 'ap-no')}>{r.ok ? 'Approvato' : 'Rifiutato'}</span></div>
                <span className="sub">{r.what}</span>
                <span className="sub">{r.email !== r.who ? r.email + ' · ' : ''}{r.how} · {dateTime(r.when)} · da {r.by}</span>
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
