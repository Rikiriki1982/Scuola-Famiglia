// Legge il testo di una foto (foglio, avviso, menù) per "Istruisci". La foto non viene salvata.
import { MODEL, canTeach, json, tokenOf, type Env } from '../_lib/common';

const SYSTEM = `Trascrivi in italiano il testo scritto nel foglio della foto (avviso scolastico, menù, orario, regolamento).
Copia fedelmente date, orari, luoghi, prezzi e regole. Mantieni gli a capo e gli elenchi.
Non aggiungere commenti, non inventare nulla. Ignora nomi e cognomi di persone private, numeri di telefono e firme.
Se non c'è testo leggibile rispondi solo: NESSUN TESTO`;

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  const token = tokenOf(request);
  if (!token) return json({ error: 'non autorizzato' }, 401);
  const { classId, image } = (await request.json().catch(() => ({}))) as { classId?: string; image?: string };
  if (!classId || !image || !/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 3_000_000) return json({ error: 'richiesta non valida' }, 400);
  if (!(await canTeach(token, classId))) return json({ error: 'non hai il permesso di istruire' }, 403);
  try {
    const out = await env.AI.run(MODEL, {
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: [{ type: 'text', text: 'Trascrivi il testo di questo foglio.' }, { type: 'image_url', image_url: { url: image } }] },
      ],
      max_tokens: 1500, temperature: 0,
    });
    const text = String(out?.choices?.[0]?.message?.content ?? out?.response ?? '').trim();
    if (!text || /^NESSUN TESTO/i.test(text)) return json({ testo: '' });
    return json({ testo: text.slice(0, 8000) });
  } catch {
    return json({ error: 'lettura non riuscita' }, 502);
  }
};
