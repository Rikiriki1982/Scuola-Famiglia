import { useState } from 'react';
import type { Role } from '../lib/types';
import { SetPassword } from './Login';
import Help from './Help';
import { Icon, type IconName } from '../Icon';

type Step = [IconName, string, string];

const COMMON: Step[] = [
  ['lock', 'Come si entra', "Con email e password. La prima volta, o se dimentichi la password, tocca \"Primo accesso o password dimenticata\": ti arriva un codice via email e scegli la password. Poi resti collegato."],
  ['phone', 'App sul telefono', "Android: tocca \"Installa\". iPhone: in Safari tocca Condividi e poi \"Aggiungi alla schermata Home\"."],
  ['calendar', 'Calendario', 'Gite, feste e riunioni entrano da sole nel calendario della classe. Se un evento viene annullato, lo vedi barrato.'],
];

const GUIDES: Record<Role, { title: string; intro: string; steps: Step[] }> = {
  teacher: {
    title: 'Guida per la maestra',
    intro: 'Con questa app comunichi con le famiglie senza gruppi WhatsApp.',
    steps: [
      ['pen', 'Premi "Cosa vuoi comunicare?"', 'Scrivi o incolla il messaggio, e se vuoi allega un PDF. Premi Avanti.'],
      ['eye', 'Controlla la proposta', "L'app capisce il tipo di messaggio e a chi mandarlo: gita, presenza, sondaggio, avviso, informazioni private oppure il rappresentante. Se non è giusto, tocca un'altra scelta."],
      ['send', 'Invia', 'Le famiglie lo vedono subito. Alla scadenza la richiesta si chiude da sola e vedi chi non ha risposto.'],
      ['lock', 'Informazioni private', 'Allergie, salute e dati personali vanno come "Raccolta informazioni privata": le risposte le vedi solo tu. Non allegare PDF con dati personali o sanitari: un allegato lo leggono tutte le famiglie.'],
      ['chat', 'Rappresentante', 'Per cose da organizzare tra genitori (regali, collette) scrivi al rappresentante: lui gira l\'avviso alla classe.'],
      ['star', 'Istruisci l\'assistente', "Nella scheda Assistente premi \"Istruisci\" e scrivi quello che i genitori chiedono spesso: orari, cosa portare, mensa. Se una cosa cambia, scrivila di nuovo: l'app ti chiede se aggiornare quella vecchia."],
      ['help', 'Domande dei genitori', "L'assistente risponde da solo con quello che gli hai insegnato. Le domande che non sa gestire arrivano a te in \"Domande dei genitori\"."],
      ...COMMON,
    ],
  },
  admin: {
    title: 'Guida per il supervisore',
    intro: 'Il supervisore decide chi entra nella classe.',
    steps: [
      ['users', 'Invita le maestre', 'Da Supervisione scrivi l\'email della maestra: solo chi è invitato può entrare. Poi mandale l\'indirizzo dell\'app.'],
      ['eye', 'Controlla i primi accessi', 'Vedi chi è entrato, quando, e quante comunicazioni ha inviato.'],
      ['user', 'Passaggio di consegne', 'Invita la nuova persona come supervisore. Quando è entrata, premi "Lascia il ruolo di supervisore".'],
      ...COMMON,
    ],
  },
  rep: {
    title: 'Guida per il rappresentante',
    intro: 'Sei il ponte tra le maestre e i genitori.',
    steps: [
      ['chat', 'Chat con le maestre', 'Le maestre ti scrivono nella scheda Maestre. Le famiglie non la vedono.'],
      ['mega', 'Gira gli avvisi', 'Sotto ogni messaggio della maestra c\'è "Gira ai genitori come avviso". Oppure scrivi un avviso dalla scheda Avvisi.'],
      ['check', 'Prese visione', 'Vedi quante famiglie hanno letto ogni avviso. Non ci sono risposte pubbliche: niente catene di messaggi.'],
      ...COMMON,
    ],
  },
  parent: {
    title: 'Guida per i genitori',
    intro: 'Qui trovi tutto quello che riguarda la classe di tuo figlio.',
    steps: [
      ['check', 'Richieste', 'Gite, presenze e sondaggi: rispondi con un tocco. Puoi cambiare risposta finché la richiesta è aperta.'],
      ['eye', 'Cosa vedono gli altri', 'Per gite, presenze e sondaggi le altre famiglie vedono la tua risposta. Le informazioni private (allergie, salute) le vede solo la maestra.'],
      ['star', 'Assistente', "Fai una domanda: l'assistente risponde con le informazioni della scuola. Se la risposta non basta, premi \"Non mi basta\" e la domanda va alla maestra."],
      ['mega', 'Avvisi', 'Il rappresentante pubblica gli avvisi della classe. Premi "Presa visione" quando li hai letti.'],
      ...COMMON,
    ],
  },
};

export function guideRole(roles: Set<Role>): Role {
  if (roles.has('admin') && !roles.has('teacher')) return 'admin';
  if (roles.has('teacher')) return 'teacher';
  if (roles.has('rep')) return 'rep';
  return 'parent';
}

export default function Guide({ roles, email, onClose, onPrivacy, tabs = [], onGo }: { roles: Set<Role>; email?: string; onClose: () => void; onPrivacy: () => void; tabs?: string[]; onGo?: (tab: string) => void }) {
  const [pw, setPw] = useState<'' | 'open' | 'done'>('');
  const list: Role[] = (['teacher', 'admin', 'rep', 'parent'] as Role[]).filter((r) => roles.has(r));
  if (!list.length) list.push('parent');
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Come funziona">
      <div className="sheet-inner">
        <div className="between"><h1>Come funziona</h1><button className="btn" onClick={onClose}>Chiudi</button></div>
        {onGo && <Help roles={roles} tabs={tabs} onGo={onGo} />}
        {list.map((r) => {
          const g = GUIDES[r];
          return (
            <section key={r} className="card">
              <h2>{g.title}</h2>
              <p className="sub">{g.intro}</p>
              <ol className="steps">
                {g.steps.map(([icon, t, d]) => (
                  <li key={t}><span className="step-icon" aria-hidden="true"><Icon name={icon} size={20} /></span><div><b>{t}</b><div className="sub">{d}</div></div></li>
                ))}
              </ol>
            </section>
          );
        })}
        <section className="card">
          <h2>Il mio account</h2>
          {email && <p className="sub">Sei entrato come <b>{email}</b>.</p>}
          {pw === 'open' ? <SetPassword title="Cambia password" onDone={() => setPw('done')} />
            : pw === 'done' ? <div className="notice">✓ Password cambiata.</div>
            : <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => setPw('open')}>Cambia password</button>}
        </section>
        <button className="btn link" style={{ alignSelf: 'center' }} onClick={onPrivacy}>Leggi l'informativa privacy</button>
      </div>
    </div>
  );
}
