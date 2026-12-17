import { chat, db, json, loadKnowledge, pick, tokenOf, type Env } from '../_lib/common';
import { todayContext } from '../_lib/today';

const SYSTEM = `Sei l'assistente di una classe di scuola dell'infanzia o primaria. Rispondi ai genitori in italiano.
Regole:
- Usa SOLO le informazioni nelle SCHEDE e nelle RISPOSTE DELLA MAESTRA qui sotto. Non inventare nulla.
- Per "oggi", "domani", "ieri" o un giorno della settimana usa la riga OGGI e il calendario della mensa qui sotto.
- Menù: per un giorno trova la sua settimana nel calendario della mensa e leggi nella scheda la riga "Settimana N, giorno". Se il calendario della mensa non c'è, rispondi che non sai quale settimana del menù è e consiglia di chiedere alla maestra.
- "Cosa ha mangiato oggi?" chiede il menù del giorno: rispondi con il menù previsto e aggiungi che per sapere quanto ha mangiato il bambino si può chiedere alla maestra.
- Se l'informazione non c'è, o la domanda riguarda la salute di un singolo bambino, un suo comportamento o una decisione da prendere, rispondi {"non_so": true}.
- Risposta breve e gentile: al massimo 3 frasi.
- Indica il titolo della scheda usata come fonte.
Rispondi solo con JSON: {"risposta": "...", "fonte": "titolo della scheda"} oppure {"non_so": true}.`;

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  const token = tokenOf(request);
  if (!token) return json({ error: 'non autorizzato' }, 401);
  const { classId, question } = (await request.json().catch(() => ({}))) as { classId?: string; question?: string };
  if (!classId || !question || question.length > 1000) return json({ error: 'richiesta non valida' }, 400);

  let k;
  try { k = await loadKnowledge(token, classId); } catch { return json({ error: 'non autorizzato' }, 403); }
  if (!k.docs.length && !k.faqs.length) return json({ non_so: true, motivo: 'L\'assistente non ha ancora informazioni su questa classe' });

  const docs = pick(k.docs, question);
  let menu = null;
  try { menu = ((await db(token, `classes?id=eq.${encodeURIComponent(classId)}&select=menu_anchor,menu_weeks`)) as any[])[0] ?? null; } catch { /* senza menù */ }
  const context = [
    todayContext(menu),
    'SCHEDE:',
    ...docs.map((d) => `### ${d.title}\n${d.content}`),
    'RISPOSTE DELLA MAESTRA:',
    ...k.faqs.slice(0, 30).map((f) => `D: ${f.question}\nR: ${f.answer}`),
  ].join('\n\n');

  try {
    const out = await chat(env, SYSTEM + '\n\n' + context, 'Domanda del genitore: ' + question);
    if (!out || out.non_so || !out.risposta) return json({ non_so: true, motivo: 'Nessuna risposta trovata nelle informazioni della classe' });
    return json({ risposta: String(out.risposta).slice(0, 1200), fonte: out.fonte ? String(out.fonte).slice(0, 120) : 'Informazioni della classe' });
  } catch {
    return json({ non_so: true, motivo: 'Assistente non disponibile in questo momento' });
  }
};
