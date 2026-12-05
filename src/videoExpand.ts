/**
 * Ampliar o vídeo de uma mensagem já enviada, sem tela cheia.
 *
 * Põe o botão "Ampliar vídeo" no canto da moldura que o app desenhou; ele aparece com o mouse
 * em cima do vídeo. O clique leva a própria moldura para o centro da tela, bem maior, com o fundo
 * escurecido. Só se sai pelo botão de fechar (fora do vídeo, no canto superior direito da tela)
 * ou com Esc: clicar no fundo não fecha. A moldura não sai do lugar no DOM (sobe para a camada de
 * cima pela Popover API), então o vídeo continua tocando de onde estava, e um player em
 * `<iframe>` (como o do YouTube) não recarrega. Sem a Popover API, uma sombra faz o papel do
 * fundo escuro.
 *
 * Com `createMediaSpoiler` na mesma moldura, o botão só aparece depois de mostrar o vídeo.
 */

import { createIcon } from './icons';
import type { Translate } from './types';

export interface VideoExpandOptions {
  /** Tradução das frases (o texto em português é a chave). */
  translate?: Translate | undefined;
  /** Ao abortar, fecha o vídeo ampliado e tira os ouvintes. */
  signal?: AbortSignal | undefined;
}

export interface VideoExpand {
  readonly expanded: boolean;
  open(): void;
  close(): void;
}

const EXPANDED = 'chat-composer-video--expanded';

/** Liga o botão de ampliar na moldura do vídeo (`<video>` ou `<iframe>`). */
export function createVideoExpand(frame: HTMLElement, options: VideoExpandOptions = {}): VideoExpand {
  const t = options.translate ?? ((text: string) => text);
  const doc = frame.ownerDocument;
  const view = doc.defaultView;
  frame.classList.add('chat-composer-video');

  const expand = doc.createElement('button');
  expand.type = 'button';
  expand.className = 'chat-composer-video__expand';
  expand.title = t('Ampliar vídeo');
  expand.setAttribute('aria-label', t('Ampliar vídeo'));
  expand.append(createIcon(doc, 'expand'));

  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'chat-composer-video__close';
  close.title = t('Fechar vídeo ampliado');
  close.setAttribute('aria-label', t('Fechar vídeo ampliado'));
  close.append(createIcon(doc, 'close'));

  let expanded = false;
  /** Guarda o espaço da moldura na conversa enquanto ela está ampliada. */
  let placeholder: HTMLElement | null = null;
  const popover = typeof frame.showPopover === 'function';

  function finish(): void {
    if (!expanded) return;
    expanded = false;
    frame.classList.remove(EXPANDED);
    frame.removeAttribute('popover');
    placeholder?.remove();
    placeholder = null;
    expand.focus({ preventScroll: true });
  }

  const api: VideoExpand = {
    get expanded() { return expanded; },
    open() {
      if (expanded) return;
      const box = frame.getBoundingClientRect();
      placeholder = doc.createElement('span');
      placeholder.className = 'chat-composer-video__placeholder';
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.style.width = `${String(box.width)}px`;
      placeholder.style.height = `${String(box.height)}px`;
      frame.before(placeholder);
      expanded = true;
      frame.classList.add(EXPANDED);
      if (popover) {
        // "manual": um clique fora não fecha (só o botão e o Esc).
        frame.setAttribute('popover', 'manual');
        frame.showPopover();
      }
      close.focus({ preventScroll: true });
    },
    close() {
      if (!expanded) return;
      if (popover && frame.matches(':popover-open')) frame.hidePopover();
      else finish();
    },
  };

  const listen: AddEventListenerOptions = options.signal ? { signal: options.signal } : {};
  expand.addEventListener('click', event => { event.stopPropagation(); api.open(); }, listen);
  close.addEventListener('click', event => { event.stopPropagation(); api.close(); }, listen);
  // Se a camada de cima for fechada por fora (outro popover, por exemplo), arruma o resto.
  frame.addEventListener('toggle', event => {
    if (event.newState === 'closed') finish();
  }, listen);
  // Esc fecha (também com o foco no player).
  view?.addEventListener('keydown', event => {
    if (!expanded || event.key !== 'Escape') return;
    event.preventDefault();
    api.close();
  }, listen);
  options.signal?.addEventListener('abort', () => { api.close(); });

  frame.append(expand, close);
  return api;
}
