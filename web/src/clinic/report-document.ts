import type { Worker as OcrWorker } from 'tesseract.js';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import ocrWorkerUrl from 'tesseract.js/dist/worker.min.js?url';
import ocrCoreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';

export const MAX_REPORT_TEXT = 8000;
const MAX_FILE = 10 * 1024 * 1024;
const MAX_PDF_PAGES = 6;
const MAX_IMAGE_PIXELS = 4_000_000;
const MAX_IMAGE_SIDE = 2200;

type FileKind = 'pdf' | 'image';
export interface DocumentText {
  text: string;
  usedOcr: boolean;
  lowConfidence: boolean;
  truncated: boolean;
}

async function fileKind(file: File): Promise<FileKind> {
  if (!file.size || file.size > MAX_FILE) throw new Error('Choose a non-empty PDF, JPEG, or PNG up to 10 MB.');
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const starts = (...prefix: number[]) => prefix.every((byte, index) => bytes[index] === byte);
  if (starts(37, 80, 68, 70, 45)) return 'pdf';
  if (starts(255, 216, 255) || starts(137, 80, 78, 71, 13, 10, 26, 10)) return 'image';
  throw new Error('This file is not a PDF, JPEG, or PNG.');
}

function canvasFor(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

async function waitForOcr<T>(job: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let abort = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([job, cancelled]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function boundedScale(width: number, height: number, desired: number) {
  return Math.min(desired, MAX_IMAGE_SIDE / Math.max(width, height), Math.sqrt(MAX_IMAGE_PIXELS / (width * height)));
}

async function imageCanvas(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('This image could not be opened. Try exporting it as a different JPEG or PNG.'); });
  try {
    const scale = boundedScale(bitmap.width, bitmap.height, 1);
    const canvas = canvasFor(bitmap.width * scale, bitmap.height * scale);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Your browser could not prepare this image.');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/** Preserve lab rows and separate adjacent PDF columns in reading order. */
function pdfText(items: Array<{ str: string; transform: number[]; width: number; hasEOL: boolean }>) {
  const lines: string[] = [];
  let line = '';
  let previousY: number | undefined;
  let previousEnd: number | undefined;
  const finishLine = () => {
    if (line.trim()) lines.push(line.trim());
    line = '';
    previousEnd = undefined;
  };
  for (const item of items) {
    const x = item.transform[4] ?? 0;
    const y = item.transform[5] ?? 0;
    if (previousY !== undefined && Math.abs(previousY - y) > 3) finishLine();
    const gap = previousEnd === undefined ? 0 : x - previousEnd;
    if (line && gap > 2 && !/\s$/u.test(line) && !/^\s/u.test(item.str)) line += gap > 12 ? '  ' : ' ';
    line += item.str;
    previousY = y;
    previousEnd = x + item.width;
    if (item.hasEOL) finishLine();
  }
  finishLine();
  return lines.join('\n');
}

export async function readReportDocument(
  file: File,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<DocumentText> {
  const kind = await fileKind(file);
  signal.throwIfAborted();
  let worker: OcrWorker | undefined;
  let usedOcr = false;
  let lowConfidence = false;
  const terminate = () => { void worker?.terminate(); };
  const recognize = async (canvas: HTMLCanvasElement) => {
    usedOcr = true;
    try {
      if (!worker) {
        const { createWorker, OEM } = await import('tesseract.js');
        const starting = new Promise<OcrWorker>((resolve, reject) => {
          void createWorker('eng', OEM.LSTM_ONLY, {
            workerPath: new URL(ocrWorkerUrl, location.origin).href,
            corePath: new URL(ocrCoreUrl, location.origin).href,
            langPath: new URL('/assets/ocr-eng-1.0.0', location.origin).href,
            workerBlobURL: false,
            cacheMethod: 'none',
            logger: (message) => {
              if (message.status === 'recognizing text') progress(`Recognizing text… ${Math.round(message.progress * 100)}%`);
            },
            errorHandler: () => reject(new Error('The text recognition tools could not read this file. Try a clearer copy or paste the text.')),
          }).then((created) => {
            if (signal.aborted) void created.terminate();
            resolve(created);
          }, () => reject(new Error('The text recognition tools could not start. Try again or paste the text.')));
        });
        worker = await waitForOcr(starting, signal);
        signal.throwIfAborted();
        await waitForOcr(worker.setParameters({ preserve_interword_spaces: '1' }), signal);
      }
      const result = await waitForOcr(worker.recognize(canvas), signal);
      signal.throwIfAborted();
      lowConfidence ||= result.data.confidence < 80;
      return result.data.text;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  };

  const importPdf = async () => {
    const pdf = await import('pdfjs-dist');
    pdf.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const load = pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      enableXfa: false,
      useWasm: false,
      maxImageSize: 24_000_000,
    });
    const destroy = () => { void load.destroy().catch(() => {}); };
    signal.addEventListener('abort', destroy, { once: true });
    try {
      const document = await load.promise;
      if (document.numPages > MAX_PDF_PAGES) throw new Error(`Choose a PDF with up to ${MAX_PDF_PAGES} pages, or split this file before importing it.`);
      const sections: string[] = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        signal.throwIfAborted();
        progress(`Reading PDF page ${pageNumber} of ${document.numPages}…`);
        const page = await document.getPage(pageNumber);
        try {
          const extracted = pdfText((await page.getTextContent()).items.filter((item) => 'str' in item));
          if (/[\p{L}\p{N}]/u.test(extracted)) {
            sections.push(extracted);
            continue;
          }
          const viewport = page.getViewport({ scale: 1 });
          const scaled = page.getViewport({ scale: boundedScale(viewport.width, viewport.height, 2.5) });
          const canvas = canvasFor(scaled.width, scaled.height);
          await page.render({ canvas, viewport: scaled, annotationMode: pdf.AnnotationMode.DISABLE, background: 'white' }).promise;
          sections.push(await recognize(canvas));
        } finally {
          page.cleanup();
        }
      }
      return sections.join('\n\n');
    } catch (error) {
      if (error instanceof pdf.PasswordException) throw new Error('This PDF is locked. Choose an unlocked copy or paste the report text.');
      if (error instanceof pdf.InvalidPDFException) throw new Error('This PDF could not be opened. Try a new copy or paste the report text.');
      throw error;
    } finally {
      signal.removeEventListener('abort', destroy);
      if (!signal.aborted) await load.destroy();
    }
  };

  signal.addEventListener('abort', terminate, { once: true });
  try {
    progress('Opening the file on this device…');
    const text = (await (kind === 'pdf' ? importPdf() : imageCanvas(file).then(recognize)))
      .replace(/\r\n?/gu, '\n').replace(/[\u0000\u000c]/gu, '').trim();
    signal.throwIfAborted();
    if (!/[\p{L}\p{N}]/u.test(text)) throw new Error('No readable text was found. Try a clearer copy or paste the text.');
    const truncated = text.length > MAX_REPORT_TEXT;
    return { text: text.slice(0, MAX_REPORT_TEXT).replace(/[\uD800-\uDBFF]$/u, ''), usedOcr, lowConfidence, truncated };
  } finally {
    signal.removeEventListener('abort', terminate);
    terminate();
  }
}
