import { supabase } from './supabase';

export interface Attached { path: string; name: string }

export async function uploadPdf(classId: string, file: File): Promise<Attached> {
  const safe = file.name.replace(/[^\w.-]+/g, '_').slice(-80);
  const path = `${classId}/${crypto.randomUUID()}-${safe}`;
  const { error } = await supabase.storage.from('allegati').upload(path, file, { contentType: 'application/pdf' });
  if (error) throw error;
  return { path, name: file.name };
}

export async function openAttachment(path: string) {
  const w = window.open('', '_blank');
  const { data } = await supabase.storage.from('allegati').createSignedUrl(path, 300);
  if (data?.signedUrl && w) w.location.href = data.signedUrl;
  else w?.close();
}

// Estrae il testo del PDF sul dispositivo, per capire di cosa parla.
export async function pdfText(file: File, maxPages = 5): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const c = await page.getTextContent();
    parts.push(c.items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : '') : '')).join(' '));
  }
  return parts.join('\n').replace(/\s+\n/g, '\n').trim();
}
