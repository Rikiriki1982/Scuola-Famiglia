import { Component, type ReactNode } from 'react';

// Se qualcosa si rompe, al posto della pagina bianca un messaggio con il pulsante per riprovare.
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="crash">
        <img src="/img/logo-classe-v2.webp" alt="Classe" width={120} />
        <h2>Qualcosa non ha funzionato</h2>
        <p>Non hai perso nulla: le tue risposte sono già salvate. Riprova tra un attimo.</p>
        <button className="btn-cta" onClick={() => window.location.reload()}>Riprova</button>
      </div>
    );
  }
}
