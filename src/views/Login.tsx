import { useState } from 'react';
import { supabase, setRemember } from '../lib/supabase';
import Privacy from './Privacy';
import InstallHint from '../InstallHint';
import { Icon } from '../Icon';

export const NEEDS_PASSWORD = 'needsPassword';

type Mode = 'login' | 'first' | 'reset' | 'code';

const TEXT = {
  first: { title: 'Primo accesso', sub: 'Scrivi l\'email con cui la scuola ti ha invitato. Ti mandiamo un codice: poi scegli la tua password.' },
  reset: { title: 'Password dimenticata', sub: 'Scrivi la tua email. Ti mandiamo un codice per entrare e scegliere una nuova password.' },
};

export default function Login() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [show, setShow] = useState(false);
  const [why, setWhy] = useState<'first' | 'reset'>('first');
  const [remember, setRem] = useState(() => localStorage.getItem('restaCollegato') !== '0');

  const go = (m: Mode) => { setMode(m); setError(''); if (m === 'first' || m === 'reset') setWhy(m); };

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    setRemember(remember);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(/invalid/i.test(error.message)
      ? 'Email o password non corretti. Se non hai ancora una password, usa "Ricevi il codice per entrare".'
      : 'Accesso non riuscito. Riprova tra poco.');
  };

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: window.location.origin + '/?imposta-password=1' } });
    setBusy(false);
    if (error) setError(/invitat|403|not allowed|signups/i.test(error.message)
      ? 'Non sei ancora iscritto. Chiedi l\'invito al rappresentante di classe o alla maestra.'
      : /rate|seconds|too many/i.test(error.message)
        ? 'Hai chiesto troppi codici di seguito. Aspetta qualche minuto e riprova.'
        : 'Non è stato possibile inviare il codice. Riprova tra qualche minuto.');
    else go('code');
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    localStorage.setItem(NEEDS_PASSWORD, '1');
    setRemember(remember);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.replace(/\D/g, ''), type: 'email' });
    setBusy(false);
    if (error) { localStorage.removeItem(NEEDS_PASSWORD); setError('Codice non valido o scaduto. Controlla le cifre o chiedine uno nuovo.'); }
  };

  return (
    <div className="login scroll">
      <div className="login-hero">
        <div className="paper-hills" aria-hidden="true"><i className="sun" /><i className="cloud" /><i className="h1" /><i className="h2" /></div>
        <img className="login-logo" src="/img/logo-classe.webp" alt="Classe" width={520} height={475} />
        <p className="login-tag">Scuola e famiglie, più vicini.</p>
      </div>
      <div className="login-body">
        {mode === 'login' && (
          <>
            <h3>Bentornati</h3>
            <p className="lsub">Accedi per restare in contatto<br />con la scuola del tuo bambino.</p>
            <form onSubmit={login}>
              <div className="lfield">
                <label htmlFor="email">Email</label>
                <div className="input-wrap"><span className="iic"><Icon name="mail" size={20} /></span>
                  <input id="email" type="email" required autoComplete="username" placeholder="nome@esempio.it" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              </div>
              <div className="lfield">
                <label htmlFor="password">Password</label>
                <div className="input-wrap"><span className="iic"><Icon name="lock" size={20} /></span>
                  <input id="password" type={show ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" className="eye-btn" aria-label={show ? 'Nascondi la password' : 'Mostra la password'} onClick={() => setShow(!show)}><Icon name={show ? 'eyeOff' : 'eye'} size={21} /></button>
                </div>
              </div>
              <div className="login-row">
                <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRem(e.target.checked)} /> Resta collegato</label>
                <button type="button" className="llink" onClick={() => go('reset')}>Password dimenticata?</button>
              </div>
              {error && <div className="error" style={{ marginBottom: 12 }}>{error}</div>}
              <button className="btn-cta btn-block" disabled={busy}>{busy ? 'Accesso…' : 'Accedi'} <Icon name="send" size={20} /></button>
            </form>
            <p className="login-alt">Primo accesso?<br /><button type="button" className="llink" onClick={() => go('first')}>Ricevi il codice per entrare</button></p>
          </>
        )}

        {(mode === 'first' || mode === 'reset') && (
          <form onSubmit={sendCode}>
            <h3>{TEXT[mode].title}</h3>
            <p className="lsub">{TEXT[mode].sub}</p>
            <div className="lfield">
              <label htmlFor="email2">Email</label>
              <div className="input-wrap"><span className="iic"><Icon name="mail" size={20} /></span>
                <input id="email2" type="email" required autoComplete="email" placeholder="nome@esempio.it" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>
            {error && <div className="error" style={{ marginBottom: 12 }}>{error}</div>}
            <button className="btn-cta btn-block" disabled={busy}>{busy ? 'Invio…' : 'Mandami il codice'}</button>
            <p className="login-alt"><button type="button" className="llink" onClick={() => go('login')}>← Torna all'accesso</button></p>
          </form>
        )}

        {mode === 'code' && (
          <form onSubmit={verify}>
            <h3>{why === 'first' ? 'Primo accesso: controlla la posta' : 'Nuova password: controlla la posta'}</h3>
            <p className="lsub">Abbiamo scritto a <b>{email}</b>. Se nella mail c'è un <b>codice</b>, scrivilo qui. Se c'è un <b>link</b>, aprilo: ti porta a scegliere {why === 'first' ? 'la tua password' : 'una nuova password'}. Non arriva? Guarda nello spam e aspetta un paio di minuti.</p>
            <div className="lfield"><div className="input-wrap"><span className="iic"><Icon name="lock" size={20} /></span>
              <input className="code" inputMode="numeric" autoComplete="one-time-code" aria-label="Codice" required
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="123456" />
            </div></div>
            {error && <div className="error" style={{ marginBottom: 12 }}>{error}</div>}
            <button className="btn-cta btn-block" disabled={busy || code.length < 6}>{busy ? 'Controllo…' : 'Continua'}</button>
            <p className="login-alt"><button type="button" className="llink" onClick={() => { setCode(''); go(why); }}>Mandami un altro codice</button></p>
          </form>
        )}

        <InstallHint />
        <p className="login-alt" style={{ marginTop: 8 }}><button type="button" className="llink muted" onClick={() => setPrivacy(true)}>Informativa privacy</button></p>
      </div>
      <div className="login-kids-wrap" aria-hidden="true"><i className="hill-a" /><i className="hill-b" /><img src="/img/bambini-carta.webp" alt="" width={642} height={760} /></div>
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
    if (await leaked(pw)) { setBusy(false); setError('Questa password è comparsa in furti di dati su internet: scegline un\'altra.'); return; }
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

// Controlla se la password è nell'elenco pubblico delle password rubate (Have I Been Pwned).
// Al servizio vanno solo i primi 5 caratteri dell'impronta SHA-1: la password non esce mai dal telefono.
async function leaked(pw: string): Promise<boolean> {
  try {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw)))]
      .map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' } });
    if (!r.ok) return false;
    return (await r.text()).split('\n').some((l) => { const [suf, n] = l.trim().split(':'); return suf === hash.slice(5) && Number(n) > 0; });
  } catch { return false; }
}
