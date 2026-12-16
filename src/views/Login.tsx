import { useState } from 'react';
import { supabase } from '../lib/supabase';
import Privacy from './Privacy';

export default function Login() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [privacy, setPrivacy] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setError(/invitat|403|not allowed|signups/i.test(error.message)
      ? 'Questo indirizzo non è stato invitato. Chiedi alla maestra o alla scuola di invitarti, poi riprova.'
      : 'Non è stato possibile inviare il link. Riprova tra qualche minuto.');
    else setSent(true);
  };

  return (
    <div className="app"><div className="main" style={{ paddingTop: 48 }}>
      <h1>Comunicazioni di classe</h1>
      <p className="sub">Richieste, calendario e avvisi della classe, senza gruppi WhatsApp.</p>
      {sent ? (
        <div className="card">
          <h2>Controlla la posta</h2>
          <p>Ti abbiamo mandato un link per entrare all'indirizzo <b>{email}</b>. Aprilo da questo dispositivo.</p>
          <p className="sub">Non arriva? Guarda nella cartella spam e aspetta un paio di minuti. Non serve nessuna password.</p>
          <button className="btn link" onClick={() => setSent(false)}>Usa un altro indirizzo</button>
        </div>
      ) : (
        <form className="card" onSubmit={send}>
          <label className="field">Email
            <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {error && <div className="error">{error}</div>}
          <button className="btn primary" disabled={busy}>Ricevi il link per entrare</button>
          <p className="sub">Niente password: ricevi un link via email ogni volta che entri da un nuovo dispositivo. Usa l'indirizzo con cui la scuola ti ha invitato.</p>
          <button type="button" className="btn link" style={{ alignSelf: 'flex-start' }} onClick={() => setPrivacy(true)}>Informativa privacy</button>
        </form>
      )}
    </div>
    {privacy && <Privacy onClose={() => setPrivacy(false)} />}
    </div>
  );
}
