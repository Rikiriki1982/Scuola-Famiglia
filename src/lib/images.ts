// Prepara le foto per la lettura del testo: le rimpicciolisce sul telefono (più veloce e leggero).
const MAX = 1600;

function canvasToJpeg(c: HTMLCanvasElement) { return c.toDataURL('image/jpeg', 0.82); }

export async function imageToDataUrl(file: File): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return canvasToJpeg(c);
}

// PDF fotografato (scansione): trasforma le prime pagine in immagini
export async function pdfPagesToImages(file: File, maxPages = 4): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, MAX / Math.max(base.width, base.height)) });
    const c = document.createElement('canvas');
    c.width = viewport.width; c.height = viewport.height;
    await page.render({ canvasContext: c.getContext('2d')!, viewport, canvas: c } as any).promise;
    out.push(canvasToJpeg(c));
  }
  return out;
}
