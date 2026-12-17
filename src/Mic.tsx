import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

// Dettatura con il riconoscimento vocale del browser (Chrome su Android e computer).
// Su iPhone non c'è: si usa il microfono della tastiera.
type Rec = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void;
  onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null };
const SR = (typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null) as (new () => Rec) | null;

export const canDictate = !!SR;

export default function Mic({ onText, label = 'Detta' }: { onText: (t: string) => void; label?: string }) {
  const [on, setOn] = useState(false);
  const [err, setErr] = useState('');
  const rec = useRef<Rec | null>(null);
  useEffect(() => () => rec.current?.stop(), []);
  if (!SR) return null;

  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new SR();
    r.lang = 'it-IT'; r.continuous = true; r.interimResults = false;
    r.onresult = (e) => {
      let t = '';
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) t += e.results[i][0].transcript;
      if (t.trim()) onText(t.trim());
    };
    r.onend = () => setOn(false);
    r.onerror = (e) => { setOn(false); setErr(e?.error === 'not-allowed' ? 'Consenti il microfono al browser per dettare.' : ''); };
    rec.current = r; setErr(''); setOn(true); r.start();
  };

  return (
    <>
      <button type="button" className={'btn mic-btn' + (on ? ' on' : '')} aria-pressed={on} onClick={toggle}>
        <Icon name="mic" size={20} /> {on ? 'Sto ascoltando… tocca per finire' : label}
      </button>
      {err && <p className="sub">{err}</p>}
    </>
  );
}

// Aggiunge il testo dettato in coda a quello già scritto
export const append = (prev: string, t: string) => (prev.trim() ? prev.replace(/\s*$/, ' ') + t : t.charAt(0).toUpperCase() + t.slice(1));
