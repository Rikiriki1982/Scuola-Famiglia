import type { ReactNode } from 'react';
import { Icon } from './Icon';

// Struttura come la prova: su PC presentazione a sinistra e app in un telefono a destra; su telefono a tutto schermo.
export default function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="stage">
      <div className="paper-bg" aria-hidden="true"><i className="p1" /><i className="p2" /><i className="p3" /><i className="p4" /></div>
      <aside className="intro">
        <img src="/img/logo-classe-v2.webp" alt="Classe" width={260} height={238} className="intro-logo" />
        <p className="tagline">Scuola e famiglie, più vicini ★</p>
        <p className="lead">Avvisi, gite, presenze ed eventi tra maestra e genitori, senza foglietti persi nello zaino. La maestra comunica in un tocco, le famiglie rispondono con un pulsante.</p>
        <ul className="feats">
          <li><span className="fic"><Icon name="mega" /></span><span>Cosa vuoi comunicare?<small>Avviso, evento, gita o presenze: si crea in pochi secondi.</small></span></li>
          <li><span className="fic"><Icon name="check" /></span><span>Autorizzazioni con un tocco<small>Il genitore autorizza o rifiuta, la maestra vede subito le risposte.</small></span></li>
          <li><span className="fic"><Icon name="calendar" /></span><span>Tutto in un calendario<small>Gite, riunioni e feste sempre sotto gli occhi di tutti.</small></span></li>
        </ul>
      </aside>
      <div className="phone"><div className="notch" aria-hidden="true" /><div className="frame">{children}</div></div>
    </div>
  );
}
