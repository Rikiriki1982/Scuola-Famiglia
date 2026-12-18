import { chat, json, SUPABASE_KEY, SUPABASE_URL, tokenOf, type Env } from '../_lib/common';

// Manuale dell'app: l'assistente "Come si fa…?" risponde solo da qui. Nessun dato delle famiglie.
const MANUALE: Record<string, string> = {
  maestra: `
[manage] Home della maestra: pulsante "Cosa vuoi comunicare?": scrivi, detta (microfono) o incolla il messaggio, puoi allegare un PDF, premi Avanti. L'app propone il tipo (gita con autorizzazione, presenza, sondaggio, raccolta informazioni privata, avviso, messaggio al rappresentante): se non è giusto tocca un'altra scelta, poi Invia. Scorciatoie rapide: Avviso, Gita, Presenze, Sondaggio.
[manage] Le richieste si chiudono da sole alla scadenza. 24 ore prima l'app ricorda la richiesta solo a chi non ha risposto. In "Richieste inviate" vedi chi ha risposto e chi no.
[manage] "Avvisi dalle famiglie": assenze, uscite anticipate, ritiro da parte di un'altra persona, richieste di colloquio mandate dai genitori. Premi "Visto" quando li hai letti.
[calendar] Calendario: gite, feste e riunioni entrano da sole. Colloqui: nel Calendario apri gli orari (giorno, dalle, alle, durata, luogo); i genitori prenotano un orario libero; ti arriva una notifica. "Togli" cancella un orario.
[questions] Assistente della maestra: "Istruisci" per insegnare all'assistente cosa rispondere ai genitori. Tre modi: Scrivi (anche dettando con il microfono), Carica un PDF, Fai una foto (di un avviso o del diario). Se una cosa cambia, scrivila di nuovo: l'app chiede se aggiornare la scheda vecchia.
[questions] "Domande dei genitori": le domande a cui l'assistente non sa rispondere arrivano qui. Rispondi come Singola (solo a chi ha chiesto) o Collettiva (la vedono tutte le famiglie senza il nome di chi ha chiesto). "Aggiungi alle istruzioni" la insegna all'assistente.
[staff] Messaggi: chat privata tra maestre e rappresentante. Le famiglie non la vedono. Il rappresentante può girare il messaggio ai genitori come avviso.
[news] Avvisi: gli avvisi della classe con le prese visione. "Bacheca genitori": oggetti persi e ritrovati, passaggi, scambi, anche con foto; spariscono dopo 14 giorni; maestre e rappresentante possono togliere un messaggio.
[class] Famiglie (pulsante persone in alto a destra): "Link di invito per i genitori": Crea link di invito, poi "Condividi su WhatsApp" o Copia messaggio; dura 7 giorni, si può disattivare. "Richieste di accesso": per ogni genitore scegli Nuovo bambino oppure un bambino già in classe (fratelli, secondo genitore), poi Approva: al genitore arriva l'email per entrare. Oppure Rifiuta.
[class] Famiglie: aggiungere un bambino a mano (nome e iniziale), invitare per email: scrivi solo l'email e scegli Genitore o Rappresentante, premi Invita e gli arriva subito l'email con il codice; il nome del figlio lo scrive lui al primo accesso e viene collegato da solo. Elenco persone nella classe: Nomina o Togli rappresentante, Togli dalla classe, e (solo supervisore) l'interruttore "Può istruire l'assistente" per dare o togliere a un genitore o al rappresentante il permesso di istruire.
[class] Supervisione (solo supervisore): cambiare nome della classe, anno scolastico e scuola con "Modifica"; "Guarda come…" genitore o rappresentante (sola lettura); invitare maestre o un altro supervisore; scaricare la copia dei dati; passaggio di consegne ("Lascia il ruolo di supervisore"); a fine anno "Cancella i dati dell'anno" scrivendo CANCELLA.
[class] Profilo: notifiche sul telefono (attiva o disattiva), informativa privacy, Esci.`,
  genitore: `
[requests] Home del genitore: "Da fare" con gite, presenze e sondaggi: rispondi con un tocco; puoi cambiare risposta finché la richiesta è aperta. Le altre famiglie vedono le risposte a gite, presenze e sondaggi; le informazioni private (allergie, salute) le vede solo la maestra.
[requests] "Avvisa la maestra" in Home: scegli assenza, uscita anticipata (con l'ora), lo prende un'altra persona (scrivi chi), richiesta di colloquio, altro. La maestra riceve una notifica e quando lo legge vedi "Vista". Finché non l'ha visto puoi annullare.
[calendar] Calendario: gite, feste, riunioni. Colloqui: "Prenota un colloquio", scegli un orario libero; puoi annullare.
[assistant] Assistente: scrivi o detta la domanda (es. orari, cosa portare). Risponde con le informazioni della scuola. Se non basta premi "Non mi basta" e la domanda va alla maestra. Spunta "Riguarda solo mio figlio" per mandarla direttamente alla maestra.
[news] Avvisi: gli avvisi della classe; premi "Presa visione" quando li hai letti. "Bacheca genitori": oggetti persi e ritrovati, passaggi, scambi, anche con foto; spariscono dopo 14 giorni.
[class] Profilo (in alto a destra): notifiche sul telefono, informativa privacy, Esci.
[] Entrare: email e password. Prima volta o password dimenticata: "Ricevi il codice per entrare", arriva un codice via email, poi scegli la password. Si resta collegati.
[] Installare l'app: Android, menu di Chrome "Installa app"; iPhone, in Safari Condividi e "Aggiungi alla schermata Home".
[requests] Primo accesso dopo un invito per email: l'app chiede "Come si chiama tuo figlio?": scrivi nome e cognome e premi Conferma; con "Ho un altro figlio" aggiungi gli altri.
[assistant] Se il supervisore ti ha dato il permesso, nella scheda Assistente c'è anche "Istruisci": insegni all'assistente nuove informazioni scrivendo, dettando, con un PDF o una foto. Puoi cancellare solo le schede scritte da te.
[] Più figli: nella stessa classe ogni figlio è collegato allo stesso account; in classi diverse in alto c'è il menu per cambiare classe.`,
  rappresentante: `
[staff] Scheda Maestre: chat privata con le maestre. Sotto ogni messaggio della maestra c'è "Gira ai genitori come avviso".
[news] Avvisi: scrivi un avviso per tutta la classe e vedi quante famiglie l'hanno letto. Nessuna risposta pubblica. Nella Bacheca genitori puoi togliere messaggi non adatti.`,
};

const SYSTEM = `Sei l'aiuto dell'app "Classe" (comunicazioni scuola-famiglia). Rispondi in italiano a come si usa l'app.
Usa SOLO il MANUALE qui sotto. Ogni riga inizia con [scheda] dove si trova la funzione.
Rispondi con passi brevi e semplici (massimo 5 frasi), dando del tu.
Se il manuale non lo dice, rispondi che l'app non ha ancora questa funzione e suggerisci di chiedere a chi gestisce la classe.
Rispondi solo con JSON: {"risposta": "...", "scheda": "id tra parentesi quadre della riga usata, o vuoto"}.`;

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  const token = tokenOf(request);
  if (!token) return json({ error: 'non autorizzato' }, 401);
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` } });
  if (!who.ok) return json({ error: 'non autorizzato' }, 401);

  const { question, roles } = (await request.json().catch(() => ({}))) as { question?: string; roles?: string[] };
  if (!question || question.length > 500) return json({ error: 'richiesta non valida' }, 400);
  const r = new Set(roles ?? []);
  const staff = r.has('teacher') || r.has('admin');
  const manual = [staff ? MANUALE.maestra : MANUALE.genitore, r.has('rep') ? MANUALE.rappresentante : '',
    staff ? MANUALE.genitore.split('\n').filter((l) => l.startsWith('[]')).join('\n') : ''].join('\n');

  try {
    const out = await chat(env, SYSTEM + '\n\nMANUALE:' + manual, 'Domanda: ' + question, 350);
    if (!out?.risposta) return json({ error: 'nessuna risposta' }, 502);
    return json({ risposta: String(out.risposta).slice(0, 1200), scheda: typeof out.scheda === 'string' ? out.scheda.replace(/[[\]]/g, '') : '' });
  } catch {
    return json({ error: 'non disponibile' }, 503);
  }
};
