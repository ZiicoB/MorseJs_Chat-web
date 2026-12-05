/**
 * Anexos por link: o clipe abre "Anexar por link", e o endereço vira um anexo (imagem, vídeo
 * ou arquivo) acima da caixa, em vez de entrar no texto como link.
 *
 * O compositor não guarda anexos: ele chama `onAttachLink` e o app mostra o cartão com
 * `setAttachments`. Estas funções ajudam o app a dar nome ao anexo e a descobrir o tipo.
 */

export type AttachmentKind = 'image' | 'video' | 'file';

const IMAGE_EXTENSIONS = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;
const VIDEO_EXTENSIONS = /\.(mp4|webm|ogv|mov|m4v)$/i;

/** Tipo pela extensão do nome ou do caminho; null quando não dá para saber. */
export function kindFromName(name: string): AttachmentKind | null {
  const path = name.split(/[?#]/)[0] ?? '';
  if (IMAGE_EXTENSIONS.test(path)) return 'image';
  if (VIDEO_EXTENSIONS.test(path)) return 'video';
  return null;
}

/** Nome do anexo: o último trecho do caminho ou, sem ele, o domínio. */
export function linkName(url: string): string {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split('/').filter(Boolean).pop();
    if (last) {
      try { return decodeURIComponent(last); } catch { return last; }
    }
    return parsed.hostname;
  } catch {
    return url;
  }
}

/** Id do vídeo quando o link é uma página do YouTube (watch, youtu.be, shorts, embed); senão null. */
export function youtubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^(www\.|m\.)/, '');
    let id: string | null = null;
    if (host === 'youtu.be') id = parsed.pathname.slice(1).split('/')[0] ?? null;
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') id = parsed.searchParams.get('v');
      else id = /^\/(?:shorts|embed|live)\/([^/]+)/.exec(parsed.pathname)?.[1] ?? null;
    }
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Miniatura pública do vídeo do YouTube. */
export function youtubeThumbnail(id: string): string {
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

/** Domínio do link, para o cartão (no lugar do tamanho, que não se sabe). */
export function linkHost(url: string): string {
  try { return new URL(url).hostname; } catch { return ''; }
}

/**
 * Descobre o tipo do anexo carregando o endereço como imagem e como vídeo ao mesmo tempo:
 * vale o que abrir primeiro. Página do YouTube é vídeo. O que não abrir é arquivo. Nunca falha.
 */
export function inspectLink(url: string, options: { doc?: Document; timeout?: number } = {}): Promise<AttachmentKind> {
  const doc = options.doc ?? document;
  const timeout = options.timeout ?? 10000;
  const guess = kindFromName(url);

  const tryImage = () => new Promise<boolean>(resolve => {
    const image = doc.createElement('img');
    const timer = setTimeout(() => { done(false); }, timeout);
    function done(ok: boolean): void { clearTimeout(timer); image.onload = null; image.onerror = null; resolve(ok); }
    image.onload = () => { done(image.naturalWidth > 0); };
    image.onerror = () => { done(false); };
    image.src = url;
  });

  const tryVideo = () => new Promise<boolean>(resolve => {
    const video = doc.createElement('video');
    const timer = setTimeout(() => { done(false); }, timeout);
    function done(ok: boolean): void {
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      resolve(ok);
    }
    // Só áudio (sem largura) não é vídeo.
    video.onloadedmetadata = () => { done(video.videoWidth > 0); };
    video.onerror = () => { done(false); };
    video.preload = 'metadata';
    video.muted = true;
    video.src = url;
  });

  if (youtubeId(url)) return Promise.resolve('video');
  // Extensão de arquivo que não é mídia (pdf, txt…): nem tenta abrir.
  if (!guess && /\.[a-z0-9]{2,5}$/i.test((url.split(/[?#]/)[0] ?? '').replace(/^https?:\/\/[^/]+/i, ''))) return Promise.resolve('file');
  return new Promise(resolve => {
    let pending = 2;
    let settled = false;
    const finish = (kind: AttachmentKind | null) => {
      if (settled) return;
      if (kind) { settled = true; resolve(kind); return; }
      pending -= 1;
      if (!pending) { settled = true; resolve('file'); }
    };
    void tryImage().then(ok => { finish(ok ? 'image' : null); });
    void tryVideo().then(ok => { finish(ok ? 'video' : null); });
  });
}
