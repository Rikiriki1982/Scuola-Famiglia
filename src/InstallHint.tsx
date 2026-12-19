import { Icon } from './Icon';
import { useEffect, useState } from 'react';

// Invito a installare l'app: pulsante su Android/Chrome, istruzioni su iPhone/iPad.
interface BIP extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: BIP | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIP; window.dispatchEvent(new Event('can-install')); });
}

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export default function InstallHint() {
  const [can, setCan] = useState(!!deferred);
  const [hidden, setHidden] = useState(() => standalone() || localStorage.getItem('installHidden') === '1');

  useEffect(() => {
    const on = () => setCan(true);
    window.addEventListener('can-install', on);
    return () => window.removeEventListener('can-install', on);
  }, []);

  if (hidden) return null;
  const hide = () => { localStorage.setItem('installHidden', '1'); setHidden(true); };

  if (can && deferred) {
    return (
      <div className="install">
        <span className="install-ic" aria-hidden="true"><Icon name="phone" size={24} /></span>
        <div className="grow"><b>Installa l'app sul telefono</b><div className="sub">Si apre con un tocco dalla schermata Home.</div></div>
        <button className="btn primary" onClick={async () => { await deferred?.prompt(); deferred = null; setCan(false); hide(); }}>Installa</button>
      </div>
    );
  }
  if (isIos()) {
    return (
      <div className="install">
        <span className="install-ic" aria-hidden="true"><Icon name="phone" size={24} /></span>
        <div className="grow"><b>Installa l'app sull'iPhone</b><div className="sub">In Safari tocca <b>Condividi</b> <span aria-hidden="true">⬆️</span> e poi <b>Aggiungi alla schermata Home</b>.</div></div>
        <button className="btn link" onClick={hide} aria-label="Chiudi">✕</button>
      </div>
    );
  }
  return null;
}
