import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Child, Ctx } from '../lib/types';

export interface Person { user_id: string; email: string; full_name: string; roles: string[]; children: string[]; last_access: string | null; perms?: string[] }
const ROLE: Record<string, [string, string]> = { teacher: ['Maestra', 'teacher'], admin: ['Supervisore', 'admin'], rep: ['Rappresentante', 'rep'], parent: ['Genitore', 'parent'] };
const when = (s: string | null) => (s ? new Date(s).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : 'mai');

export function usePeople(ctx: Ctx, version: number) {
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    supabase.rpc('class_people', { p_class: ctx.classId }).then(({ data }) => setPeople((data ?? []) as Person[]));
  }, [ctx.classId, version]);
  return people;
}

// Conferma dentro la riga: niente finestre del browser
function Confirm({ text, onYes, onNo, busy }: { text: string; onYes: () => void; onNo: () => void; busy: boolean }) {
  return (
    <div className="confirm-row" role="alert">
      <span>{text}</span>
      <button className="btn danger" disabled={busy} onClick={onYes}>{busy ? 'Un momento…' : 'Sì, conferma'}</button>
      <button className="btn" disabled={busy} onClick={onNo}>Annulla</button>
    </div>
  );
}

export function ChildrenTable({ ctx, kids, people, onChange }: { ctx: Ctx; kids: Child[]; people: Person[]; onChange: () => void }) {
  const [last, setLast] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    supabase.from('child_private').select('*').then(({ data }) => setLast(Object.fromEntries((data ?? []).map((r: any) => [r.child_id, r.last_name]))));
  }, [kids.length]);
  const label = (k: Child) => `${k.first_name} ${k.last_initial}`.trim();
  const parentsOf = (k: Child) => people.filter((p) => p.children.includes(label(k)) && (p.roles.includes('parent') || p.roles.includes('rep')));

  const remove = async (k: Child) => {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('remove_child', { p_child: k.id });
    setBusy(false); setAsk('');
    if (error) setErr('Non sono riuscito a eliminarlo. Riprova.'); else onChange();
  };

  return (
    <section className="card">
      <h2>Bambini ({kids.length})</h2>
      {err && <div className="error">{err}</div>}
      {!kids.length && <p className="sub">Ancora nessun bambino. Arrivano quando approvi le richieste dal link di invito.</p>}
      <div className="ptable">
        {kids.map((k) => (
          <div key={k.id} className="prow">
            <div className="pmain">
              <b>{k.first_name} {last[k.id] ?? k.last_initial}</b>
              <span className="sub">{parentsOf(k).map((p) => p.full_name || p.email).join(', ') || 'nessun genitore ancora entrato'}</span>
            </div>
            {!ctx.readOnly && ask !== k.id && <button className="btn small" onClick={() => setAsk(k.id)}>Elimina</button>}
            {ask === k.id && (
              <Confirm busy={busy} onNo={() => setAsk('')} onYes={() => remove(k)}
                text={`Elimino ${k.first_name} ${last[k.id] ?? k.last_initial} con le sue risposte e i suoi avvisi? Non si può annullare.`} />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function PeopleTable({ ctx, people, isAdmin, onChange }: { ctx: Ctx; people: Person[]; isAdmin: boolean; onChange: () => void }) {
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const remove = async (p: Person) => {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('remove_member', { p_class: ctx.classId, p_user: p.user_id });
    setBusy(false); setAsk('');
    if (error) setErr(/unico supervisore/.test(error.message) ? 'È l\'unico supervisore: prima nominane un altro.' : 'Non è stato possibile toglierlo.');
    else onChange();
  };
  const rep = async (p: Person, on: boolean) => {
    const { error } = await supabase.rpc('set_rep', { p_class: ctx.classId, p_user: p.user_id, p_on: on });
    if (error) setErr('Non è stato possibile cambiare il rappresentante.'); else onChange();
  };

  const grant = async (p: Person, on: boolean) => {
    const { error } = await supabase.rpc('set_grant', { p_class: ctx.classId, p_user: p.user_id, p_perm: 'teach', p_on: on });
    if (error) setErr('Non è stato possibile cambiare il permesso.'); else onChange();
  };

  return (
    <section className="card">
      <h2>Persone nella classe ({people.length})</h2>
      {err && <div className="error">{err}</div>}
      <div className="ptable">
        {people.map((p) => {
          const staff = p.roles.includes('teacher') || p.roles.includes('admin');
          const me = p.user_id === ctx.userId;
          const canRemove = !ctx.readOnly && !me && (!staff || isAdmin);
          return (
            <div key={p.user_id} className="prow">
              <div className="pmain">
                <b>{p.full_name || p.email}{me ? ' (tu)' : ''}</b>
                <span className="sub">{p.full_name ? p.email + ' · ' : ''}{p.children.length ? p.children.join(', ') + ' · ' : ''}ultimo accesso {when(p.last_access)}</span>
                <span className="role-list">{p.roles.map((r) => <span key={r} className={'role-badge ' + (ROLE[r]?.[1] ?? '')}>{ROLE[r]?.[0] ?? r}</span>)}</span>
              </div>
              {!staff && (
                <label className={'perm-toggle' + (isAdmin && !ctx.readOnly ? '' : ' off')}>
                  <input type="checkbox" checked={!!p.perms?.includes('teach')} disabled={!isAdmin || !!ctx.readOnly}
                    onChange={(e) => grant(p, e.target.checked)} />
                  <span className="switch" aria-hidden="true" />
                  <span>Può istruire l'assistente</span>
                </label>
              )}
              {ask !== p.user_id && !ctx.readOnly && (
                <div className="pactions">
                  {p.roles.includes('parent') && (p.roles.includes('rep')
                    ? <button className="btn small" onClick={() => rep(p, false)}>Togli rappresentante</button>
                    : <button className="btn small" onClick={() => rep(p, true)}>Nomina rappresentante</button>)}
                  {canRemove && <button className="btn small" onClick={() => setAsk(p.user_id)}>Togli dalla classe</button>}
                </div>
              )}
              {ask === p.user_id && (
                <Confirm busy={busy} onNo={() => setAsk('')} onYes={() => remove(p)}
                  text={`Tolgo ${p.full_name || p.email} dalla classe? Non potrà più entrare. Le risposte già date restano.`} />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
