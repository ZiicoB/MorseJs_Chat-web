/**
 * Abrir uma imagem já enviada no editor de imagens do compositor.
 *
 * A pessoa amplia, move e marca a imagem como no "Marcar imagem" da caixa. Ao salvar, a imagem
 * marcada é baixada no computador da pessoa (ou vai para `onSave`): a mensagem não muda.
 *
 * Funciona fora de um compositor: cria a janela no `container` (padrão: `document.body`) e
 * remove tudo ao fechar. Imagem de site que não deixa salvar a cópia desenhada (CORS) é baixada
 * pelo `imageProxy`; sem ele, a janela abre do mesmo jeito para ampliar e mover, e o salvar avisa.
 */

import { ColorPicker } from './colorPicker';
import { createTranslator, uniqueId, type Instance } from './core';
import { editableImage, type ImageProxy } from './editableImage';
import { ImageEditor } from './imageEditor';
import { linkName } from './linkAttachment';
import type { Translate } from './types';

export interface ImageViewerOptions {
  /** Nome da imagem (título da janela e nome do arquivo salvo). Padrão: o fim do endereço. */
  name?: string | undefined;
  /** Tradução das frases (o texto em português é a chave). */
  translate?: Translate | undefined;
  /** Buscador de imagens do servidor do app (veja `imageProxy` do compositor). */
  imageProxy?: ImageProxy | undefined;
  /** Recebe a imagem salva (PNG). Padrão: baixa no computador da pessoa. */
  onSave?: ((image: Blob, fileName: string) => void | Promise<void>) | undefined;
  /** Onde a janela é criada. Padrão: `document.body`. */
  container?: HTMLElement | undefined;
}

/** Abre a imagem no editor. Resolve com false se a imagem não abrir. */
export async function openImageViewer(src: string, options: ImageViewerOptions = {}): Promise<boolean> {
  const container = options.container ?? document.body;
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  if (!win) return false;

  const host = doc.createElement('div');
  host.className = 'chat-composer chat-composer-image-viewer';
  container.append(host);
  const life = new AbortController();
  const inst: Instance = { doc, win, root: host, signal: life.signal, t: createTranslator(options.translate), prefix: uniqueId(), objectUrls: new Set() };
  const name = options.name?.trim() || linkName(src) || 'imagem';
  const fileName = `${name.replace(/\.[a-z0-9]{2,5}$/i, '') || 'imagem'}.png`;

  const source = await editableImage(src, win, options.imageProxy);
  const end = (): void => {
    source?.release();
    life.abort();
    for (const url of inst.objectUrls) URL.revokeObjectURL(url);
    host.remove();
  };
  const editor = new ImageEditor(inst, new ColorPicker(inst));
  const opened = await editor.open({
    // Sem permissão para salvar: abre a original, para ampliar e mover.
    src: source?.url ?? src,
    name,
    onSave: image => (options.onSave ?? saveToComputer)(image, fileName),
    onClose: end,
  });
  if (!opened) end();
  return opened;

  function saveToComputer(image: Blob, file: string): void {
    const url = URL.createObjectURL(image);
    const link = doc.createElement('a');
    link.href = url;
    link.download = file;
    link.hidden = true;
    doc.body.append(link);
    link.click();
    link.remove();
    win?.setTimeout(() => { URL.revokeObjectURL(url); }, 30_000);
  }
}
