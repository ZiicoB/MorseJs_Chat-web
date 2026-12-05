/**
 * Cartões de anexo desenhados a partir do estado que o app manda (setAttachments).
 * O compositor não lê, não valida e não envia arquivos: só mostra e repassa as ações.
 *
 * Cada cartão tem a prévia (imagem, primeiro quadro do vídeo, miniatura do YouTube, primeira
 * página do PDF ou primeiras linhas do texto) e, na barrinha, o olho (ocultar como Spoiler,
 * Sensível ou 18+, por anexo), o lápis (marcar imagem) e a lixeira.
 */

import { button, extensionLabel, h, sizeLabel, type Instance } from './core';
import { filePreview, previewKind } from './filePreview';
import { SPOILER_TYPES, type SpoilerType } from './format/message';
import { createIcon } from './icons';
import { kindFromName, linkHost, youtubeId, youtubeThumbnail, type AttachmentKind } from './linkAttachment';
import type { Message } from './messages';
import { setupSpoilerDust } from './spoilerDust';
import type { ComposerAttachment } from './types';

/** Tipo do anexo: o que o app mandou ou, sem isso, a extensão do nome. */
export function attachmentKind(item: ComposerAttachment): AttachmentKind {
  return item.kind ?? kindFromName(item.name) ?? 'file';
}

export function isImageAttachment(item: ComposerAttachment): boolean {
  return Boolean(item.previewUrl) && attachmentKind(item) === 'image';
}

export const SPOILER_LABELS: Record<SpoilerType, Message> = { spoiler: 'Spoiler', sensivel: 'Sensível', '18plus': '18+' };

export interface AttachmentHandlers {
  remove?: ((id: string) => void) | undefined;
  edit?: ((item: ComposerAttachment) => void) | undefined;
  /** Tipo de ocultar escolhido para um anexo (null tira o ocultar). */
  spoilerChange?: ((id: string, type: SpoilerType | null) => void) | undefined;
}

export class AttachmentTray {
  readonly element: HTMLDivElement;
  private readonly cards: HTMLDivElement;
  private readonly menu: HTMLDivElement;
  private items: readonly ComposerAttachment[] = [];
  private disabled = false;
  /** Anexo cujo menu de ocultar está aberto. */
  private menuFor: string | null = null;
  /** Depois de redesenhar, o foco volta ao olho deste anexo. */
  private focusEye: string | null = null;
  /** Tipo de ocultar de cada anexo no último desenho: para animar o borrão ao ligar e ao desligar. */
  private lastSpoiler = new Map<string, SpoilerType | null>();

  constructor(private readonly inst: Instance, private readonly handlers: AttachmentHandlers) {
    const { doc, t, signal } = inst;
    this.element = h(doc, 'div', { className: 'chat-composer__attachments', attrs: { role: 'group', 'aria-label': t('Arquivos anexados') } });
    this.element.hidden = true;
    this.cards = h(doc, 'div', { className: 'chat-composer__attachment-list' });
    this.menu = h(doc, 'div', { className: 'chat-composer__panel chat-composer__attachment-menu', attrs: { role: 'group', 'aria-label': t('Tipos de ocultar') } });
    this.menu.hidden = true;
    this.element.append(this.cards, this.menu);
    // Anexos ocultos, como no fórum: borrados, com partículas brancas; o mouse clareia um pouco.
    setupSpoilerDust({
      host: this.element,
      area: this.cards,
      signal,
      selector: '.chat-composer__attachment--spoiler .chat-composer__attachment-thumb',
      media: true,
      card: '.chat-composer__attachment',
      veil: '.chat-composer__attachment-veil',
      entering: '.chat-composer__attachment--hiding',
    });
    this.menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.closeMenu(true); }
    }, { signal });
    doc.addEventListener('pointerdown', event => {
      if (this.menu.hidden) return;
      const target = event.target;
      if (!(target instanceof Node) || this.menu.contains(target)) return;
      if (target instanceof Element && target.closest('.chat-composer__attachment-tool--spoiler')) return;
      this.closeMenu(false);
    }, { signal });
  }

  get list(): readonly ComposerAttachment[] { return this.items; }

  /** Envio bloqueado enquanto algum anexo está em análise ou com erro. */
  blocksSubmit(): boolean {
    return this.items.some(item => item.phase === 'analyzing' || item.phase === 'error');
  }

  hasSendable(): boolean {
    return this.items.length > 0;
  }

  set(items: readonly ComposerAttachment[]): void {
    this.items = [...items];
    this.render();
  }

  setDisabled(disabled: boolean): void {
    this.disabled = disabled;
    this.element.querySelectorAll('button').forEach(node => { node.disabled = disabled || node.dataset.locked === 'true'; });
    if (disabled) this.closeMenu(false);
  }

  private render(): void {
    this.closeMenu(false);
    this.cards.replaceChildren();
    this.element.hidden = this.items.length === 0;
    for (const item of this.items) this.cards.append(this.card(item));
    this.lastSpoiler = new Map(this.items.map(item => [item.id, item.spoiler ?? null]));
    this.setDisabled(this.disabled);
    if (this.focusEye) {
      const id = this.focusEye;
      this.focusEye = null;
      this.eyeOf(id)?.focus();
    }
  }

  private eyeOf(id: string): HTMLButtonElement | null {
    return [...this.cards.querySelectorAll<HTMLButtonElement>('.chat-composer__attachment-tool--spoiler')].find(node => node.dataset.attachmentId === id) ?? null;
  }

  private card(item: ComposerAttachment): HTMLElement {
    const { doc, t, signal } = this.inst;
    const card = h(doc, 'div', { className: 'chat-composer__attachment', attrs: { role: 'group', 'aria-label': item.name } });
    card.dataset.phase = item.phase;
    card.dataset.attachmentId = item.id;
    const spoiler = item.spoiler ?? null;
    if (spoiler) card.classList.add('chat-composer__attachment--spoiler');
    // O cartão é desenhado de novo: a classe anima o borrão entrando (ou saindo) uma vez.
    const before = this.lastSpoiler.get(item.id);
    if (before !== undefined && !before && spoiler) card.classList.add('chat-composer__attachment--hiding');
    if (before && !spoiler) card.classList.add('chat-composer__attachment--showing');

    const thumb = h(doc, 'div', { className: 'chat-composer__attachment-thumb' });
    const preview = h(doc, 'div', { className: 'chat-composer__attachment-preview' });
    thumb.append(preview);
    this.fillPreview(item, preview, thumb);
    if (spoiler) {
      const veil = h(doc, 'span', { className: 'chat-composer__attachment-veil', attrs: { 'aria-hidden': 'true' } });
      veil.append(h(doc, 'span', { className: 'chat-composer__spoiler-label', text: t(SPOILER_LABELS[spoiler]) }));
      thumb.append(veil);
    }

    const tools = h(doc, 'div', { className: 'chat-composer__attachment-tools' });
    if (this.handlers.spoilerChange && item.canSpoil) {
      const eye = button(this.inst, {
        label: spoiler ? t('Ocultar {name}: {tipo}', { name: item.name, tipo: t(SPOILER_LABELS[spoiler]) }) : t('Ocultar {name}', { name: item.name }),
        title: spoiler ? t(SPOILER_LABELS[spoiler]) : t('Ocultar'),
        icon: 'eyeOff',
        className: 'chat-composer__attachment-tool chat-composer__attachment-tool--spoiler',
      });
      eye.dataset.attachmentId = item.id;
      eye.setAttribute('aria-pressed', String(Boolean(spoiler)));
      eye.setAttribute('aria-haspopup', 'true');
      eye.setAttribute('aria-expanded', 'false');
      eye.addEventListener('click', () => {
        if (this.menuFor === item.id) this.closeMenu(true);
        else this.openMenu(item, eye);
      }, { signal });
      tools.append(eye);
    }
    if (this.handlers.edit && isImageAttachment(item) && item.phase === 'ready') {
      const edit = button(this.inst, { label: t('Marcar imagem {name}', { name: item.name }), title: t('Marcar imagem'), icon: 'pencil', className: 'chat-composer__attachment-tool' });
      edit.addEventListener('click', () => { this.handlers.edit?.(item); }, { signal });
      tools.append(edit);
    }
    if (this.handlers.remove) {
      const remove = button(this.inst, { label: t('Remover {name}', { name: item.name }), title: t('Remover'), icon: 'trash', className: 'chat-composer__attachment-tool chat-composer__attachment-tool--remove' });
      remove.addEventListener('click', () => {
        const index = this.items.findIndex(entry => entry.id === item.id);
        this.handlers.remove?.(item.id);
        // Leva o foco ao próximo cartão quando o app redesenha.
        queueMicrotask(() => {
          const next = this.cards.querySelectorAll<HTMLButtonElement>('.chat-composer__attachment-tool--remove')[Math.min(index, this.items.length - 1)];
          next?.focus();
        });
      }, { signal });
      tools.append(remove);
    }

    const info = h(doc, 'div', { className: 'chat-composer__attachment-info' });
    info.append(h(doc, 'span', { className: 'chat-composer__attachment-name', text: item.name, attrs: { title: item.name } }));
    const status = h(doc, 'small', { className: 'chat-composer__attachment-status', attrs: { 'aria-live': 'polite' } });
    if (item.phase === 'analyzing') status.textContent = t('Analisando…');
    else if (item.phase === 'uploading') status.textContent = t('Enviando…');
    else if (item.phase === 'error') { status.textContent = item.error ?? t('Não foi possível anexar este arquivo.'); status.classList.add('chat-composer__attachment-status--error'); }
    else status.textContent = (item.url && linkHost(item.url)) || sizeLabel(item.size);
    info.append(status);

    card.append(thumb, tools, info);
    return card;
  }

  /** Prévia do anexo: mídia, miniatura do YouTube, primeira página do PDF, texto ou o ícone. */
  private fillPreview(item: ComposerAttachment, preview: HTMLElement, thumb: HTMLElement): void {
    const { doc, signal } = this.inst;
    const kind = attachmentKind(item);
    const src = item.previewUrl ?? item.url;
    const fallback = () => {
      preview.replaceChildren(this.fileIcon(item.name));
      thumb.querySelector('.chat-composer__attachment-play')?.remove();
    };
    const play = () => {
      const badge = h(doc, 'span', { className: 'chat-composer__attachment-play', attrs: { 'aria-hidden': 'true' } });
      badge.append(createIcon(doc, 'play'));
      thumb.append(badge);
    };
    const image = (url: string) => {
      const node = h(doc, 'img', { attrs: { alt: '', draggable: 'false' } });
      node.addEventListener('error', fallback, { once: true, signal });
      node.src = url;
      preview.replaceChildren(node);
    };

    const video = kind === 'video' && src ? youtubeId(src) : null;
    if (kind === 'image' && src) { image(src); return; }
    if (video) { image(youtubeThumbnail(video)); play(); return; }
    if (kind === 'video' && src) {
      // Prévia do vídeo: o primeiro quadro, sem som, com o selo de play.
      const node = h(doc, 'video', { attrs: { 'aria-hidden': 'true', playsinline: '', preload: 'metadata' } });
      node.muted = true;
      node.addEventListener('error', fallback, { once: true, signal });
      node.src = src;
      preview.replaceChildren(node);
      play();
      return;
    }
    fallback();
    if (!src || !previewKind(item.name, src)) return;
    // PDF e texto: a prévia chega depois; até lá (ou sem permissão do site), fica o ícone.
    void filePreview(doc, src, item.name).then(result => {
      if (!result || !preview.isConnected || signal.aborted) return;
      if (result.kind === 'image') { image(result.url); return; }
      const text = h(doc, 'pre', { className: 'chat-composer__attachment-text', text: result.text, attrs: { 'aria-hidden': 'true' } });
      preview.replaceChildren(text);
    });
  }

  private fileIcon(name: string): HTMLElement {
    const { doc } = this.inst;
    const icon = h(doc, 'span', { className: 'chat-composer__file-icon', attrs: { 'aria-hidden': 'true' } });
    icon.append(createIcon(doc, 'file'), h(doc, 'b', { text: extensionLabel(name) }));
    return icon;
  }

  // Menu de ocultar ------------------------------------------------------------------

  private openMenu(item: ComposerAttachment, eye: HTMLButtonElement): void {
    const { doc, t, signal } = this.inst;
    this.closeMenu(false);
    this.menuFor = item.id;
    const current = item.spoiler ?? null;
    this.menu.replaceChildren();
    const choose = (type: SpoilerType | null) => {
      this.focusEye = item.id;
      this.closeMenu(false);
      this.handlers.spoilerChange?.(item.id, type);
      // Se o app não redesenhar, o foco volta ao olho mesmo assim.
      queueMicrotask(() => { if (this.focusEye === item.id) { this.focusEye = null; this.eyeOf(item.id)?.focus(); } });
    };
    for (const type of SPOILER_TYPES) {
      const option = h(doc, 'button', { className: 'chat-composer__menu-item', text: t(SPOILER_LABELS[type]), attrs: { type: 'button', 'aria-pressed': String(current === type) } });
      option.addEventListener('click', () => { choose(type); }, { signal });
      this.menu.append(option);
    }
    if (current) {
      const clear = h(doc, 'button', { className: 'chat-composer__menu-item', text: t('Remover ocultar'), attrs: { type: 'button' } });
      clear.addEventListener('click', () => { choose(null); }, { signal });
      this.menu.append(clear);
    }
    this.menu.hidden = false;
    eye.setAttribute('aria-expanded', 'true');
    // Logo abaixo do olho, sem passar da borda direita da bandeja.
    const host = this.element.getBoundingClientRect();
    const anchor = eye.getBoundingClientRect();
    const width = this.menu.offsetWidth;
    const left = Math.max(0, Math.min(anchor.left - host.left, host.width - width));
    this.menu.style.left = `${String(left)}px`;
    this.menu.style.top = `${String(anchor.bottom - host.top + 4)}px`;
    this.menu.querySelector<HTMLButtonElement>('button')?.focus();
  }

  private closeMenu(focusEye: boolean): void {
    if (this.menu.hidden && this.menuFor === null) return;
    const id = this.menuFor;
    this.menuFor = null;
    this.menu.hidden = true;
    this.menu.replaceChildren();
    if (!id) return;
    const eye = this.eyeOf(id);
    eye?.setAttribute('aria-expanded', 'false');
    if (focusEye) eye?.focus();
  }
}
