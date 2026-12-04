/**
 * Menu de menções (@). Abre pelo botão (com campo de busca) ou ao digitar "@" no começo
 * da linha ou depois de um espaço. Com o menu aberto, setas, Enter, Tab e Escape são dele.
 */

import { caretAt, closestElement, h, liveRange, type Instance } from './core';
import { EDITOR_ATTRIBUTES, mentionToken, normalizeHexColor, type ParsedMention } from './format/message';
import type { MentionOption } from './types';

const MAX_RESULTS = 25;
const MAX_QUERY = 40;

export function createMentionElement(doc: Document, mention: ParsedMention, token: string, color?: string | null): HTMLElement {
  const span = doc.createElement('span');
  span.className = 'chat-composer__mention';
  span.setAttribute('contenteditable', 'false');
  span.setAttribute(EDITOR_ATTRIBUTES.mention, token);
  span.dataset.mentionKind = mention.kind;
  span.dataset.mentionId = mention.id;
  const safe = normalizeHexColor(color);
  if (safe) span.style.setProperty('--chat-composer-role-color', safe);
  span.textContent = `@${mention.name}`;
  return span;
}

function initials(name: string): string {
  return Array.from(name.trim().split(/\s+/u).map(word => Array.from(word)[0] ?? '').join('')).slice(0, 2).join('').toLocaleUpperCase('pt-BR');
}

function safeImage(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, 'https://invalid.local/');
    return ['http:', 'https:', 'blob:', 'data:'].includes(parsed.protocol) && (parsed.protocol !== 'data:' || url.startsWith('data:image/')) ? url : null;
  } catch {
    return null;
  }
}

/** Filtra por nome e usuário; pessoas antes de cargos; começo do nome antes de trecho no meio. */
export function filterMentions(options: readonly MentionOption[], query: string): MentionOption[] {
  const needle = query.trim().toLocaleLowerCase('pt-BR');
  const score = (option: MentionOption): number => {
    if (!needle) return 0;
    const name = option.name.toLocaleLowerCase('pt-BR');
    const username = (option.username ?? '').toLocaleLowerCase('pt-BR');
    if (name.startsWith(needle) || username.startsWith(needle)) return 1;
    if (name.includes(needle) || username.includes(needle)) return 2;
    return -1;
  };
  return options
    .map((option, index) => ({ option, index, score: score(option) }))
    .filter(item => item.score >= 0)
    .sort((a, b) => (a.option.kind === b.option.kind ? 0 : a.option.kind === 'user' ? -1 : 1) || a.score - b.score || a.index - b.index)
    .slice(0, MAX_RESULTS)
    .map(item => item.option);
}

interface InlineQuery { node: Text; start: number }

export class MentionMenu {
  readonly panel: HTMLDivElement;
  private readonly search: HTMLInputElement;
  private readonly list: HTMLDivElement;
  private readonly empty: HTMLParagraphElement;
  private options: readonly MentionOption[] = [];
  private results: MentionOption[] = [];
  private active = 0;
  private inline: InlineQuery | null = null;
  private mode: 'button' | 'inline' | null = null;
  private savedRange: Range | null = null;

  constructor(
    private readonly inst: Instance,
    private readonly editor: HTMLDivElement,
    private readonly trigger: HTMLButtonElement,
    private readonly onInsert: () => void,
    private readonly onOpen: () => void,
  ) {
    const { doc, t, signal, prefix } = inst;
    const searchId = `${prefix}-mention-search`;
    const listId = `${prefix}-mention-list`;
    this.panel = h(doc, 'div', { className: 'chat-composer__panel chat-composer__mention-panel', attrs: { id: `${prefix}-mention-panel`, role: 'dialog', 'aria-label': t('Mencionar na conversa') } });
    this.panel.hidden = true;
    const label = h(doc, 'label', { className: 'chat-composer__panel-title', text: t('Mencionar na conversa'), attrs: { for: searchId } });
    this.search = h(doc, 'input', { className: 'chat-composer__input', attrs: { id: searchId, placeholder: t('Buscar membro…'), autocomplete: 'off', role: 'combobox', 'aria-controls': listId, 'aria-expanded': 'true', 'aria-autocomplete': 'list' } });
    this.list = h(doc, 'div', { className: 'chat-composer__mention-list', attrs: { id: listId, role: 'listbox', 'aria-label': t('Membros e cargos') } });
    this.empty = h(doc, 'p', { className: 'chat-composer__panel-note', text: t('Nenhum membro encontrado.') });
    this.panel.append(label, this.search, this.list, this.empty);

    this.search.addEventListener('input', () => { this.render(this.search.value); }, { signal });
    this.search.addEventListener('keydown', event => { this.handleKey(event); }, { signal });
    this.list.addEventListener('pointerdown', event => { event.preventDefault(); }, { signal });
    this.list.addEventListener('click', event => {
      const option = (event.target as Element | null)?.closest<HTMLElement>('[data-mention-index]');
      const index = Number(option?.dataset.mentionIndex);
      const choice = this.results[index];
      if (choice) this.choose(choice);
    }, { signal });
  }

  get isOpen(): boolean { return this.mode !== null; }

  setOptions(options: readonly MentionOption[]): void {
    // O app pode ser JavaScript sem tipos: confere os dados em tempo de execução.
    this.options = options.filter(option => {
      const raw = option as unknown as Record<string, unknown>;
      return typeof raw.id === 'string' && typeof raw.name === 'string' && (raw.kind === 'user' || raw.kind === 'role');
    });
    if (this.mode === 'button') this.render(this.search.value);
    else if (this.mode === 'inline') this.update();
  }

  /** Pelo botão @: abre com busca. */
  openFromButton(range: Range | null): void {
    if (this.mode === 'button') { this.close(true); return; }
    this.onOpen();
    this.savedRange = range;
    this.mode = 'button';
    this.inline = null;
    this.panel.classList.remove('chat-composer__mention-panel--inline');
    this.search.hidden = false;
    this.search.value = '';
    this.panel.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    this.render('');
    this.search.focus();
  }

  /** Chamado a cada digitação: abre ao digitar "@" no lugar certo e acompanha a busca. */
  update(): void {
    const range = liveRange(this.editor);
    if (this.mode === 'button') return;
    if (!range?.collapsed || range.startContainer.nodeType !== 3) { if (this.mode === 'inline') this.close(false); return; }
    const node = range.startContainer as Text;
    if (closestElement(node)?.closest('code, pre, a, [contenteditable="false"]')) { if (this.mode === 'inline') this.close(false); return; }
    const before = node.data.slice(0, range.startOffset);
    const at = before.lastIndexOf('@');
    if (at < 0) { if (this.mode === 'inline') this.close(false); return; }
    const previous = at === 0 ? this.previousCharacter(node) : before[at - 1] ?? '';
    const query = before.slice(at + 1);
    // Só no começo da linha ou depois de um espaço ("email@site" não abre).
    if (!(previous === '' || /\s/.test(previous)) || query.length > MAX_QUERY || /\n/.test(query) || /\s\s/.test(query)) {
      if (this.mode === 'inline') this.close(false);
      return;
    }
    this.inline = { node, start: at };
    if (this.mode !== 'inline') {
      this.onOpen();
      this.mode = 'inline';
      this.panel.classList.add('chat-composer__mention-panel--inline');
      this.search.hidden = true;
      this.panel.hidden = false;
      this.trigger.setAttribute('aria-expanded', 'true');
      this.editor.setAttribute('aria-controls', this.list.id);
      this.editor.setAttribute('aria-autocomplete', 'list');
    }
    this.render(query);
    if (!this.results.length && /\s/.test(query)) this.close(false);
  }

  private previousCharacter(node: Text): string {
    let previous = node.previousSibling;
    while (previous?.nodeType === 3 && !(previous as Text).data) previous = previous.previousSibling;
    if (!previous) return '';
    if (previous.nodeType === 3) return (previous as Text).data.slice(-1);
    return (previous as Element).tagName === 'BR' ? '' : 'x';
  }

  private render(query: string): void {
    const { doc, t } = this.inst;
    this.results = filterMentions(this.options, query);
    this.active = 0;
    this.list.replaceChildren();
    this.results.forEach((option, index) => {
      const item = h(doc, 'div', { className: 'chat-composer__mention-option', attrs: { role: 'option', id: `${this.list.id}-${index}`, 'aria-selected': String(index === 0) } });
      item.dataset.mentionIndex = String(index);
      const avatar = h(doc, 'span', { className: 'chat-composer__mention-avatar', attrs: { 'aria-hidden': 'true' } });
      const image = option.kind === 'user' ? safeImage(option.avatar) : null;
      const color = normalizeHexColor(option.color);
      if (image) {
        const img = h(doc, 'img', { attrs: { alt: '', width: '28', height: '28', loading: 'lazy', referrerpolicy: 'no-referrer' } });
        img.src = image;
        avatar.append(img);
      } else {
        avatar.textContent = option.kind === 'role' ? '@' : initials(option.name);
      }
      if (color) avatar.style.setProperty('--chat-composer-role-color', color);
      if (option.kind === 'role') avatar.classList.add('chat-composer__mention-avatar--role');
      const text = h(doc, 'span', { className: 'chat-composer__mention-text' });
      const name = h(doc, 'span', { className: 'chat-composer__mention-name', text: option.name });
      if (color) name.style.setProperty('--chat-composer-role-color', color);
      text.append(name);
      const detail = option.kind === 'role' ? t('Cargo') : option.username ? `@${option.username}` : '';
      if (detail) text.append(h(doc, 'small', { text: detail }));
      item.append(avatar, text);
      this.list.append(item);
    });
    this.empty.hidden = this.results.length > 0;
    this.highlight();
  }

  private highlight(): void {
    [...this.list.children].forEach((item, index) => { item.setAttribute('aria-selected', String(index === this.active)); });
    const current = this.list.children[this.active];
    if (current) {
      if (typeof current.scrollIntoView === 'function') current.scrollIntoView({ block: 'nearest' });
      const owner = this.mode === 'inline' ? this.editor : this.search;
      owner.setAttribute('aria-activedescendant', current.id);
    }
  }

  /** Teclas do menu. Devolve true se a tecla foi dele. */
  handleKey(event: KeyboardEvent): boolean {
    if (!this.mode || event.isComposing) return false;
    const count = this.results.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count) this.active = (this.active + (event.key === 'ArrowDown' ? 1 : -1) + count) % count;
      this.highlight();
      return true;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
      const choice = this.results[this.active];
      if (!choice) { if (event.key === 'Enter' && this.mode === 'button') event.preventDefault(); return this.mode === 'button'; }
      event.preventDefault();
      this.choose(choice);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
      return true;
    }
    return false;
  }

  private choose(option: MentionOption): void {
    const { doc } = this.inst;
    const mention: ParsedMention = { name: option.name, kind: option.kind, id: option.id };
    const token = mentionToken(option.name, option.kind, option.id);
    const selo = createMentionElement(doc, { ...mention, name: token.slice(2, token.indexOf('](')) }, token, option.kind === 'role' ? option.color : null);
    const space = doc.createTextNode('\u00a0');
    let range: Range;
    if (this.mode === 'inline' && this.inline?.node.isConnected) {
      const caret = liveRange(this.editor);
      range = doc.createRange();
      range.setStart(this.inline.node, this.inline.start);
      if (caret?.startContainer === this.inline.node) range.setEnd(caret.startContainer, caret.startOffset);
      else range.setEnd(this.inline.node, this.inline.node.data.length);
    } else {
      this.editor.focus({ preventScroll: true });
      range = this.savedRange && this.editor.contains(this.savedRange.startContainer) ? this.savedRange : doc.createRange();
      if (range !== this.savedRange) { range.selectNodeContents(this.editor); range.collapse(false); }
    }
    range.deleteContents();
    range.insertNode(space);
    range.insertNode(selo);
    this.close(false);
    this.editor.focus({ preventScroll: true });
    caretAt(space, 1);
    this.onInsert();
  }

  close(focusTrigger: boolean): void {
    const wasButton = this.mode === 'button';
    this.mode = null;
    this.inline = null;
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.editor.removeAttribute('aria-controls');
    this.editor.removeAttribute('aria-autocomplete');
    this.editor.removeAttribute('aria-activedescendant');
    if (focusTrigger) {
      if (wasButton) this.trigger.focus(); else this.editor.focus({ preventScroll: true });
    }
  }
}
