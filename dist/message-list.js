const TEN_MINUTES = 10 * 60 * 1000;
const dateFormatters = new Map();
function dayOf(value, timeZone) {
  const key = timeZone || 'local';
  if (!dateFormatters.has(key)) dateFormatters.set(key, new Intl.DateTimeFormat('en-CA', {
    ...(timeZone ? { timeZone } : {}), year: 'numeric', month: '2-digit', day: '2-digit',
  }));
  return dateFormatters.get(key).format(value);
}

export function startsMessageGroup(message, previous, { timeZone } = {}) {
  if (!previous || message.replyTo || message.isQuotedReply) return true;
  const author = message.author?.id;
  if (author == null || previous.author?.id == null || String(author) !== String(previous.author.id)) return true;
  if ((message.contextId ?? message.channel ?? '') !== (previous.contextId ?? previous.channel ?? '')) return true;
  const currentTime = new Date(message.createdAt).getTime(), previousTime = new Date(previous.createdAt).getTime();
  if (!Number.isFinite(currentTime) || !Number.isFinite(previousTime)) return true;
  const interval = currentTime - previousTime;
  return interval < 0 || interval > TEN_MINUTES || dayOf(currentTime, timeZone) !== dayOf(previousTime, timeZone);
}

function node(tag, className, text) {
  const element = document.createElement(tag); element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function initials(name) { return Array.from(name.trim().split(/\s+/u).map(word => Array.from(word)[0] || '').join('')).slice(0, 2).join('').toLocaleUpperCase('pt-BR'); }
function avatarURL(value) {
  if (typeof value !== 'string') return null;
  try { const url = new URL(value, document.baseURI); return ['http:', 'https:', 'blob:'].includes(url.protocol) ? url.href : null; } catch { return null; }
}

export class MessageList {
  constructor(root, { renderContent, renderAttachments, timeZone } = {}) {
    this.root = root; this.renderContent = renderContent; this.renderAttachments = renderAttachments;
    this.timeZone = timeZone; this.messages = []; this.rows = new Map(); this.previousMessage = null;
    this.timeFormat = new Intl.DateTimeFormat('pt-BR', { ...(timeZone ? { timeZone } : {}), hour: '2-digit', minute: '2-digit' });
    this.dateFormat = new Intl.DateTimeFormat('pt-BR', { ...(timeZone ? { timeZone } : {}), dateStyle: 'long', timeStyle: 'short' });
  }
  prepare(message) {
    return { ...message, id: String(message.id || crypto.randomUUID()),
      isQuotedReply: Boolean(message.isQuotedReply || message.replyTo || /<blockquote[\s>]/i.test(message.html || '')) };
  }
  group(row, message, previous) {
    const start = startsMessageGroup(message, previous, { timeZone: this.timeZone });
    row.dataset.groupStart = String(start);
    row.classList.toggle('message--group-start', start); row.classList.toggle('message--continuation', !start);
    row.querySelector('.message-avatar').hidden = !start;
    row.querySelector('.message-meta').hidden = !start;
    row.querySelector('.message-time-compact').hidden = start;
  }
  create(message, previous) {
    const row = node('article', 'message'); row.dataset.messageId = message.id;
    const authorName = message.author?.name || 'Participante';
    const date = new Date(message.createdAt), validDate = Number.isFinite(date.getTime());
    const clock = validDate ? this.timeFormat.format(date) : '—';
    const fullDate = validDate ? this.dateFormat.format(date) : 'Horário indisponível';
    row.setAttribute('aria-label', `${authorName}, ${fullDate}`);
    const avatar = node('span', 'message-avatar', message.author?.initials || initials(authorName)); avatar.setAttribute('aria-hidden', 'true');
    const url = avatarURL(message.author?.avatarUrl);
    if (url) { const image = document.createElement('img'); image.src = url; image.alt = ''; image.width = 40; image.height = 40; avatar.replaceChildren(image); }
    const body = node('div', 'message-body');
    const meta = node('div', 'message-meta');
    const author = node('strong', 'message-author', authorName);
    const time = node('time', 'message-time', clock); time.title = fullDate;
    if (validDate) time.dateTime = date.toISOString();
    meta.append(author, time); body.append(meta);
    if (message.replyTo) {
      const reply = node('div', 'message-reply');
      const label = node('strong', '', message.replyTo.authorName || 'Resposta');
      reply.append(label, document.createTextNode(message.replyTo.text ? ` · ${message.replyTo.text}` : ' à mensagem anterior'));
      body.append(reply);
    }
    const content = this.renderContent ? this.renderContent(message) : node('div', 'rich-text', message.text || '');
    content.classList.add('message-content'); body.append(content);
    const attachments = this.renderAttachments?.(message);
    if (attachments) body.append(attachments);
    if (message.reactions?.length) {
      const reactions = node('div', 'message-reactions'); reactions.setAttribute('role', 'group'); reactions.setAttribute('aria-label', 'Reações');
      message.reactions.forEach(reaction => {
        const count = Number(reaction.count); if (!Number.isFinite(count) || count <= 0) return;
        const badge = node('span', 'message-reaction', `${reaction.emoji} ${Math.floor(count)}`);
        badge.setAttribute('aria-label', `${reaction.label || reaction.emoji}: ${Math.floor(count)} reações`); reactions.append(badge);
      });
      if (reactions.hasChildNodes()) body.append(reactions);
    }
    const compact = node('time', 'message-time-compact', clock); compact.setAttribute('aria-hidden', 'true'); compact.title = fullDate;
    if (validDate) compact.dateTime = date.toISOString();
    row.append(avatar, compact, body); this.group(row, message, previous);
    this.rows.set(message.id, row); return row;
  }
  replace(messages, { previousMessage = null } = {}) {
    this.rows.clear(); this.messages = []; this.previousMessage = previousMessage;
    const fragment = document.createDocumentFragment();
    for (const value of messages) {
      const message = this.prepare(value); if (this.rows.has(message.id)) continue;
      fragment.append(this.create(message, this.messages.at(-1) || this.previousMessage)); this.messages.push(message);
    }
    this.root.replaceChildren(fragment); this.root.hidden = !this.messages.length;
  }
  append(messages, { scrollToBottom = false } = {}) {
    const pinned = !this.messages.length || this.root.scrollHeight - this.root.clientHeight - this.root.scrollTop <= 4;
    const fragment = document.createDocumentFragment();
    for (const value of messages) {
      const message = this.prepare(value); if (this.rows.has(message.id)) continue;
      fragment.append(this.create(message, this.messages.at(-1) || this.previousMessage)); this.messages.push(message);
    }
    this.root.hidden = !this.messages.length; this.root.append(fragment);
    if (pinned || scrollToBottom) this.root.scrollTop = this.root.scrollHeight;
  }
  prepend(messages, { previousMessage = null } = {}) {
    const viewport = this.root.getBoundingClientRect();
    const anchor = this.messages.map(message => this.rows.get(message.id)).find(row => {
      const box = row.getBoundingClientRect(); return box.bottom >= viewport.top && box.top <= viewport.bottom;
    });
    const anchorTop = anchor?.getBoundingClientRect().top;
    const first = this.messages[0], incoming = [], fragment = document.createDocumentFragment();
    this.previousMessage = previousMessage;
    for (const value of messages) {
      const message = this.prepare(value); if (this.rows.has(message.id)) continue;
      fragment.append(this.create(message, incoming.at(-1) || this.previousMessage)); incoming.push(message);
    }
    this.messages.unshift(...incoming); this.root.prepend(fragment); this.root.hidden = !this.messages.length;
    if (first) this.group(this.rows.get(first.id), first, incoming.at(-1) || this.previousMessage);
    if (anchor) this.root.scrollTop += anchor.getBoundingClientRect().top - anchorTop;
  }
  clear() { this.replace([]); }
}
