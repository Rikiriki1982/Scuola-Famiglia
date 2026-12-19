import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from '../Icon';
import Privacy from './Privacy';
import InstallHint from '../InstallHint';

const ERR: Record<string, string> = {
  link_scaduto: 'Questo link non è più valido. Chiedi alla maestra o al rappresentante quello nuovo.',
  consenso: 'Per continuare devi leggere e accettare l\'informativa privacy.',
  email: 'Controlla l\'email: sembra scritta male.',
  dati: 'Controlla i dati: servono il tuo nome, nome e cognome del bambino.',
  troppe: 'Hai già mandato diverse richieste. Aspetta che la maestra le guardi.',
};

export default function Join({ token, onDone }: { token: string; onDone: () => void }) {
  const [info, setInfo] = useState<{ class_name: string; school_name: string } | null | undefined>(undefined);
  const [email, setEmail] = useState('');
  const [parent, setParent] = useState('');
  const [relation, setRelation] = useState('mamma');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [consent, setConsent] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    supabase.rpc('join_info', { p_token: token }).then(({ data }) => setInfo((data as typeof info) ?? null));
  }, [token]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const { data, error } = await supabase.rpc('request_join', {
      p_token: token, p_email: email, p_parent_name: parent, p_relation: relation,
      p_child_first: first, p_child_last: last, p_consent: consent,
    });
    setBusy(false);
    if (error) setError('Non è stato possibile mandare la richiesta. Riprova tra poco.');
    else if (data !== 'ok') setError(ERR[data as string] ?? 'Richiesta non valida.');
    else setSent(true);
  };

  return (
    <div className="login scroll">
      <div className="login-hero">
        <div className="paper-hills" aria-hidden="true"><i className="sun" /><i className="cloud" /><i className="h1" /><i className="h2" /></div>
        <img className="login-logo" src="/img/logo-classe-v2.webp" alt="Classe" width={520} height={475} />
        <p className="login-tag">Scuola e famiglie, più vicini.</p>
      </div>
      <div className="login-body">
        {info === undefined && <p className="lsub">Un momento…</p>}
        {info === null && (
          <>
            <h3>Link non valido</h3>
            <p className="lsub">{ERR.link_scaduto}</p>
            <button className="btn-cta btn-block" onClick={onDone}>Vai all'accesso</button>
          </>
        )}
        {info && !sent && (
          <form onSubmit={send}>
            <h3>Entra in {info.class_name}</h3>
            <p className="lsub">{info.school_name}. Compila e invia. La maestra controlla e ti approva: solo dopo ricevi l'email per entrare.</p>
            <div className="lfield">
              <label htmlFor="j-email">La tua email</label>
              <div className="input-wrap"><span className="iic"><Icon name="mail" size={20} /></span>
                <input id="j-email" type="email" required autoComplete="email" placeholder="nome@esempio.it" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>
            <div className="lfield">
              <label htmlFor="j-parent">Il tuo nome e cognome</label>
              <input id="j-parent" className="input" required minLength={2} maxLength={80} autoComplete="name" value={parent} onChange={(e) => setParent(e.target.value)} />
            </div>
            <div className="lfield">
              <label>Sei</label>
              <div className="row wrap">
                {['mamma', 'papà', 'altro'].map((r) => (
                  <button type="button" key={r} className={'chip-btn' + (relation === r ? ' on' : '')} aria-pressed={relation === r} onClick={() => setRelation(r)}>
                    {r === 'altro' ? 'Altro tutore' : r[0].toUpperCase() + r.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid2">
              <div className="lfield">
                <label htmlFor="j-first">Nome del bambino</label>
                <input id="j-first" className="input" required minLength={2} maxLength={40} value={first} onChange={(e) => setFirst(e.target.value)} />
              </div>
              <div className="lfield">
                <label htmlFor="j-last">Cognome</label>
                <input id="j-last" className="input" required minLength={2} maxLength={60} value={last} onChange={(e) => setLast(e.target.value)} />
              </div>
            </div>
            <p className="sub" style={{ marginTop: -4 }}>Il cognome lo vedono solo le maestre. Gli altri genitori vedono "{first || 'Nome'} {last ? last[0].toUpperCase() + '.' : 'R.'}".</p>
            <label className="consent">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>Ho letto l'<button type="button" className="llink" onClick={() => setPrivacy(true)}>informativa privacy</button> e accetto.</span>
            </label>
            {error && <div className="error" style={{ marginBottom: 12 }}>{error}</div>}
            <button className="btn-cta btn-block" disabled={busy || !consent}>{busy ? 'Invio…' : 'Manda la richiesta'} <Icon name="send" size={20} /></button>
            <p className="login-alt">Hai già un account? <button type="button" className="llink" onClick={onDone}>Accedi</button></p>
          </form>
        )}
        {info && sent && (
          <>
            <h3>Richiesta inviata 🎉</h3>
            <p className="lsub">Ora la richiesta deve essere <b>approvata dalla maestra</b>: l'email non arriva subito, ma solo dopo l'approvazione. La riceverai a <b>{email}</b>: apri il link nella mail e scegli la tua password. Se non la trovi, guarda nello spam.</p>
            <div className="install-steps">
              <h4>📲 Intanto metti l'app sul telefono</h4>
              <InstallHint />
              <p><b>Android</b>: in Chrome tocca il menu <b>⋮</b> in alto a destra e poi <b>Installa app</b> (o <b>Aggiungi a schermata Home</b>).</p>
              <p><b>iPhone</b>: apri questa pagina con <b>Safari</b>, tocca <b>Condividi</b> ⬆️ e poi <b>Aggiungi alla schermata Home</b>.</p>
              <p>Quando arriva l'email e hai scelto la password, apri l'app dall'icona e accetta le notifiche.</p>
            </div>
            <p className="lsub">Hai un altro figlio nella stessa classe? Manda un'altra richiesta con la stessa email.</p>
            <button className="btn btn-block" onClick={() => { setSent(false); setFirst(''); setLast(''); }}>Altro figlio</button>
          </>
        )}
      </div>
      {privacy && <Privacy onClose={() => setPrivacy(false)} />}
    </div>
  );
}
