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


export function extractUrls(text) {
  if (typeof text !== 'string' || !text) return [];
  const regex = /https?:\/\/[^\s<>"'()[\]{}]+/gi;
  const urls = [];
  let match;
  while ((match = regex.exec(text)) !== null) {
    const clean = match[0].replace(/[.,;:!?)]+$/, '');
    try {
      const parsed = new URL(clean);
      if (['http:', 'https:'].includes(parsed.protocol) && !urls.includes(parsed.href)) {
        urls.push(parsed.href);
      }
    } catch {}
  }
  return urls;
}

export function extractMessageUrls(message) {
  if (!message) return [];
  const urls = [];
  const add = u => { if (u && !urls.includes(u)) urls.push(u); };
  if (typeof message.link === 'string') extractUrls(message.link).forEach(add);
  if (typeof message.text === 'string') extractUrls(message.text).forEach(add);
  if (typeof message.html === 'string') {
    const hrefRegex = /href=["'](https?:\/\/[^"'\s]+)["']/gi;
    let m;
    while ((m = hrefRegex.exec(message.html)) !== null) {
      try {
        const parsed = new URL(m[1]);
        if (['http:', 'https:'].includes(parsed.protocol)) add(parsed.href);
      } catch {}
    }
    extractUrls(message.html.replace(/<[^>]+>/g, ' ')).forEach(add);
  }
  if (Array.isArray(message.attachments)) {
    message.attachments.forEach(att => {
      const isImg = att.file && (att.file.type?.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)($|\?)/i.test(att.file.name || '') || /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)($|\?)/i.test(att.url || ''));
      if (att && att.url && !isImg && (att.file?.embed || att.isLink)) add(att.url);
    });
  }
  return urls;
}

export function getLinkPreviewData(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const isImg = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)($|\?)/i.test(u.pathname) || /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)($|\?)/i.test(u.href);
    if (isImg) return null; // Imagens vão nos attachments normais, não em card embed

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
      let videoId = '';
      if (host === 'youtu.be') videoId = u.pathname.slice(1).split(/[?#&]/)[0];
      else if (u.pathname === '/watch') videoId = u.searchParams.get('v') || '';
      else if (u.pathname.startsWith('/embed/') || u.pathname.startsWith('/shorts/')) videoId = u.pathname.split('/')[2] || '';
      return {
        url: u.href,
        videoId,
        platform: 'youtube',
        siteName: 'YouTube',
        title: 'Vídeo do YouTube' + (videoId ? ' (' + videoId + ')' : ''),
        description: 'Assista no YouTube.',
        image: videoId ? ('https://img.youtube.com/vi/' + videoId + '/hqdefault.jpg') : '',
        accentColor: '#FF0000',
        isVideo: true
      };
    }

    if (host === 'github.com') {
      const parts = u.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
      let title = 'GitHub';
      let description = 'Explore projetos e código aberto no GitHub.';
      let image = '';
      if (parts.length >= 2) {
        const repo = parts[0] + '/' + parts[1];
        title = repo + (parts.length > 2 ? (' · ' + parts.slice(2).join('/')) : '');
        description = 'Repositório ' + repo + ' no GitHub. Código-fonte, commits e colaboração.';
        image = 'https://opengraph.githubassets.com/1/' + repo;
      } else if (parts.length === 1) {
        title = parts[0] + ' · GitHub';
        description = 'Perfil de ' + parts[0] + ' no GitHub.';
        image = 'https://github.com/' + parts[0] + '.png';
      }
      return {
        url: u.href,
        platform: 'github',
        siteName: 'GitHub',
        title,
        description,
        image,
        accentColor: '#7A52FF',
        isVideo: false
      };
    }

    const cleanPath = u.pathname !== '/' ? u.pathname.replace(/\/+$/, '') : '';
    const namePart = cleanPath ? cleanPath.split('/').pop().replace(/[-_]/g, ' ') : host;
    const title = namePart ? (namePart.charAt(0).toUpperCase() + namePart.slice(1) + ' — ' + host) : host;
    // Tenta obter imagem representativa da página (Microlink API para OpenGraph de sites gerais)
    const fallbackImage = 'https://api.microlink.io/?url=' + encodeURIComponent(u.href) + '&screenshot=false&embed=image.url';
    return {
      url: u.href,
      platform: 'web',
      siteName: host,
      title,
      description: 'Acesse ' + host + ' para conferir o conteúdo completo.',
      image: fallbackImage,
      accentColor: '#529cca',
      isVideo: false
    };
  } catch {
    return null;
  }
}

export function createLinkPreviewCard(data) {
  if (!data || !data.url) return null;
  const card = document.createElement('article');
  card.className = 'link-preview-card link-preview-card--' + (data.platform || 'web');
  if (data.accentColor) card.style.setProperty('--card-accent-color', data.accentColor);

  const content = document.createElement('div');
  content.className = 'link-preview-content';

  const site = document.createElement('span');
  site.className = 'link-preview-site';
  site.textContent = data.siteName || 'Web';
  content.append(site);

  const titleLink = document.createElement('a');
  titleLink.className = 'link-preview-title';
  titleLink.href = data.url;
  titleLink.target = '_blank';
  titleLink.rel = 'noopener noreferrer';
  titleLink.textContent = data.title || data.url;
  content.append(titleLink);

  if (data.description) {
    const desc = document.createElement('p');
    desc.className = 'link-preview-desc';
    desc.textContent = data.description;
    content.append(desc);
  }

  card.append(content);

  if (data.isVideo && data.videoId && data.platform === 'youtube') {
    const mediaContainer = document.createElement('div');
    mediaContainer.className = 'link-preview-media link-preview-media--video';
    
    // Mostra thumbnail com botão de play e carrega iframe ao clicar
    const thumbWrapper = document.createElement('button');
    thumbWrapper.type = 'button';
    thumbWrapper.className = 'link-preview-video-trigger';
    thumbWrapper.setAttribute('aria-label', 'Reproduzir ' + (data.title || 'vídeo'));
    
    const img = document.createElement('img');
    img.src = data.image;
    img.alt = data.title || '';
    img.loading = 'lazy';
    
    const playBtn = document.createElement('span');
    playBtn.className = 'link-preview-play-icon';
    playBtn.innerHTML = '<svg viewBox="0 0 24 24" width="48" height="48" fill="white"><path d="M8 5v14l11-7z"/></svg>';
    
    thumbWrapper.append(img, playBtn);
    thumbWrapper.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const iframe = document.createElement('iframe');
      iframe.src = 'https://www.youtube-nocookie.com/embed/' + data.videoId + '?autoplay=1&rel=0';
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      iframe.className = 'link-preview-iframe';
      mediaContainer.replaceChildren(iframe);
    };
    mediaContainer.append(thumbWrapper);
    card.append(mediaContainer);
  } else if (data.image) {
    const thumbLink = document.createElement('a');
    thumbLink.className = 'link-preview-media';
    thumbLink.href = data.url;
    thumbLink.target = '_blank';
    thumbLink.rel = 'noopener noreferrer';
    thumbLink.setAttribute('aria-label', 'Abrir ' + (data.title || data.siteName));

    const img = document.createElement('img');
    img.src = data.image;
    img.alt = data.title || data.siteName || '';
    img.loading = 'lazy';
    thumbLink.append(img);
    card.append(thumbLink);
  }

  return card;
}

export function renderDefaultLinkPreviews(message) {
  const urls = extractMessageUrls(message);
  const previewList = urls.map(u => getLinkPreviewData(u)).filter(Boolean);
  if (!previewList.length) return null;
  const container = document.createElement('div');
  container.className = 'link-previews';
  previewList.forEach(data => {
    const card = createLinkPreviewCard(data);
    if (card) container.append(card);
  });
  return container.hasChildNodes() ? container : null;
}

export class MessageList {
  constructor(root, { renderContent, renderAttachments, renderLinkPreviews, timeZone } = {}) {
    this.root = root; this.renderContent = renderContent; this.renderAttachments = renderAttachments; this.renderLinkPreviews = renderLinkPreviews || renderDefaultLinkPreviews;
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
    const previews = this.renderLinkPreviews?.(message);
    if (previews) body.append(previews);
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
