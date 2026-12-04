/**
 * Cartões de anexo desenhados a partir do estado que o app manda (setAttachments).
 * O compositor não lê, não valida e não envia arquivos: só mostra e repassa as ações.
 */

import { button, extensionLabel, h, sizeLabel, type Instance } from './core';
import { SPOILER_TYPES, type SpoilerType } from './format/message';
import { createIcon } from './icons';
import type { ComposerAttachment } from './types';

const IMAGE_EXTENSIONS = /\.(jpe?g|png|gif|webp)$/i;

export function isImageAttachment(item: ComposerAttachment): boolean {
  return Boolean(item.previewUrl) && IMAGE_EXTENSIONS.test(item.name);
}

export interface AttachmentHandlers {
  openPicker(): void;
  remove?: ((id: string) => void) | undefined;
  preview?: ((id: string) => void) | undefined;
  edit?: ((item: ComposerAttachment) => void) | undefined;
  spoilerChange?: ((active: boolean, type: SpoilerType) => void) | undefined;
}

export class AttachmentTray {
  readonly element: HTMLDivElement;
  private readonly cards: HTMLDivElement;
  private readonly spoilerGroup: HTMLDivElement;
  private items: readonly ComposerAttachment[] = [];
  private spoiler: { active: boolean; type: SpoilerType } = { active: false, type: 'spoiler' };
  private disabled = false;

  constructor(private readonly inst: Instance, private readonly maxAttachments: number, private readonly handlers: AttachmentHandlers) {
    const { doc, t } = inst;
    this.element = h(doc, 'div', { className: 'chat-composer__attachments', attrs: { role: 'group', 'aria-label': t('Arquivos anexados') } });
    this.element.hidden = true;
    this.cards = h(doc, 'div', { className: 'chat-composer__attachment-list' });
    this.spoilerGroup = h(doc, 'div', { className: 'chat-composer__attachment-spoiler', attrs: { role: 'group', 'aria-label': t('Aviso nos anexos') } });
    this.spoilerGroup.hidden = true;
    this.element.append(this.cards, this.spoilerGroup);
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

  setSpoiler(active: boolean, type: SpoilerType): void {
    this.spoiler = { active, type };
    this.renderSpoiler();
  }

  setDisabled(disabled: boolean): void {
    this.disabled = disabled;
    this.element.querySelectorAll('button').forEach(node => { node.disabled = disabled || node.dataset.locked === 'true'; });
  }

  private render(): void {
    const { doc, t } = this.inst;
    this.cards.replaceChildren();
    this.element.hidden = this.items.length === 0;
    for (const item of this.items) this.cards.append(this.card(item));
    if (this.items.length && this.items.length < this.maxAttachments) {
      const add = h(doc, 'button', { className: 'chat-composer__attachment-drop', attrs: { type: 'button' } });
      add.append(createIcon(doc, 'upload'), h(doc, 'strong', { text: t('Adicionar arquivos') }), h(doc, 'small', { text: t('Até {count} arquivos por mensagem', { count: this.maxAttachments }) }));
      add.addEventListener('click', () => { this.handlers.openPicker(); }, { signal: this.inst.signal });
      this.cards.append(add);
    }
    this.renderSpoiler();
    this.setDisabled(this.disabled);
  }

  private card(item: ComposerAttachment): HTMLElement {
    const { doc, t, signal } = this.inst;
    const card = h(doc, 'div', { className: 'chat-composer__attachment', attrs: { role: 'group', 'aria-label': item.name } });
    card.dataset.phase = item.phase;
    card.dataset.attachmentId = item.id;
    if (this.spoiler.active && item.canSpoil) card.classList.add('chat-composer__attachment--spoiler');

    const thumb = h(doc, 'div', { className: 'chat-composer__attachment-thumb' });
    if (item.previewUrl && isImageAttachment(item)) {
      const image = h(doc, 'img', { attrs: { alt: '', draggable: 'false' } });
      image.src = item.previewUrl;
      image.addEventListener('error', () => { image.replaceWith(this.fileIcon(item.name)); }, { once: true, signal });
      thumb.append(image);
    } else {
      thumb.append(this.fileIcon(item.name));
    }

    const tools = h(doc, 'div', { className: 'chat-composer__attachment-tools' });
    const editable = this.handlers.edit && isImageAttachment(item) && item.phase === 'ready';
    if (this.handlers.preview) {
      const preview = button(this.inst, { label: t('Visualizar {name}', { name: item.name }), title: t('Visualizar'), icon: 'eye', className: 'chat-composer__attachment-tool' });
      preview.addEventListener('click', () => { this.handlers.preview?.(item.id); }, { signal });
      tools.append(preview);
    }
    if (editable) {
      const edit = button(this.inst, { label: t('Marcar imagem {name}', { name: item.name }), title: t('Marcar imagem'), icon: 'pencil', className: 'chat-composer__attachment-tool' });
      edit.addEventListener('click', () => { this.handlers.edit?.(item); }, { signal });
      tools.append(edit);
    }
    if (this.handlers.remove) {
      const remove = button(this.inst, { label: t('Remover {name}', { name: item.name }), title: t('Remover'), icon: 'trash', className: 'chat-composer__attachment-tool chat-composer__attachment-tool--remove' });
      remove.addEventListener('click', () => {
        const index = this.items.findIndex(entry => entry.id === item.id);
        this.handlers.remove?.(item.id);
        // Leva o foco ao próximo cartão (ou ao botão de anexar) quando o app redesenha.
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
    else status.textContent = sizeLabel(item.size);
    info.append(status);

    card.append(thumb, tools, info);
    return card;
  }

  private fileIcon(name: string): HTMLElement {
    const { doc } = this.inst;
    const icon = h(doc, 'span', { className: 'chat-composer__file-icon', attrs: { 'aria-hidden': 'true' } });
    icon.append(createIcon(doc, 'file'), h(doc, 'b', { text: extensionLabel(name) }));
    return icon;
  }

  private renderSpoiler(): void {
    const { doc, t, signal } = this.inst;
    const visible = this.items.some(item => item.canSpoil);
    this.spoilerGroup.hidden = !visible;
    this.spoilerGroup.replaceChildren();
    if (!visible) return;
    this.spoilerGroup.append(h(doc, 'span', { className: 'chat-composer__attachment-spoiler-label', text: t('Aviso nos anexos') }));
    const labels: Record<SpoilerType | 'none', string> = { none: t('Nenhum'), spoiler: t('Spoiler'), sensivel: t('Sensível'), '18plus': t('18+') };
    for (const type of ['none', ...SPOILER_TYPES] as const) {
      const pressed = type === 'none' ? !this.spoiler.active : this.spoiler.active && this.spoiler.type === type;
      const option = h(doc, 'button', { className: 'chat-composer__chip', text: labels[type], attrs: { type: 'button', 'aria-pressed': String(pressed) } });
      option.addEventListener('click', () => {
        const active = type !== 'none';
        const next: SpoilerType = type === 'none' ? this.spoiler.type : type;
        this.spoiler = { active, type: next };
        this.render();
        this.handlers.spoilerChange?.(active, next);
      }, { signal });
      this.spoilerGroup.append(option);
    }
    this.spoilerGroup.querySelectorAll('button').forEach(node => { node.disabled = this.disabled; });
  }
}
