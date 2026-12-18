import { useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Ctx } from '../lib/types';

// Primo accesso di un genitore invitato per email: dice come si chiama il figlio.
export default function ClaimChild({ ctx }: { ctx: Ctx }) {
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState<string[]>([]);
  const [more, setMore] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg('');
    const { data, error } = await supabase.rpc('claim_child', { p_class: ctx.classId, p_first: first, p_last: last });
    setBusy(false);
    if (error) { setMsg('Non sono riuscito a salvare. Riprova tra poco.'); return; }
    if (data === 'dati') { setMsg('Scrivi nome e cognome per intero.'); return; }
    if (data === 'troppi') { setMsg('Hai già collegato molti bambini: per altri chiedi alla maestra.'); return; }
    setDone((d) => [...d, data as string]); setFirst(''); setLast(''); setMore(false);
  };

  return (
    <form className="card claim" onSubmit={save}>
      <h2>{done.length ? 'Fatto!' : 'Come si chiama tuo figlio?'}</h2>
      {done.length === 0 && <p className="sub">Scrivi nome e cognome del bambino o della bambina che frequenta la classe {ctx.className}. Il cognome lo vede solo la maestra.</p>}
      {done.map((d) => <div key={d} className="notice">Sei collegato a <b>{d}</b>.</div>)}
      {(done.length === 0 || more) && (
        <>
          <div className="grid2">
            <label className="field">Nome<input className="input" required autoComplete="off" value={first} onChange={(e) => setFirst(e.target.value)} placeholder="Es. Giulia" /></label>
            <label className="field">Cognome<input className="input" required autoComplete="off" value={last} onChange={(e) => setLast(e.target.value)} placeholder="Es. Bianchi" /></label>
          </div>
          {msg && <div className="notice warn">{msg}</div>}
          <button className="btn primary btn-block" disabled={busy}>{busy ? 'Salvo…' : 'Conferma'}</button>
        </>
      )}
      {done.length > 0 && !more && (
        <div className="row wrap" style={{ marginTop: 12 }}>
          <button type="button" className="btn primary" onClick={() => ctx.refreshClass()}>Vai all'app</button>
          <button type="button" className="btn" onClick={() => setMore(true)}>Ho un altro figlio</button>
        </div>
      )}
    </form>
  );
}
