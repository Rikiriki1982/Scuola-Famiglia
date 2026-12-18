import { chat, canTeach, json, loadKnowledge, tokenOf, type Env } from '../_lib/common';

const SYSTEM = `Gestisci le informazioni che l'assistente di una classe usa per rispondere ai genitori.
Ricevi le SCHEDE esistenti (id, titolo, testo) e una NUOVA INFORMAZIONE scritta in fretta dalla maestra.
Scegli UNA azione:
- "conflitto": la nuova informazione cambia o contraddice qualcosa già scritto (un orario, una data, un luogo, un prezzo, una regola diversi da quelli nelle schede). Anche se vale solo da una certa data in poi, è un conflitto. Dai l'id, la frase vecchia ("prima"), la nuova ("ora") e il testo completo della scheda già corretto, mantenendo l'eventuale data da cui vale.
- "aggiungi": l'argomento c'è già e la nuova informazione aggiunge un dettaglio senza cambiare nulla. Dai l'id e il testo completo della scheda con l'aggiunta integrata.
- "nuova": l'argomento non c'è ancora. Dai un titolo breve (1-3 parole) e un testo chiaro.
Scrivi in italiano, frasi semplici, senza inventare nulla.
Rispondi solo con un oggetto JSON con le chiavi: azione, id, titolo, testo, prima, ora.`;

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  const token = tokenOf(request);
  if (!token) return json({ error: 'non autorizzato' }, 401);
  const { classId, text } = (await request.json().catch(() => ({}))) as { classId?: string; text?: string };
  if (!classId || !text || text.length > 4000) return json({ error: 'richiesta non valida' }, 400);
  if (!(await canTeach(token, classId))) return json({ error: 'non hai il permesso di istruire' }, 403);

  const { docs } = await loadKnowledge(token, classId);
  const list = docs.map((d) => `[id: ${d.id}] ${d.title}\n${d.content}`).join('\n\n') || '(nessuna scheda)';
  try {
    const out = await chat(env, SYSTEM, `SCHEDE:\n${list}\n\nNUOVA INFORMAZIONE:\n${text}`, 900);
    if (!out?.azione || !out.testo) throw new Error('vuoto');
    const target = docs.find((d) => d.id === out.id);
    if (out.azione !== 'nuova' && !target) out.azione = 'nuova';
    return json({
      azione: out.azione, id: target?.id ?? null,
      titolo: String(out.titolo || target?.title || 'Informazioni').slice(0, 80),
      testo: String(out.testo).slice(0, 8000),
      prima: out.prima ? String(out.prima) : null, ora: out.ora ? String(out.ora) : null,
      attuale: target?.content ?? null,
    });
  } catch {
    // Senza IA: salva comunque come scheda nuova, la maestra può correggerla.
    return json({ azione: 'nuova', id: null, titolo: text.split(/[.\n]/)[0].slice(0, 40), testo: text, prima: null, ora: null, attuale: null, senza_ia: true });
  }
};
