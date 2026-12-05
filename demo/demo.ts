/**
 * Demonstração independente do compositor: tema, histórico de exemplo, envio local,
 * rascunho no localStorage, membros de exemplo e anexos simulados (o estado que o app mandaria).
 * Tudo aqui faz o papel do app (no TottemCamp, cada parte é do próprio app).
 */

import '../src/styles/composer.css';
import './demo.css';
import './messages.css';
import {
  MEDIA_SPOILER_SELECTOR, MEDIA_SPOILER_VEIL, createChatComposer, createMediaSpoiler, createMentionElement, createVideoExpand, inspectLink, kindFromName, openImageViewer,
  linkHost, parseMessage, setupSpoilerDust, youtubeId, youtubeThumbnail,
  type AttachmentKind,
  type ComposerAttachment, type MentionOption, type ParsedMention, type SpoilerType, type SubmitMessage,
} from '../src/index';
import { copyText } from '../src/codeBlock';
import { codeLanguageName, highlightCode } from '../src/codeHighlighter';
import { createIcon } from '../src/icons';
import { MessageList, type ListMessage } from './message-list';

// ---------------------------------------------------------------------------
// Dados de exemplo
// ---------------------------------------------------------------------------

/** Anexo enviado: arquivo local (object URL) ou anexo por link (o próprio endereço). */
interface SentFile { name: string; size: number; kind: AttachmentKind; url: string | null; link: boolean; spoiler: SpoilerType | null }

interface DemoMessage extends ListMessage {
  id: string;
  value: string;
  author: { id: string; name: string; avatarUrl?: string | null };
  files?: SentFile[] | undefined;
}

const ME = { id: 'voce', name: 'Você' };
const ANA = { id: 'ana', name: 'Ana Souza', avatarUrl: '/morsejs.png' };
const BRUNO = { id: 'bruno', name: 'Bruno Lima' };
const CAMILA = { id: 'camila', name: 'Camila Rocha' };

const MEMBERS: MentionOption[] = [
  { id: 'ana', name: 'Ana Souza', username: 'ana', kind: 'user', avatar: '/morsejs.png' },
  { id: 'bruno', name: 'Bruno Lima', username: 'bruno', kind: 'user' },
  { id: 'camila', name: 'Camila Rocha', username: 'camila', kind: 'user' },
  { id: 'moderacao', name: 'Moderação', kind: 'role', color: '#e06464' },
  { id: 'equipe', name: 'Equipe', kind: 'role', color: '#529cca' },
];

/** Cor de cada cargo: a menção do cargo usa a cor dele, na conversa e na caixa. */
const ROLE_COLORS = new Map(MEMBERS.flatMap(member => member.kind === 'role' && member.color ? [[member.id, member.color] as const] : []));

/** Reações que a pessoa pode escolher. */
const REACTIONS = [
  { emoji: '👍', label: 'Joinha' },
  { emoji: '❤️', label: 'Coração' },
  { emoji: '😂', label: 'Risada' },
  { emoji: '😮', label: 'Surpresa' },
  { emoji: '😢', label: 'Tristeza' },
  { emoji: '🎉', label: 'Festa' },
  { emoji: '🔥', label: 'Fogo' },
  { emoji: '👏', label: 'Palmas' },
] as const;

const MAX_LENGTH = 1500;
const MAX_FILES = 10;

const minutesAgo = (minutes: number): Date => new Date(Date.now() - minutes * 60_000);

const HISTORY: DemoMessage[] = [
  { id: 'h1', author: ANA, contextId: 'canal:geral', createdAt: minutesAgo(64), value: 'Bom dia, pessoal! 👋' },
  {
    id: 'h2', author: ANA, contextId: 'canal:geral', createdAt: minutesAgo(63),
    value: '::tottem-rich::Hoje tem <strong>reunião</strong> às 15h. Pauta:<ul><li>novidades do <span data-color="#4caf78">acampamento</span></li><li>inscrições</li></ul>',
  },
  {
    id: 'h3', author: BRUNO, contextId: 'canal:geral', createdAt: minutesAgo(41), value: 'Fechado! Vou levar o projetor.',
    reactions: [{ emoji: '👍', count: 3, label: 'Joinha', mine: true }, { emoji: '🎉', count: 1, label: 'Festa' }],
  },
  {
    id: 'h4', author: CAMILA, contextId: 'canal:geral', createdAt: minutesAgo(22),
    replyTo: { id: 'h2', authorName: 'Ana Souza', text: 'Hoje tem reunião às 15h.' },
    value: '::tottem-rich::Posso entrar pelo link? <a href="https://exemplo.com/sala">https://exemplo.com/sala</a>',
  },
  {
    id: 'h5', author: BRUNO, contextId: 'canal:geral', createdAt: minutesAgo(9),
    value: '::tottem-rich::O final do episódio é <span data-spoiler="true" data-spoiler-type="spoiler">surpreendente</span>. O script:<pre data-language="ts"><code>const pronto = true;</code></pre>',
  },
  {
    id: 'h6', author: ANA, contextId: 'canal:geral', createdAt: minutesAgo(5),
    value: '::tottem-rich::<details data-fold open><summary>Regras do canal</summary><div>Seja gentil.<br>Nada de spam.</div></details>Dúvidas? Chamem @[Moderação](role:moderacao).',
  },
];

// ---------------------------------------------------------------------------
// Utilitários da página
// ---------------------------------------------------------------------------

function byId<T extends HTMLElement>(id: string, type: { new(): T; prototype: T }): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`Elemento #${id} não encontrado.`);
  return element;
}

const delay = (ms: number): Promise<void> => new Promise(resolve => { setTimeout(resolve, ms); });

function storageGet(key: string): string {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function storageSet(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value); else localStorage.removeItem(key);
  } catch { /* sem armazenamento: o rascunho fica só na página */ }
}

/** Trecho de uma mensagem para a faixa de resposta: sem revelar spoilers, com espaço entre blocos. */
function plainText(value: string): string {
  const box = document.createElement('div');
  box.append(parseMessage(value, { linkify: false, folds: true }).fragment);
  box.querySelectorAll('[data-spoiler]').forEach(node => { node.textContent = '▒▒▒'; });
  box.querySelectorAll('br, li, pre, blockquote, summary, details > div').forEach(node => { node.before(' '); });
  return box.textContent.replace(/\s+/g, ' ').trim();
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

// ---------------------------------------------------------------------------
// Tema
// ---------------------------------------------------------------------------

const themeButton = byId('theme', HTMLButtonElement);

function syncThemeButton(): void {
  const light = document.documentElement.classList.contains('light');
  themeButton.textContent = light ? 'Tema escuro' : 'Tema claro';
  themeButton.setAttribute('aria-pressed', String(light));
}

themeButton.addEventListener('click', () => {
  const light = document.documentElement.classList.toggle('light');
  storageSet('tottem-demo:tema', light ? 'claro' : '');
  syncThemeButton();
});
syncThemeButton();

// ---------------------------------------------------------------------------
// Histórico
// ---------------------------------------------------------------------------

/**
 * Bloco de código no histórico: a mesma cara do bloco da caixa (classes do compositor),
 * só para leitura: "Linguagem: X", Copiar e o código realçado pelo Shiki. No TottemCamp,
 * quem desenha as mensagens é o próprio app.
 */
const liveStatus = byId('history-status', HTMLParagraphElement);

function setCopyLabel(button: HTMLButtonElement, copied: boolean): void {
  button.classList.toggle('chat-composer__code-button--copied', copied);
  const label = document.createElement('span');
  label.textContent = copied ? 'Copiado!' : 'Copiar';
  button.replaceChildren(createIcon(document, copied ? 'check' : 'copy'), label);
}

function readOnlyCodeCard(pre: HTMLPreElement): HTMLElement {
  const language = pre.getAttribute('data-language');
  const name = codeLanguageName(text => text, language);
  const code = pre.textContent;
  const card = document.createElement('div');
  card.className = 'chat-composer__code message-code';
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', `Bloco de código ${name}`);

  const bar = document.createElement('div');
  bar.className = 'chat-composer__code-bar';
  const label = document.createElement('span');
  label.className = 'chat-composer__code-language';
  const strong = document.createElement('strong');
  strong.textContent = name;
  label.append('Linguagem: ', strong);
  const actions = document.createElement('span');
  actions.className = 'chat-composer__code-actions';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'chat-composer__code-button';
  copy.title = 'Copiar código';
  setCopyLabel(copy, false);
  let timer: number | undefined;
  copy.addEventListener('click', () => {
    void copyText(card, code).then(copied => {
      liveStatus.textContent = copied ? 'Código copiado.' : 'A cópia foi bloqueada pelo navegador. Use Ctrl+C ou Ctrl+X.';
      if (!copied) return;
      setCopyLabel(copy, true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { setCopyLabel(copy, false); }, 2000);
    });
  });
  actions.append(copy);
  bar.append(label, actions);

  const view = document.createElement('div');
  view.className = 'chat-composer__code-view';
  view.hidden = true;
  card.append(bar, pre, view);
  // Enquanto o realce não chega, o código puro fica à mostra.
  void highlightCode(code, language, pre.getAttribute('data-theme')).then(html => {
    view.innerHTML = html;
    view.hidden = false;
    pre.hidden = true;
  });
  return card;
}

function renderContent(message: DemoMessage): HTMLElement {
  const content = document.createElement('div');
  content.className = 'rich-text';
  // Menção de cargo com a cor do cargo (o mesmo selo da caixa).
  const createMention = (mention: ParsedMention, token: string): HTMLElement =>
    createMentionElement(document, mention, token, mention.kind === 'role' ? ROLE_COLORS.get(mention.id) : null);
  content.append(parseMessage(message.value, { folds: true, createMention }).fragment);
  for (const pre of [...content.querySelectorAll('pre')]) {
    const marker = document.createComment('');
    pre.replaceWith(marker);
    marker.replaceWith(readOnlyCodeCard(pre));
  }
  return content;
}

/**
 * Buscador de imagens: o servidor da demonstração (vite.demo.config.ts) busca a imagem de um site
 * que não deixa o navegador salvar a cópia desenhada, para o editor poder marcá-la.
 */
const imageProxy = (url: string): string => `/__image-proxy?url=${encodeURIComponent(url)}`;

function renderAttachments(message: DemoMessage): HTMLElement | null {
  if (!message.files?.length) return null;
  const box = document.createElement('div');
  box.className = 'message-files';
  for (const file of message.files) {
    const item = document.createElement('div');
    item.className = 'message-file';
    const youtube = file.url && file.kind === 'video' ? youtubeId(file.url) : null;
    if (file.url && file.kind === 'image') {
      item.classList.add('message-file--image');
      // Clicar na imagem abre o editor: ampliar, mover e marcar; salvar baixa no computador.
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'message-image';
      open.title = 'Abrir imagem';
      open.setAttribute('aria-label', `Abrir ${file.name}`);
      const image = document.createElement('img');
      image.src = file.url;
      image.alt = file.name;
      open.append(image);
      const src = file.url;
      open.addEventListener('click', () => { void openImageViewer(src, { name: file.name, imageProxy }); });
      item.append(open);
    } else if (youtube) {
      // Vídeo do YouTube: a miniatura com o play; o clique troca pelo player.
      item.classList.add('message-file--video', 'message-file--youtube');
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'message-youtube';
      play.setAttribute('aria-label', `Assistir ${file.name}`);
      const thumb = document.createElement('img');
      thumb.src = youtubeThumbnail(youtube);
      thumb.alt = '';
      const badge = document.createElement('span');
      badge.className = 'message-youtube-play';
      badge.append(createIcon(document, 'play'));
      play.append(thumb, badge);
      play.addEventListener('click', () => {
        const frame = document.createElement('iframe');
        frame.src = `https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1`;
        frame.title = file.name;
        frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        frame.allowFullscreen = true;
        play.replaceWith(frame);
      });
      item.append(play);
    } else if (file.url && file.kind === 'video') {
      item.classList.add('message-file--video');
      const video = document.createElement('video');
      video.controls = true;
      video.preload = 'metadata';
      video.src = file.url;
      video.setAttribute('aria-label', file.name);
      item.append(video);
    } else {
      // Arquivo: cartão com ícone, nome e tamanho (ou o domínio, no anexo por link).
      const body = document.createElement(file.url ? 'a' : 'div');
      body.className = 'message-file-body';
      if (body instanceof HTMLAnchorElement && file.url) {
        body.href = file.url;
        body.target = '_blank';
        body.rel = 'noopener noreferrer';
        if (!file.link) body.download = file.name;
        body.setAttribute('aria-label', `Abrir ${file.name}`);
      }
      const icon = createIcon(document, 'file');
      const texts = document.createElement('span');
      texts.className = 'message-file-texts';
      const name = document.createElement('strong');
      name.textContent = file.name;
      const size = document.createElement('span');
      size.className = 'message-file-size';
      size.textContent = file.link && file.url ? linkHost(file.url) : sizeLabel(file.size);
      texts.append(name, size);
      body.append(icon, texts);
      item.append(body);
    }
    // Anexo oculto: borrão, partículas, o tipo numa caixa arredondada e o olho (mostra e oculta).
    if (file.spoiler) createMediaSpoiler(item, file.spoiler);
    // Vídeo (também o do YouTube): o botão de ampliar, com o fundo escurecido.
    if (item.classList.contains('message-file--video')) createVideoExpand(item);
    box.append(item);
  }
  return box;
}

function renderActions(message: DemoMessage): HTMLElement {
  const actions = document.createElement('div');
  const reply = document.createElement('button');
  reply.type = 'button';
  reply.textContent = 'Responder';
  reply.dataset.action = 'reply';
  reply.dataset.id = message.id;
  const react = document.createElement('button');
  react.type = 'button';
  react.textContent = 'Reagir';
  react.dataset.action = 'react-menu';
  react.dataset.id = message.id;
  react.setAttribute('aria-haspopup', 'true');
  actions.append(reply, react);
  if (message.author.id === ME.id) {
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Editar';
    edit.dataset.action = 'edit';
    edit.dataset.id = message.id;
    actions.append(edit);
  }
  return actions;
}

const list = new MessageList<DemoMessage>(byId('messages', HTMLElement), { renderContent, renderAttachments, renderActions });
list.replace(HISTORY);
list.root.scrollTop = list.root.scrollHeight;

// Spoiler de texto: partículas no lugar das letras; tocar ou clicar revela de vez (como no Telegram).
function revealSpoilers(event: Event): void {
  const spoiler = (event.target as Element | null)?.closest('[data-spoiler]');
  spoiler?.classList.add('is-revealed');
}
const pageLife = new AbortController();
const listHost = byId('messages', HTMLElement).parentElement ?? document.body;
setupSpoilerDust({ host: listHost, area: list.root, signal: pageLife.signal, hover: false, className: 'message-dust' });
// Anexos ocultos nas mensagens: partículas brancas sobre a mídia borrada.
setupSpoilerDust({
  host: listHost, area: list.root, signal: pageLife.signal, className: 'message-dust',
  selector: MEDIA_SPOILER_SELECTOR, media: true, card: MEDIA_SPOILER_SELECTOR, veil: MEDIA_SPOILER_VEIL,
});

// ---------------------------------------------------------------------------
// Compositor principal (#geral)
// ---------------------------------------------------------------------------

interface PendingFile {
  id: string;
  name: string;
  size: number;
  /** Desconhecido enquanto o anexo por link é analisado. */
  kind: AttachmentKind | undefined;
  /** Object URL do arquivo local, ou o endereço do anexo por link. */
  url: string | null;
  link: boolean;
  phase: ComposerAttachment['phase'];
  error?: string | undefined;
  timer?: number | undefined;
  /** Tipo de ocultar escolhido no olho do anexo. */
  spoiler: SpoilerType | null;
}

const DRAFT_KEY = 'tottem-demo:rascunho:geral';
const draftStatus = byId('draft-status', HTMLSpanElement);
const typing = byId('typing', HTMLParagraphElement);
const failNext = byId('fail-next', HTMLInputElement);
const slowMode = byId('slow-mode', HTMLInputElement);

let pending: PendingFile[] = [];
let replyTo: DemoMessage | null = null;
let editingId: string | null = null;
let stashedDraft = '';
let typingTimer = 0;
let noticeTimer = 0;

const composer = createChatComposer(byId('composer', HTMLDivElement), {
  id: 'mensagem-geral',
  ariaLabel: 'Mensagem em #geral',
  placeholder: 'Conversar em #geral',
  initialValue: storageGet(DRAFT_KEY),
  maxLength: MAX_LENGTH,
  mentionOptions: MEMBERS,
  folds: true,
  onSubmit: submit,
  onChange: value => {
    if (editingId) return;
    storageSet(DRAFT_KEY, value);
    draftStatus.textContent = value ? 'Rascunho salvo neste navegador' : 'Rascunho neste navegador';
  },
  onTyping: () => {
    typing.textContent = 'Você está digitando… (onTyping)';
    window.clearTimeout(typingTimer);
    typingTimer = window.setTimeout(() => { typing.textContent = ''; }, 3000);
  },
  onAttachLink: link => {
    if (editingId) {
      composer.setFeedback('Não dá para anexar arquivos ao editar uma mensagem.');
      return;
    }
    if (pending.length >= MAX_FILES) {
      composer.setFeedback(`Até ${String(MAX_FILES)} arquivos por mensagem.`);
      return;
    }
    composer.setFeedback(null);
    pending.push(linkItem(link, item => {
      if (!pending.includes(item)) return;
      const problem = problemWith(item);
      item.phase = problem ? 'error' : 'ready';
      item.error = problem ?? undefined;
      renderPending();
    }));
    renderPending();
  },
  onRemoveAttachment: id => {
    const item = pending.find(entry => entry.id === id);
    if (!item) return;
    window.clearTimeout(item.timer);
    if (item.url && !item.link) URL.revokeObjectURL(item.url);
    pending = pending.filter(entry => entry !== item);
    renderPending();
  },
  imageProxy,
  onEditedImage: (id, image) => {
    const item = pending.find(entry => entry.id === id);
    if (!item) return;
    if (item.url && !item.link) URL.revokeObjectURL(item.url);
    item.name = `${item.name.replace(/\.[^.]+$/, '')}.png`;
    item.size = image.size;
    item.kind = 'image';
    item.link = false;
    item.url = URL.createObjectURL(image);
    // A imagem marcada é nova: passa pela análise de novo.
    analyze(item);
  },
  onAttachmentSpoilerChange: (id, type) => {
    const item = pending.find(entry => entry.id === id);
    if (!item) return;
    item.spoiler = type;
    renderPending();
  },
  // A janela de emojis e figurinhas é a do outro projeto: aqui o botão não abre nada.
  onRequestEmoji: () => { /* o app abre a própria janela e devolve com insertEmoji */ },
  onCreatePoll: () => { flashNotice('As enquetes ficam com o app. Aqui é só um exemplo.'); },
  onCancelReply: () => {
    replyTo = null;
    composer.setReply(null);
  },
  onCancelEditing: () => { stopEditing(); },
});

if (composer.getValue()) draftStatus.textContent = 'Rascunho restaurado deste navegador';

function flashNotice(text: string): void {
  window.clearTimeout(noticeTimer);
  composer.setNotice(text);
  noticeTimer = window.setTimeout(() => { composer.setNotice(null); }, 4000);
}

function toAttachment(item: PendingFile): ComposerAttachment {
  return {
    id: item.id,
    name: item.name,
    size: item.size,
    kind: item.kind ?? 'file',
    previewUrl: item.url ?? undefined,
    url: item.link ? item.url ?? undefined : undefined,
    phase: item.phase,
    error: item.error,
    // Todo anexo pode ser ocultado (imagem, vídeo ou arquivo).
    canSpoil: true,
    spoiler: item.spoiler,
  };
}

function toSent(item: PendingFile): SentFile {
  return { name: item.name, size: item.size, kind: item.kind ?? 'file', url: item.url, link: item.link, spoiler: item.spoiler };
}

/**
 * Anexo por link: aparece em análise acima da caixa, e inspectLink descobre se é imagem,
 * vídeo ou arquivo. No TottemCamp, o app também pode validar o endereço no servidor.
 */
function linkItem(link: { url: string; name: string }, onReady: (item: PendingFile) => void): PendingFile {
  const item: PendingFile = { id: crypto.randomUUID(), name: link.name, size: 0, kind: kindFromName(link.url) ?? undefined, url: link.url, link: true, phase: 'analyzing', spoiler: null };
  void inspectLink(link.url).then(kind => {
    item.kind = kind;
    onReady(item);
  });
  return item;
}

function renderPending(): void {
  composer.setAttachments(pending.map(toAttachment));
}

function problemWith(file: { name: string; size: number }): string | null {
  if (/erro/i.test(file.name)) return 'Arquivo recusado pela análise (simulado).';
  if (file.size > 25 * 1024 * 1024) return 'Arquivo maior que 25 MB.';
  return null;
}

function analyze(item: PendingFile): void {
  window.clearTimeout(item.timer);
  item.phase = 'analyzing';
  item.error = undefined;
  renderPending();
  item.timer = window.setTimeout(() => {
    if (!pending.includes(item)) return;
    const problem = problemWith(item);
    item.phase = problem ? 'error' : 'ready';
    item.error = problem ?? undefined;
    renderPending();
  }, 1500);
}

/** Anexos simulados pelos botões da demonstração (no TottemCamp, o app decide o estado). */
function addFiles(files: File[]): void {
  if (editingId) {
    composer.setFeedback('Não dá para anexar arquivos ao editar uma mensagem.');
    return;
  }
  composer.setFeedback(null);
  const room = MAX_FILES - pending.length;
  if (files.length > room) composer.setFeedback(`Até ${String(MAX_FILES)} arquivos por mensagem.`);
  for (const file of files.slice(0, Math.max(0, room))) {
    const kind: AttachmentKind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'file';
    const item: PendingFile = { id: crypto.randomUUID(), name: file.name, size: file.size, kind, url: URL.createObjectURL(file), link: false, phase: 'analyzing', spoiler: null };
    pending.push(item);
    analyze(item);
  }
}

function startReply(message: DemoMessage): void {
  if (editingId) stopEditing();
  replyTo = message;
  composer.setReply({ authorName: message.author.name, content: plainText(message.value) });
  composer.focus();
}

function startEditing(message: DemoMessage): void {
  if (pending.length) {
    composer.setFeedback('Envie ou remova os anexos antes de editar uma mensagem.');
    return;
  }
  if (!editingId) stashedDraft = composer.getValue();
  replyTo = null;
  composer.setReply(null);
  composer.setFeedback(null);
  editingId = message.id;
  composer.setEditing('Editando mensagem');
  composer.setValue(message.value);
  composer.focus();
}

function restoreDraft(draft: string): void {
  // setValue não chama onChange: o rascunho volta também para o armazenamento.
  composer.setValue(draft);
  storageSet(DRAFT_KEY, draft);
  draftStatus.textContent = draft ? 'Rascunho salvo neste navegador' : 'Rascunho neste navegador';
}

function stopEditing(): void {
  editingId = null;
  composer.setEditing(null);
  restoreDraft(stashedDraft);
  stashedDraft = '';
}

async function submit({ value }: SubmitMessage): Promise<void> {
  composer.setFeedback(null);
  await delay(350);
  if (failNext.checked) {
    failNext.checked = false;
    composer.setFeedback('Não foi possível enviar a mensagem (falha simulada). O texto continua na caixa.');
    throw new Error('Falha simulada.');
  }

  if (editingId) {
    const original = list.find(editingId);
    if (original) list.update({ ...original, value, edited: true });
    editingId = null;
    composer.setEditing(null);
    const draft = stashedDraft;
    stashedDraft = '';
    // O compositor limpa a caixa depois que a promessa resolve; o rascunho volta em seguida.
    window.setTimeout(() => { restoreDraft(draft); }, 0);
    return;
  }

  const ready = pending.filter(item => item.phase === 'ready');
  const files: SentFile[] = ready.map(toSent);
  const message: DemoMessage = {
    id: crypto.randomUUID(),
    author: ME,
    contextId: 'canal:geral',
    createdAt: new Date(),
    value,
    files,
    replyTo: replyTo ? { id: replyTo.id, authorName: replyTo.author.name, text: plainText(replyTo.value).slice(0, 80) } : null,
  };
  list.append([message], { scrollToBottom: true });

  // As URLs dos arquivos enviados continuam vivas: a mensagem as mostra.
  for (const item of pending) window.clearTimeout(item.timer);
  pending = [];
  renderPending();
  replyTo = null;
  composer.setReply(null);
  storageSet(DRAFT_KEY, '');
  draftStatus.textContent = 'Rascunho neste navegador';
  if (slowMode.checked) startSlowMode(5);
}

function startSlowMode(seconds: number): void {
  let left = seconds;
  composer.setDisabled(true);
  composer.setNotice(`Modo lento: aguarde ${String(left)} s`);
  const timer = window.setInterval(() => {
    left -= 1;
    if (left > 0) { composer.setNotice(`Modo lento: aguarde ${String(left)} s`); return; }
    window.clearInterval(timer);
    composer.setNotice(null);
    composer.setDisabled(false);
    composer.focus();
  }, 1000);
}

list.root.addEventListener('click', event => {
  revealSpoilers(event);
  const button = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-action]');
  const message = button?.dataset.id ? list.find(button.dataset.id) : undefined;
  if (!button || !message) return;
  switch (button.dataset.action) {
    case 'reply': startReply(message); break;
    case 'edit': startEditing(message); break;
    case 'react': toggleReaction(message, button.dataset.emoji ?? ''); break;
    case 'react-menu': openReactionPicker(message, button); break;
    default: break;
  }
});

// ---------------------------------------------------------------------------
// Reações: o clique numa reação põe ou tira a sua; "Reagir" e o + abrem a escolha
// ---------------------------------------------------------------------------

/** Põe a sua reação com o emoji ou, se você já reagiu com ele, tira. */
function toggleReaction(message: DemoMessage, emoji: string): void {
  if (!emoji) return;
  const reactions = (message.reactions ?? []).map(reaction => ({ ...reaction }));
  const current = reactions.find(reaction => reaction.emoji === emoji);
  if (current?.mine) {
    current.count -= 1;
    current.mine = false;
  } else if (current) {
    current.count += 1;
    current.mine = true;
  } else {
    reactions.push({ emoji, count: 1, label: REACTIONS.find(item => item.emoji === emoji)?.label, mine: true });
  }
  const hadFocus = document.activeElement instanceof HTMLElement && document.activeElement.closest(`[data-message-id="${message.id}"]`) !== null;
  list.update({ ...message, reactions: reactions.filter(reaction => reaction.count > 0) });
  // A linha é desenhada de novo: o foco volta para a reação (ou para o "Reagir").
  if (hadFocus) {
    const row = list.root.querySelector(`[data-message-id="${message.id}"]`);
    const target = row?.querySelector<HTMLElement>(`.message-reaction[data-emoji="${emoji}"]`) ?? row?.querySelector<HTMLElement>('[data-action="react-menu"]');
    target?.focus();
  }
}

const picker = document.createElement('div');
picker.className = 'reaction-picker';
picker.setAttribute('role', 'group');
picker.setAttribute('aria-label', 'Escolher reação');
picker.popover = 'auto';
for (const { emoji, label } of REACTIONS) {
  const option = document.createElement('button');
  option.type = 'button';
  option.className = 'reaction-picker-option';
  option.textContent = emoji;
  option.title = label;
  option.setAttribute('aria-label', label);
  option.dataset.emoji = emoji;
  picker.append(option);
}
document.body.append(picker);
let pickerFor: string | null = null;
let pickerAnchor: HTMLElement | null = null;

// Fechou com Esc ou com um clique fora: o foco volta para o botão que abriu.
picker.addEventListener('toggle', event => {
  if (event.newState !== 'closed') return;
  const focus = document.activeElement;
  if ((focus === document.body || picker.contains(focus)) && pickerAnchor?.isConnected) pickerAnchor.focus();
  for (const row of list.root.querySelectorAll('.message--picking')) row.classList.remove('message--picking');
});

function openReactionPicker(message: DemoMessage, anchor: HTMLElement): void {
  if (picker.matches(':popover-open') && pickerFor === message.id) { picker.hidePopover(); return; }
  pickerFor = message.id;
  pickerAnchor = anchor;
  // A barra de ações (com o "Reagir") fica à vista enquanto a escolha está aberta.
  anchor.closest('.message')?.classList.add('message--picking');
  picker.showPopover();
  // Acima do botão; sem espaço em cima, embaixo. Nunca sai da tela pelos lados.
  const box = anchor.getBoundingClientRect();
  const size = picker.getBoundingClientRect();
  const top = box.top - size.height - 6 >= 8 ? box.top - size.height - 6 : box.bottom + 6;
  const left = Math.min(Math.max(8, box.left + box.width / 2 - size.width / 2), window.innerWidth - size.width - 8);
  picker.style.top = `${String(Math.round(top))}px`;
  picker.style.left = `${String(Math.round(left))}px`;
  picker.querySelector<HTMLButtonElement>('button')?.focus();
}

picker.addEventListener('click', event => {
  const option = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-emoji]');
  const message = pickerFor ? list.find(pickerFor) : undefined;
  if (!option || !message) return;
  picker.hidePopover();
  toggleReaction(message, option.dataset.emoji ?? '');
  const row = list.root.querySelector(`[data-message-id="${message.id}"]`);
  row?.querySelector<HTMLElement>(`.message-reaction[data-emoji="${option.dataset.emoji ?? ''}"]`)?.focus();
});

// Setas movem entre os emojis.
picker.addEventListener('keydown', event => {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  const options = [...picker.querySelectorAll<HTMLButtonElement>('button')];
  const index = options.indexOf(document.activeElement as HTMLButtonElement);
  const next = options[(index + (event.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length];
  next?.focus();
  event.preventDefault();
});

// ---------------------------------------------------------------------------
// Anexos de exemplo (o seletor nativo não é necessário para testar)
// ---------------------------------------------------------------------------

function sampleImage(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 400;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createLinearGradient(0, 0, 640, 400);
    gradient.addColorStop(0, '#2b1a66');
    gradient.addColorStop(1, '#7a52ff');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 640, 400);
    context.fillStyle = '#ffffff';
    context.font = 'bold 44px Arial, sans-serif';
    context.textAlign = 'center';
    context.fillText('Acampamento 2026', 320, 190);
    context.font = '24px Arial, sans-serif';
    context.fillText('imagem de exemplo', 320, 240);
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(new File([blob], 'acampamento.png', { type: 'image/png' }));
      else reject(new Error('Não foi possível gerar a imagem.'));
    }, 'image/png');
  });
}

byId('sample-image', HTMLButtonElement).addEventListener('click', () => {
  sampleImage().then(file => { addFiles([file]); }, () => { composer.setFeedback('Não foi possível gerar a imagem de exemplo.'); });
});
byId('sample-file', HTMLButtonElement).addEventListener('click', () => {
  addFiles([new File(['%PDF-1.4 exemplo'], 'programacao.pdf', { type: 'application/pdf' })]);
});
byId('sample-error', HTMLButtonElement).addEventListener('click', () => {
  addFiles([new File(['a,b\n1,2'], 'planilha-com-erro.csv', { type: 'text/csv' })]);
});
