import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMediaSpoiler } from '../src/mediaSpoiler';
import { createVideoExpand } from '../src/videoExpand';
import type { ComposerAttachment } from '../src/types';
import { mount } from './helpers';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function videoFrame(): HTMLElement {
  const frame = document.createElement('div');
  frame.append(document.createElement('video'));
  document.body.append(frame);
  return frame;
}

describe('ampliar o vídeo da mensagem (createVideoExpand)', () => {
  it('amplia sem tela cheia, guarda o lugar na conversa e fecha pelo botão', () => {
    const frame = videoFrame();
    const video = frame.querySelector('video');
    const expand = createVideoExpand(frame);
    const open = frame.querySelector<HTMLButtonElement>('.chat-composer-video__expand');
    const close = frame.querySelector<HTMLButtonElement>('.chat-composer-video__close');
    expect(open?.getAttribute('aria-label')).toBe('Ampliar vídeo');
    expect(close?.getAttribute('aria-label')).toBe('Fechar vídeo ampliado');

    open?.click();
    expect(expand.expanded).toBe(true);
    expect(frame.classList.contains('chat-composer-video--expanded')).toBe(true);
    expect(frame.previousElementSibling?.classList.contains('chat-composer-video__placeholder')).toBe(true);
    // O vídeo não sai do lugar (continua tocando).
    expect(frame.querySelector('video')).toBe(video);
    expect(document.activeElement).toBe(close);

    close?.click();
    expect(expand.expanded).toBe(false);
    expect(frame.classList.contains('chat-composer-video--expanded')).toBe(false);
    expect(document.querySelector('.chat-composer-video__placeholder')).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it('só sai pelo X ou pelo Esc; com a Popover API (manual), a moldura sobe para a camada de cima e volta', () => {
    const frame = videoFrame();
    const show = vi.fn(function (this: HTMLElement) { this.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' })); });
    const hide = vi.fn(function (this: HTMLElement) { this.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'closed' })); });
    Object.assign(frame, { showPopover: show, hidePopover: hide });
    const matches = frame.matches.bind(frame);
    vi.spyOn(frame, 'matches').mockImplementation(selector => selector === ':popover-open' ? frame.hasAttribute('popover') : matches(selector));
    const expand = createVideoExpand(frame);

    expand.open();
    expect(frame.getAttribute('popover')).toBe('manual');
    expect(show).toHaveBeenCalled();
    // Clicar no fundo (fora do vídeo) não fecha.
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(expand.expanded).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(hide).toHaveBeenCalled();
    expect(frame.hasAttribute('popover')).toBe(false);
    expect(expand.expanded).toBe(false);

    const plain = videoFrame();
    const other = createVideoExpand(plain);
    other.open();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(other.expanded).toBe(false);
  });

  it('usa a tradução do app e, ao abortar, fecha', () => {
    const frame = videoFrame();
    const life = new AbortController();
    const expand = createVideoExpand(frame, { translate: text => `[${text}]`, signal: life.signal });
    expect(frame.querySelector('.chat-composer-video__expand')?.getAttribute('title')).toBe('[Ampliar vídeo]');
    expand.open();
    life.abort();
    expect(expand.expanded).toBe(false);
  });

  it('com o ocultar na mesma moldura, o botão fica junto do olho (o CSS só o mostra depois de mostrar)', () => {
    const frame = videoFrame();
    createMediaSpoiler(frame, 'spoiler');
    createVideoExpand(frame);
    expect(frame.classList.contains('chat-composer-spoiler-media')).toBe(true);
    expect(frame.querySelector('.chat-composer-spoiler-media__eye')).not.toBeNull();
    expect(frame.querySelector('.chat-composer-video__expand')).not.toBeNull();
  });
});

describe('ocultar na bandeja: o borrão entra e sai aos poucos', () => {
  it('marca o cartão só na vez em que o ocultar é ligado ou desligado', () => {
    const { composer, root } = mount({ onAttachmentSpoilerChange: vi.fn() });
    const photo = (spoiler: ComposerAttachment['spoiler']): ComposerAttachment => ({
      id: 'a1', name: 'foto.png', size: 10, phase: 'ready', canSpoil: true, kind: 'image', previewUrl: 'blob:x', spoiler,
    });
    const card = () => root.querySelector('.chat-composer__attachment');

    composer.setAttachments([photo(null)]);
    expect(card()?.className).not.toMatch(/--hiding|--showing/);
    composer.setAttachments([photo('sensivel')]);
    expect(card()?.classList.contains('chat-composer__attachment--hiding')).toBe(true);
    composer.setAttachments([photo('18plus')]);
    expect(card()?.className).not.toMatch(/--hiding|--showing/);
    composer.setAttachments([photo(null)]);
    expect(card()?.classList.contains('chat-composer__attachment--showing')).toBe(true);
  });

  it('um anexo que já chega oculto não anima', () => {
    const { composer, root } = mount({ onAttachmentSpoilerChange: vi.fn() });
    composer.setAttachments([{ id: 'a2', name: 'b.png', size: 1, phase: 'ready', canSpoil: true, kind: 'image', previewUrl: 'blob:y', spoiler: 'spoiler' }]);
    const card = root.querySelector('.chat-composer__attachment');
    expect(card?.classList.contains('chat-composer__attachment--spoiler')).toBe(true);
    expect(card?.classList.contains('chat-composer__attachment--hiding')).toBe(false);
  });
});
