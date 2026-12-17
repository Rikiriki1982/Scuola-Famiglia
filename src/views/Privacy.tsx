// Informativa ai sensi degli artt. 13-14 GDPR. Testo base: la scuola (titolare) lo completa e lo approva con il proprio DPO.
export default function Privacy({ school, onClose }: { school?: string; onClose: () => void }) {
  const t = school || 'la scuola';
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Informativa privacy">
      <div className="sheet-inner">
        <div className="between"><h1>Informativa privacy</h1><button className="btn" onClick={onClose}>Chiudi</button></div>
        <section className="card prose">
          <h3>Chi tratta i dati</h3>
          <p>Il titolare del trattamento è {t}. I contatti della scuola e del Responsabile della protezione dei dati (DPO) sono indicati nell'informativa generale della scuola.</p>
          <h3>Perché</h3>
          <p>Per organizzare le comunicazioni tra scuola e famiglie della classe: richieste (presenze, gite, sondaggi), avvisi, calendario e risposte alle domande. Base giuridica: compiti di interesse pubblico e funzioni istituzionali della scuola (art. 6.1.e GDPR); per le informazioni sanitarie che la famiglia decide di comunicare, motivi di interesse pubblico rilevante e tutela del minore (art. 9.2.g GDPR).</p>
          <h3>Quali dati</h3>
          <ul>
            <li>Genitori, maestre, rappresentante: email, nome (se indicato), ruolo nella classe, risposte e messaggi.</li>
            <li>Bambini: solo nome e iniziale del cognome. Nessuna foto, data di nascita o indirizzo.</li>
            <li>Informazioni private (es. allergie): solo se chieste dalla maestra con una "raccolta informazioni privata"; le vede solo il personale della scuola e non vengono mai inviate all'assistente automatico.</li>
          </ul>
          <h3>Chi vede cosa</h3>
          <ul>
            <li>Le risposte a gite, presenze e sondaggi sono visibili alle famiglie della stessa classe, con il nome di chi ha risposto.</li>
            <li>Le domande che fai all'assistente le vedi tu e le maestre.</li>
            <li>La chat tra maestre e rappresentante non è visibile alle famiglie.</li>
          </ul>
          <h3>Dove sono i dati</h3>
          <p>Nell'Unione Europea (Francoforte), presso Supabase, che agisce come responsabile del trattamento. L'app è distribuita tramite Cloudflare, che non conserva i dati delle comunicazioni. Gli allegati PDF sono privati e si aprono solo con un link temporaneo per chi fa parte della classe.</p>
          <h3>Assistente automatico</h3>
          <p>Le risposte automatiche sono generate da un modello di intelligenza artificiale aperto (Mistral Small 3.1, di Mistral AI, azienda europea) eseguito da Cloudflare Workers AI, che non usa i dati per addestrare i modelli. Al modello vengono inviati solo la domanda e le informazioni generali della classe scritte dalle maestre; mai nomi dei bambini, risposte private o dati sanitari. L'assistente non prende decisioni: se non è sicuro, passa la domanda alla maestra. Non scrivere nella domanda dati sanitari o personali: per quelli spunta "Riguarda solo mio figlio" e la domanda va direttamente alla maestra.</p>
          <h3>Per quanto tempo</h3>
          <p>Fino alla fine dell'anno scolastico; poi la scuola cancella i dati della classe. L'account si cancella su richiesta.</p>
          <h3>Strumenti tecnici</h3>
          <p>L'app usa solo la memoria del browser necessaria a tenerti collegato, a funzionare come app installata e a mostrarti l'ultima versione di calendario e avvisi quando manca la rete (si cancella quando esci). Se attivi le notifiche, il tuo telefono riceve solo il titolo della comunicazione, tramite il servizio di notifiche del browser (Google o Apple). Le foto fatte in "Istruisci" vengono lette dall'assistente per ricavarne il testo e non vengono salvate. Quando scegli la password, l'app controlla che non sia tra quelle rubate su internet inviando solo i primi 5 caratteri della sua impronta cifrata: la password non esce mai dal telefono. La password è conservata da Supabase in forma cifrata (hash): nessuno, nemmeno la scuola, può leggerla. Nessun cookie di profilazione, nessuna pubblicità, nessun servizio di statistiche. I caratteri tipografici sono caricati dall'app stessa, senza servizi esterni.</p>
          <h3>I tuoi diritti</h3>
          <p>Puoi chiedere alla scuola di vedere, correggere o cancellare i tuoi dati, limitarne l'uso od opporti (artt. 15-22 GDPR), e puoi rivolgerti al Garante per la protezione dei dati personali (garanteprivacy.it).</p>
        </section>
      </div>
    </div>
  );
}
