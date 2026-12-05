/**
 * Histórico de mensagens da demonstração (fora da biblioteca: o TottemCamp tem a lista dele).
 *
 * Agrupa mensagens seguidas do mesmo autor, no mesmo contexto, com até 10 minutos entre
 * elas e no mesmo dia do fuso exibido. Respostas e citações sempre começam um grupo.
 * Sem prévias de link: nada de miniaturas externas nem serviços de terceiros.
 *
 * A resposta mostra a seta e o trecho da mensagem original; o clique leva até ela. As reações são
 * botões: o clique põe ou tira a reação de quem está usando (o app guarda o estado).
 */

import { createIcon } from '../src/icons';

const TEN_MINUTES = 10 * 60 * 1000;

export interface ListAuthor {
  id?: string | number | null | undefined;
  name?: string | undefined;
  initials?: string | undefined;
  avatarUrl?: string | null | undefined;
}

export interface ListReaction {
  emoji: string;
  count: number;
  label?: string | undefined;
  /** Quem está usando reagiu com este emoji. */
  mine?: boolean | undefined;
}

export interface ListMessage {
  id?: string | undefined;
  author?: ListAuthor | undefined;
  createdAt: string | number | Date;
  /** Canal, conversa direta, grupo… Mensagens de contextos diferentes nunca se juntam. */
  contextId?: string | undefined;
  /** Texto no formato gravado do compositor. */
  value?: string | undefined;
  replyTo?: { id?: string | undefined; authorName?: string | undefined; text?: string | undefined } | null | undefined;
  isQuotedReply?: boolean | undefined;
  reactions?: readonly ListReaction[] | undefined;
  edited?: boolean | undefined;
}

export interface GroupOptions { timeZone?: string | undefined }

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function dayOf(value: number, timeZone: string | undefined): string {
  const key = timeZone ?? 'local';
  let formatter = dayFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { ...(timeZone ? { timeZone } : {}), year: 'numeric', month: '2-digit', day: '2-digit' });
    dayFormatters.set(key, formatter);
  }
  return formatter.format(value);
}

/** Se a mensagem abre um grupo novo. `previous` pode vir de fora da janela visível. */
export function startsMessageGroup(message: ListMessage, previous: ListMessage | null | undefined, { timeZone }: GroupOptions = {}): boolean {
  if (!previous || message.replyTo || message.isQuotedReply) return true;
  const author = message.author?.id;
  const previousAuthor = previous.author?.id;
  if (author == null || previousAuthor == null || String(author) !== String(previousAuthor)) return true;
  if ((message.contextId ?? '') !== (previous.contextId ?? '')) return true;
  const currentTime = new Date(message.createdAt).getTime();
  const previousTime = new Date(previous.createdAt).getTime();
  if (!Number.isFinite(currentTime) || !Number.isFinite(previousTime)) return true;
  const interval = currentTime - previousTime;
  return interval < 0 || interval > TEN_MINUTES || dayOf(currentTime, timeZone) !== dayOf(previousTime, timeZone);
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function initials(name: string): string {
  return name.trim().split(/\s+/u).map(word => Array.from(word)[0] ?? '').join('').slice(0, 2).toLocaleUpperCase('pt-BR');
}

function avatarUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value, document.baseURI);
    return ['http:', 'https:', 'blob:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

type Prepared<M extends ListMessage> = M & { id: string; isQuotedReply: boolean };

export interface MessageListOptions<M extends ListMessage> {
  /** Conteúdo da mensagem (o padrão é o texto puro do valor). */
  renderContent?: ((message: M) => HTMLElement) | undefined;
  renderAttachments?: ((message: M) => HTMLElement | null) | undefined;
  /** Botões que aparecem ao passar o mouse (responder, editar…). */
  renderActions?: ((message: M) => HTMLElement | null) | undefined;
  timeZone?: string | undefined;
}

/** Quanto tempo a mensagem original fica destacada depois de ir até ela. */
const HIGHLIGHT_MS = 2000;

export class MessageList<M extends ListMessage = ListMessage> {
  private messages: Prepared<M>[] = [];
  private readonly rows = new Map<string, HTMLElement>();
  private previousMessage: M | null = null;
  private readonly timeFormat: Intl.DateTimeFormat;
  private readonly dateFormat: Intl.DateTimeFormat;

  constructor(readonly root: HTMLElement, private readonly options: MessageListOptions<M> = {}) {
    const zone = options.timeZone ? { timeZone: options.timeZone } : {};
    this.timeFormat = new Intl.DateTimeFormat('pt-BR', { ...zone, hour: '2-digit', minute: '2-digit' });
    this.dateFormat = new Intl.DateTimeFormat('pt-BR', { ...zone, dateStyle: 'long', timeStyle: 'short' });
    // Clicar no trecho da mensagem respondida leva até a original.
    root.addEventListener('click', event => {
      const reply = (event.target as Element | null)?.closest<HTMLElement>('.message-reply[data-reply-to]');
      if (reply?.dataset.replyTo) this.scrollToMessage(reply.dataset.replyTo);
    });
  }

  /** Rola até a mensagem e a destaca por um instante. Devolve false se ela não está na lista. */
  scrollToMessage(id: string): boolean {
    const row = this.rows.get(id);
    if (!row) return false;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    row.tabIndex = -1;
    row.focus({ preventScroll: true });
    row.classList.remove('message--highlight');
    row.getBoundingClientRect(); // recomeça a animação se a pessoa clicar de novo
    row.classList.add('message--highlight');
    window.setTimeout(() => { row.classList.remove('message--highlight'); }, HIGHLIGHT_MS);
    return true;
  }

  get items(): readonly M[] { return this.messages; }

  find(id: string): M | undefined { return this.messages.find(message => message.id === id); }

  private prepare(message: M): Prepared<M> {
    return {
      ...message,
      id: message.id ?? crypto.randomUUID(),
      isQuotedReply: Boolean(message.isQuotedReply || message.replyTo || /<blockquote[\s>]/i.test(message.value ?? '')),
    };
  }

  private group(row: HTMLElement, message: M, previous: M | null | undefined): void {
    const start = startsMessageGroup(message, previous, { timeZone: this.options.timeZone });
    row.dataset.groupStart = String(start);
    row.classList.toggle('message--group-start', start);
    row.classList.toggle('message--continuation', !start);
    for (const [selector, hidden] of [['.message-avatar', !start], ['.message-meta', !start], ['.message-time-compact', start]] as const) {
      const part = row.querySelector<HTMLElement>(selector);
      if (part) part.hidden = hidden;
    }
  }

  private create(message: Prepared<M>, previous: M | null | undefined): HTMLElement {
    const row = node('article', 'message');
    row.dataset.messageId = message.id;
    const authorName = message.author?.name ?? 'Participante';
    const date = new Date(message.createdAt);
    const validDate = Number.isFinite(date.getTime());
    const clock = validDate ? this.timeFormat.format(date) : '—';
    const fullDate = validDate ? this.dateFormat.format(date) : 'Horário indisponível';
    row.setAttribute('aria-label', `${authorName}, ${fullDate}`);

    const avatar = node('span', 'message-avatar', message.author?.initials ?? initials(authorName));
    avatar.setAttribute('aria-hidden', 'true');
    const url = avatarUrl(message.author?.avatarUrl);
    if (url) {
      const image = document.createElement('img');
      image.src = url;
      image.alt = '';
      image.width = 40;
      image.height = 40;
      avatar.replaceChildren(image);
    }

    const body = node('div', 'message-body');
    const meta = node('div', 'message-meta');
    const time = node('time', 'message-time', clock);
    time.title = fullDate;
    if (validDate) time.dateTime = date.toISOString();
    meta.append(node('strong', 'message-author', authorName), time);
    body.append(meta);

    if (message.replyTo) {
      // A seta roxa aponta para o trecho da mensagem original; o clique leva até ela.
      const target = message.replyTo.id;
      const reply = target ? node('button', 'message-reply') : node('div', 'message-reply');
      const replyAuthor = message.replyTo.authorName ?? 'Resposta';
      const arrow = createIcon(document, 'reply');
      arrow.classList.add('message-reply-arrow');
      const text = node('span', 'message-reply-text');
      text.append(node('strong', '', replyAuthor), message.replyTo.text ? ` · ${message.replyTo.text}` : ' à mensagem anterior');
      reply.append(arrow, text);
      if (reply instanceof HTMLButtonElement && target) {
        reply.type = 'button';
        reply.dataset.replyTo = target;
        reply.title = 'Ir para a mensagem original';
        reply.setAttribute('aria-label', `Ir para a mensagem de ${replyAuthor}${message.replyTo.text ? `: ${message.replyTo.text}` : ''}`);
      }
      body.append(reply);
    }

    const content = this.options.renderContent ? this.options.renderContent(message) : node('div', 'rich-text', message.value ?? '');
    content.classList.add('message-content');
    if (message.edited) content.append(node('span', 'message-edited', ' (editada)'));
    body.append(content);

    const attachments = this.options.renderAttachments?.(message);
    if (attachments) body.append(attachments);

    if (message.reactions?.length) {
      const reactions = node('div', 'message-reactions');
      reactions.setAttribute('role', 'group');
      reactions.setAttribute('aria-label', 'Reações');
      for (const reaction of message.reactions) {
        const count = Math.floor(reaction.count);
        if (!Number.isFinite(count) || count <= 0) continue;
        // Botão: o clique põe ou tira a reação de quem está usando.
        const badge = node('button', 'message-reaction');
        badge.type = 'button';
        badge.dataset.action = 'react';
        badge.dataset.id = message.id;
        badge.dataset.emoji = reaction.emoji;
        const mine = reaction.mine === true;
        badge.setAttribute('aria-pressed', String(mine));
        const name = reaction.label ?? reaction.emoji;
        badge.setAttribute('aria-label', `${name}: ${String(count)} ${count === 1 ? 'reação' : 'reações'}${mine ? ', inclusive a sua' : ''}`);
        badge.title = mine ? `Tirar sua reação (${name})` : `Reagir com ${name}`;
        badge.append(node('span', 'message-reaction-emoji', reaction.emoji), node('span', 'message-reaction-count', String(count)));
        reactions.append(badge);
      }
      if (reactions.hasChildNodes()) {
        // Ao lado das reações, o botão para escolher outra.
        const add = node('button', 'message-reaction message-reaction--add');
        add.type = 'button';
        add.dataset.action = 'react-menu';
        add.dataset.id = message.id;
        add.title = 'Adicionar reação';
        add.setAttribute('aria-label', 'Adicionar reação');
        add.append(createIcon(document, 'smile'));
        reactions.append(add);
        body.append(reactions);
      }
    }

    const compact = node('time', 'message-time-compact', clock);
    compact.setAttribute('aria-hidden', 'true');
    compact.title = fullDate;
    if (validDate) compact.dateTime = date.toISOString();

    row.append(avatar, compact, body);
    const actions = this.options.renderActions?.(message);
    if (actions) {
      actions.classList.add('message-actions');
      row.append(actions);
    }
    this.group(row, message, previous);
    this.rows.set(message.id, row);
    return row;
  }

  replace(messages: readonly M[], { previousMessage = null }: { previousMessage?: M | null } = {}): void {
    this.rows.clear();
    this.messages = [];
    this.previousMessage = previousMessage;
    const fragment = document.createDocumentFragment();
    for (const value of messages) {
      const message = this.prepare(value);
      if (this.rows.has(message.id)) continue;
      fragment.append(this.create(message, this.messages.at(-1) ?? this.previousMessage));
      this.messages.push(message);
    }
    this.root.replaceChildren(fragment);
    this.root.hidden = !this.messages.length;
  }

  append(messages: readonly M[], { scrollToBottom = false }: { scrollToBottom?: boolean } = {}): void {
    const pinned = !this.messages.length || this.root.scrollHeight - this.root.clientHeight - this.root.scrollTop <= 4;
    const fragment = document.createDocumentFragment();
    for (const value of messages) {
      const message = this.prepare(value);
      if (this.rows.has(message.id)) continue;
      fragment.append(this.create(message, this.messages.at(-1) ?? this.previousMessage));
      this.messages.push(message);
    }
    this.root.hidden = !this.messages.length;
    this.root.append(fragment);
    if (pinned || scrollToBottom) this.root.scrollTop = this.root.scrollHeight;
  }

  /** Troca uma mensagem já exibida (edição), mantendo o agrupamento. */
  update(message: M): void {
    const index = this.messages.findIndex(item => item.id === message.id);
    const current = this.messages[index];
    const row = current ? this.rows.get(current.id) : undefined;
    if (!current || !row) return;
    const prepared = this.prepare({ ...current, ...message });
    this.messages[index] = prepared;
    row.replaceWith(this.create(prepared, this.messages[index - 1] ?? this.previousMessage));
  }

  prepend(messages: readonly M[], { previousMessage = null }: { previousMessage?: M | null } = {}): void {
    const viewport = this.root.getBoundingClientRect();
    const anchor = this.messages.map(message => this.rows.get(message.id)).find(row => {
      if (!row) return false;
      const box = row.getBoundingClientRect();
      return box.bottom >= viewport.top && box.top <= viewport.bottom;
    });
    const anchorTop = anchor?.getBoundingClientRect().top;
    const first = this.messages[0];
    const incoming: Prepared<M>[] = [];
    const fragment = document.createDocumentFragment();
    this.previousMessage = previousMessage;
    for (const value of messages) {
      const message = this.prepare(value);
      if (this.rows.has(message.id)) continue;
      fragment.append(this.create(message, incoming.at(-1) ?? this.previousMessage));
      incoming.push(message);
    }
    this.messages.unshift(...incoming);
    this.root.prepend(fragment);
    this.root.hidden = !this.messages.length;
    const firstRow = first ? this.rows.get(first.id) : undefined;
    if (first && firstRow) this.group(firstRow, first, incoming.at(-1) ?? this.previousMessage);
    if (anchor && anchorTop !== undefined) this.root.scrollTop += anchor.getBoundingClientRect().top - anchorTop;
  }

  clear(): void { this.replace([]); }
}
