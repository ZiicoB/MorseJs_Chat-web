/**
 * Imagem que o editor pode desenhar e salvar.
 *
 * O navegador mostra a imagem de qualquer site, mas só deixa salvar uma cópia desenhada dela
 * (canvas) se o site permitir (CORS). Muitos sites não permitem. Por isso:
 * 1. imagem local (blob:, data:) ou do próprio site: usa o endereço como está;
 * 2. de outro site: baixa com CORS (sem cache, para não pegar uma cópia guardada sem permissão);
 * 3. se o site não permitir, baixa pelo buscador do app (`imageProxy`), que fica no servidor
 *    do app e não tem essa restrição;
 * 4. sem nada disso: null.
 */

/** Endereço, no servidor do app, que devolve a imagem de `url` (por exemplo, `/proxy?url=...`). */
export type ImageProxy = (url: string) => string;

export interface EditableImage {
  /** Endereço para o editor (o original ou um object URL). */
  url: string;
  /** Libera o object URL, quando houver. */
  release(): void;
}

/** Prepara a imagem para o editor. Nunca falha: sem permissão, devolve null. */
export async function editableImage(src: string, win: Window, proxy?: ImageProxy): Promise<EditableImage | null> {
  if (!/^https?:/i.test(src) || sameOrigin(src, win)) return { url: src, release: () => undefined };
  const blob = await download(win, src) ?? (proxy ? await download(win, proxy(src)) : null);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  return { url, release: () => { URL.revokeObjectURL(url); } };
}

function sameOrigin(src: string, win: Window): boolean {
  try { return new URL(src, win.location.href).origin === win.location.origin; } catch { return false; }
}

async function download(win: Window, url: string): Promise<Blob | null> {
  try {
    const response = await win.fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-store' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}
