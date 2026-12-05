/**
 * Prévia de arquivos na bandeja: a primeira página do PDF (com o pdf.js) e as primeiras
 * linhas dos arquivos de texto.
 *
 * O pdf.js fica em `dependencies`, mas fora do `dist`: só é baixado quando o primeiro PDF
 * aparece (como o Shiki). Se o app já configurou `GlobalWorkerOptions.workerSrc`, o pdf.js usa
 * esse worker; senão, o worker roda na própria página (só para desenhar a primeira página).
 *
 * Ler o arquivo de outro site depende de CORS. Sem permissão, a prévia não aparece e o cartão
 * fica com o ícone, sem erro.
 */

export type FilePreview = { kind: 'image'; url: string } | { kind: 'text'; text: string };

const PDF_NAME = /\.pdf$/i;
const TEXT_NAME = /\.(txt|md|markdown|csv|tsv|json|log|xml|ya?ml|ini|toml|js|ts|css|html?|sql|py|sh)$/i;
/** Bytes lidos do arquivo de texto: só o começo. */
const TEXT_BYTES = 4096;
const TEXT_LINES = 14;
/** Largura da miniatura da primeira página, em pixels. */
const PDF_WIDTH = 320;
const CACHE_LIMIT = 40;

const cache = new Map<string, Promise<FilePreview | null>>();

/** Que prévia o arquivo pode ter, pelo nome ou pelo endereço. */
export function previewKind(name: string, src = ''): 'pdf' | 'text' | null {
  const path = (value: string) => value.split(/[?#]/)[0] ?? '';
  if (PDF_NAME.test(name) || PDF_NAME.test(path(src))) return 'pdf';
  if (TEXT_NAME.test(name) || TEXT_NAME.test(path(src))) return 'text';
  return null;
}

/** Prévia do arquivo (em cache por endereço). Nunca falha: sem prévia, devolve null. */
export function filePreview(doc: Document, src: string, name: string): Promise<FilePreview | null> {
  const kind = previewKind(name, src);
  if (!kind) return Promise.resolve(null);
  const key = `${kind}:${src}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const job = (kind === 'pdf' ? pdfPreview(doc, src) : textPreview(src)).catch(() => null);
  cache.set(key, job);
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  // Uma falha (rede, CORS) não fica guardada: a próxima tentativa lê de novo.
  void job.then(result => { if (!result) cache.delete(key); });
  return job;
}

async function textPreview(src: string): Promise<FilePreview | null> {
  const response = await fetch(src);
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < TEXT_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  void reader.cancel().catch(() => undefined);
  const bytes = new Uint8Array(Math.min(size, TEXT_BYTES));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, bytes.length - offset);
    bytes.set(part, offset);
    offset += part.length;
    if (offset >= bytes.length) break;
  }
  const text = new TextDecoder().decode(bytes);
  // Arquivo binário com extensão de texto: sem prévia.
  if (text.includes('\u0000')) return null;
  const lines = text.replace(/\r\n?/g, '\n').split('\n').slice(0, TEXT_LINES).join('\n').trimEnd();
  return lines ? { kind: 'text', text: lines } : null;
}

interface PdfWorkerGlobal { pdfjsWorker?: unknown }

async function pdfPreview(doc: Document, src: string): Promise<FilePreview | null> {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc && !(globalThis as PdfWorkerGlobal).pdfjsWorker) {
    // Sem worker configurado pelo app: o worker roda na página (o pdf.js procura em globalThis).
    (globalThis as PdfWorkerGlobal).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.min.mjs');
  }
  const task = pdfjs.getDocument({ url: src, verbosity: 0 });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: PDF_WIDTH / base.width });
    const canvas = doc.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) return null;
    await page.render({ canvasContext: context, canvas, viewport }).promise;
    return { kind: 'image', url: canvas.toDataURL('image/png') };
  } finally {
    void task.destroy();
  }
}
