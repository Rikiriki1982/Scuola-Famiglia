import { useState } from 'react';
import { supabase } from '../lib/supabase';
import Privacy from './Privacy';
import InstallHint from '../InstallHint';

export const NEEDS_PASSWORD = 'needsPassword';

type Mode = 'login' | 'email' | 'code';

export default function Login() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [privacy, setPrivacy] = useState(false);

  const go = (m: Mode) => { setMode(m); setError(''); };

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(/invalid/i.test(error.message)
      ? 'Email o password non corretti. Se non hai ancora una password, usa "Primo accesso o password dimenticata".'
      : 'Accesso non riuscito. Riprova tra poco.');
  };

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + '/?imposta-password=1' } });
    setBusy(false);
    if (error) setError(/invitat|403|not allowed|signups/i.test(error.message)
      ? 'Questo indirizzo non è stato invitato. Chiedi alla maestra o alla scuola di invitarti, poi riprova.'
      : /rate|seconds|too many/i.test(error.message)
        ? 'Hai chiesto troppi codici di seguito. Aspetta qualche minuto e riprova.'
        : 'Non è stato possibile inviare il codice. Riprova tra qualche minuto.');
    else go('code');
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    localStorage.setItem(NEEDS_PASSWORD, '1');
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.replace(/\D/g, ''), type: 'email' });
    setBusy(false);
    if (error) { localStorage.removeItem(NEEDS_PASSWORD); setError('Codice non valido o scaduto. Controlla le cifre o chiedine uno nuovo.'); }
  };

  return (
    <div className="login">
      <div className="login-head">
        <img src="/img/logo-carta.webp" alt="" width={150} height={113} />
        <div className="wordmark">Classe</div>
        <p>Scuola e famiglie, più vicini.</p>
      </div>
      <div className="login-sheet">
      <div className="main">

        {mode === 'login' && (
          <form className="card" onSubmit={login}>
            <label className="field">Email<input className="input" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="field">Password<input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            {error && <div className="error">{error}</div>}
            <button className="btn primary big" disabled={busy}>{busy ? 'Accesso…' : 'Entra ➜'}</button>
            <button type="button" className="btn link" style={{ alignSelf: 'center' }} onClick={() => go('email')}>Primo accesso o password dimenticata?</button>
          </form>
        )}

        {mode === 'email' && (
          <form className="card" onSubmit={sendCode}>
            <h2>Ricevi un codice</h2>
            <p className="sub">Scrivi l'email con cui la scuola ti ha invitato. Ti mandiamo un codice: poi scegli la tua password.</p>
            <label className="field">Email<input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            {error && <div className="error">{error}</div>}
            <button className="btn primary big" disabled={busy}>{busy ? 'Invio…' : 'Mandami il codice'}</button>
            <button type="button" className="btn link" style={{ alignSelf: 'center' }} onClick={() => go('login')}>← Torna all'accesso</button>
          </form>
        )}

        {mode === 'code' && (
          <form className="card" onSubmit={verify}>
            <h2>Controlla la posta</h2>
            <p className="sub">Abbiamo scritto a <b>{email}</b>. Se nella mail c'è un <b>codice</b>, scrivilo qui. Se c'è un <b>link</b>, aprilo: ti porta a scegliere la password. Non arriva? Guarda nella cartella spam e aspetta un paio di minuti.</p>
            <input className="input code" inputMode="numeric" autoComplete="one-time-code" aria-label="Codice" required
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="123456" />
            {error && <div className="error">{error}</div>}
            <button className="btn primary big" disabled={busy || code.length < 6}>{busy ? 'Controllo…' : 'Continua'}</button>
            <button type="button" className="btn link" style={{ alignSelf: 'center' }} onClick={() => { setCode(''); go('email'); }}>Mandami un altro codice</button>
          </form>
        )}

        <InstallHint />
        <button type="button" className="btn link" style={{ alignSelf: 'center' }} onClick={() => setPrivacy(true)}>Informativa privacy</button>
      </div>
      </div>
      <div className="login-scene" aria-hidden="true"><span className="login-sun" /><img className="login-kids" src="/img/bambini-carta.webp" alt="" width={779} height={900} /></div>
      {privacy && <Privacy onClose={() => setPrivacy(false)} />}
    </div>
  );
}

export function SetPassword({ onDone, title = 'Scegli la tua password' }: { onDone: () => void; title?: string }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) { setError('Almeno 8 caratteri.'); return; }
    if (pw !== pw2) { setError('Le due password non sono uguali.'); return; }
    setBusy(true); setError('');
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setError(/same|different/i.test(error.message) ? 'È uguale a quella di prima: scegline una diversa.' : /weak|short/i.test(error.message) ? 'Password troppo semplice: usa almeno 8 caratteri, con lettere e numeri.' : 'Non salvata, riprova.');
    else { localStorage.removeItem(NEEDS_PASSWORD); onDone(); }
  };

  return (
    <form className="card" onSubmit={save}>
      <h2>{title}</h2>
      <p className="sub">Almeno 8 caratteri. La userai per entrare dall'app sul telefono.</p>
      <input type="email" autoComplete="username" hidden readOnly />
      <label className="field">Nuova password<input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <label className="field">Ripeti la password<input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
      {error && <div className="error">{error}</div>}
      <button className="btn primary big" disabled={busy}>{busy ? 'Salvo…' : 'Salva la password'}</button>
    </form>
  );
}
