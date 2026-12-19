import { useEffect, useRef } from 'react';

// Figura Hairline "cassetta della posta vuota": si apre quando ci si avvicina col dito o col mouse.
// Il disegno e il motore stanno in public/hairline-cassetta.js (Hairline, licenza MIT).
let loading: Promise<void> | null = null;
function load() {
  if (!loading) {
    loading = new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = '/hairline-cassetta.js';
      s.onload = () => ok();
      s.onerror = () => { loading = null; ko(new Error('figura non caricata')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

export default function Cassetta({ label }: { label: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let destroy: (() => void) | null = null;
    let gone = false;
    load().then(() => {
      const w = window as any;
      const stage = box.current;
      if (gone || !stage || !w.HL || !w.HL_FIGURES?.cassetta) return;
      const HL = w.HL, fig = w.HL_FIGURES.cassetta;
      HL.inject(document);
      const svg = HL.mk('svg', { viewBox: '0 0 400 320', 'aria-hidden': 'true' }, stage);
      const h = fig.mount({ stage, svg, read: { textContent: '' } }, fig.range[1]);
      destroy = () => { h.destroy(); svg.remove(); };
    }).catch(() => { /* senza figura resta solo il testo */ });
    return () => { gone = true; destroy?.(); };
  }, []);
  return <div ref={box} className="cassetta" data-hairline="cassetta" data-hairline-theme="light" role="img" aria-label={label} />;
}
