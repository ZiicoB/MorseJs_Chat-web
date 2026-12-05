/**
 * Mídia oculta nas mensagens já enviadas (imagem, vídeo ou a prévia de um arquivo).
 *
 * Monta, sobre a moldura que o app desenhou:
 * - o borrão do fórum (pelo CSS), com as partículas brancas de `setupSpoilerDust` (opção `media`);
 *   com o mouse em cima, o borrão diminui um pouco e as partículas ficam mais fracas;
 * - o tipo ("Spoiler", "Sensível" ou "18+") numa caixa com bordas arredondadas, no centro;
 * - o botão de olho: o primeiro clique mostra a mídia, o segundo oculta de novo.
 *
 * Enquanto oculto, o vídeo não toca (os controles ficam desligados).
 */

import { createIcon, setIcon } from './icons';
import type { SpoilerType } from './format/message';
import { SPOILER_REVEALED_CLASS } from './spoilerDust';
import type { Translate } from './types';

/** Seletores para ligar as partículas na lista de mensagens com `setupSpoilerDust`. */
export const MEDIA_SPOILER_SELECTOR = '.chat-composer-spoiler-media';
export const MEDIA_SPOILER_VEIL = '.chat-composer-spoiler-media__veil';

const LABELS: Record<SpoilerType, string> = { spoiler: 'Spoiler', sensivel: 'Sensível', '18plus': '18+' };

export interface MediaSpoilerOptions {
  /** Tradução das frases (o texto em português é a chave). */
  translate?: Translate | undefined;
  /** Ao abortar, tira os ouvintes do botão. */
  signal?: AbortSignal | undefined;
}

export interface MediaSpoiler {
  readonly revealed: boolean;
  reveal(): void;
  hide(): void;
  toggle(): void;
}

/** Oculta a mídia dentro de `frame` (que precisa conter só a mídia). */
export function createMediaSpoiler(frame: HTMLElement, type: SpoilerType, options: MediaSpoilerOptions = {}): MediaSpoiler {
  const t = options.translate ?? ((text: string) => text);
  const doc = frame.ownerDocument;
  frame.classList.add('chat-composer-spoiler-media');
  frame.dataset.spoilerMedia = type;

  const veil = doc.createElement('span');
  veil.className = 'chat-composer-spoiler-media__veil';
  veil.setAttribute('aria-hidden', 'true');
  const label = doc.createElement('span');
  label.className = 'chat-composer__spoiler-label';
  label.textContent = t(LABELS[type]);
  veil.append(label);

  const eye = doc.createElement('button');
  eye.type = 'button';
  eye.className = 'chat-composer-spoiler-media__eye';
  eye.setAttribute('aria-label', `${t('Mostrar conteúdo')} (${t(LABELS[type])})`);
  eye.append(createIcon(doc, 'eyeOff'));

  const videos = Array.from(frame.querySelectorAll('video'));
  const controls = new Map(videos.map(video => [video, video.controls]));
  let revealed = false;

  function sync(): void {
    frame.classList.toggle(SPOILER_REVEALED_CLASS, revealed);
    eye.setAttribute('aria-pressed', String(revealed));
    eye.title = t(revealed ? 'Ocultar conteúdo' : 'Mostrar conteúdo');
    setIcon(eye, revealed ? 'eye' : 'eyeOff');
    for (const video of videos) {
      if (revealed) video.controls = controls.get(video) ?? true;
      else { video.pause(); video.controls = false; }
      video.tabIndex = revealed ? 0 : -1;
    }
  }

  const api: MediaSpoiler = {
    get revealed() { return revealed; },
    reveal() { revealed = true; sync(); },
    hide() { revealed = false; sync(); },
    toggle() { revealed = !revealed; sync(); },
  };
  const listen: AddEventListenerOptions = options.signal ? { signal: options.signal } : {};
  eye.addEventListener('click', event => { event.stopPropagation(); api.toggle(); }, listen);
  frame.append(veil, eye);
  sync();
  return api;
}
