/**
 * Demonstração independente do compositor: tema, histórico de exemplo, envio local,
 * rascunho no localStorage, membros de exemplo, anexos simulados e um painel de emoji.
 * Tudo aqui faz o papel do app (no TottemCamp, cada parte é do próprio app).
 */

import '../src/styles/composer.css';
import './demo.css';
import './messages.css';
import {
  createChatComposer, DEFAULT_ACCEPT, parseMessage,
  type ChatComposerController, type ComposerAttachment, type MentionOption, type SpoilerType, type SubmitMessage,
} from '../src/index';
import { MessageList, type ListMessage } from './message-list';

// ---------------------------------------------------------------------------
// Dados de exemplo
// ---------------------------------------------------------------------------

interface SentFile { name: string; size: number; type: string; url: string | null }

interface DemoMessage extends ListMessage {
  id: string;
  value: string;
  author: { id: string; name: string; avatarUrl?: string | null };
  files?: SentFile[] | undefined;
  attachmentSpoiler?: SpoilerType | null | undefined;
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

const MAX_LENGTH = 500;
const MAX_FILES = 10;
const SPOILER_LABELS: Record<SpoilerType, string> = { spoiler: 'Spoiler', sensivel: 'Sensível', '18plus': '18+' };

const minutesAgo = (minutes: number): Date => new Date(Date.now() - minutes * 60_000);

const HISTORY: DemoMessage[] = [
  { id: 'h1', author: ANA, contextId: 'canal:geral', createdAt: minutesAgo(64), value: 'Bom dia, pessoal! 👋' },
  {
    id: 'h2', author: ANA, contextId: 'canal:geral', createdAt: minutesAgo(63),
    value: '::tottem-rich::Hoje tem <strong>reunião</strong> às 15h. Pauta:<ul><li>novidades do <span data-color="#4caf78">acampamento</span></li><li>inscrições</li></ul>',
  },
  {
    id: 'h3', author: BRUNO, contextId: 'canal:geral', createdAt: minutesAgo(41), value: 'Fechado! Vou levar o projetor.',
    reactions: [{ emoji: '👍', count: 3, label: 'Joinha' }, { emoji: '🎉', count: 1, label: 'Festa' }],
  },
  {
    id: 'h4', author: CAMILA, contextId: 'canal:geral', createdAt: minutesAgo(22),
    replyTo: { id: 'h2', authorName: 'Ana Souza', text: 'Hoje tem reunião às 15h.' },
    value: '::tottem-rich::<blockquote>Hoje tem reunião às 15h.</blockquote>Posso entrar pelo link? <a href="https://exemplo.com/sala">https://exemplo.com/sala</a>',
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

function renderContent(message: DemoMessage): HTMLElement {
  const content = document.createElement('div');
  content.className = 'rich-text';
  content.append(parseMessage(message.value, { folds: true }).fragment);
  return content;
}

function renderAttachments(message: DemoMessage): HTMLElement | null {
  if (!message.files?.length) return null;
  const box = document.createElement('div');
  box.className = 'message-files';
  for (const file of message.files) {
    const item = document.createElement('div');
    item.className = 'message-file';
    if (file.url && file.type.startsWith('image/')) {
      item.classList.add('message-file--image');
      const image = document.createElement('img');
      image.src = file.url;
      image.alt = file.name;
      item.append(image);
    } else {
      const name = document.createElement('strong');
      name.textContent = file.name;
      const size = document.createElement('span');
      size.className = 'message-file-size';
      size.textContent = sizeLabel(file.size);
      item.append(name, size);
    }
    if (message.attachmentSpoiler) {
      const cover = document.createElement('button');
      cover.type = 'button';
      cover.className = 'message-file-spoiler';
      cover.textContent = SPOILER_LABELS[message.attachmentSpoiler];
      cover.setAttribute('aria-label', `Mostrar anexo marcado como ${SPOILER_LABELS[message.attachmentSpoiler]}`);
      cover.addEventListener('click', () => { cover.remove(); });
      item.append(cover);
    }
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
  actions.append(reply);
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

// Spoiler de texto: clicar revela.
function revealSpoilers(event: Event): void {
  const spoiler = (event.target as Element | null)?.closest('[data-spoiler]');
  spoiler?.classList.add('is-revealed');
}

// ---------------------------------------------------------------------------
// Painel de emoji de exemplo (no TottemCamp, a janela de emojis, figurinhas e GIFs do app)
// ---------------------------------------------------------------------------

const EMOJIS = ['😀', '😂', '😍', '🥳', '😎', '🤔', '😢', '👍', '👏', '🙏', '🔥', '🎉', '❤️', '✨', '🏕️', '⛺', '🌲', '🌙', '☕', '🎸', '👩‍👩‍👧'];
const emojiPanel = byId('emoji-panel', HTMLDivElement);
const emojiGrid = byId('emoji-grid', HTMLDivElement);
let emojiTarget: ChatComposerController | null = null;
let emojiAnchor: HTMLElement | null = null;

for (const emoji of EMOJIS) {
  const option = document.createElement('button');
  option.type = 'button';
  option.textContent = emoji;
  option.setAttribute('aria-label', emoji);
  option.addEventListener('click', () => { pickEmoji({ text: emoji }); });
  emojiGrid.append(option);
}
{
  const custom = document.createElement('button');
  custom.type = 'button';
  custom.setAttribute('aria-label', 'Emoji personalizado :morsejs:');
  custom.title = ':morsejs:';
  const image = document.createElement('img');
  image.src = '/morsejs.png';
  image.alt = '';
  custom.append(image);
  custom.addEventListener('click', () => { pickEmoji({ text: ':morsejs:', imageUrl: '/morsejs.png', label: 'morsejs' }); });
  emojiGrid.append(custom);
}

function pickEmoji(emoji: { text: string; imageUrl?: string; label?: string }): void {
  const target = emojiTarget;
  closeEmojiPanel(false);
  target?.insertEmoji(emoji);
  target?.focus();
}

function openEmojiPanel(anchor: HTMLElement, target: ChatComposerController): void {
  if (!emojiPanel.hidden && emojiTarget === target) { closeEmojiPanel(true); return; }
  emojiTarget = target;
  emojiAnchor = anchor;
  emojiPanel.hidden = false;
  const box = anchor.getBoundingClientRect();
  const width = emojiPanel.offsetWidth;
  emojiPanel.style.left = `${String(Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8)))}px`;
  emojiPanel.style.top = `${String(Math.max(8, box.top - emojiPanel.offsetHeight - 8))}px`;
  emojiGrid.querySelector('button')?.focus();
}

function closeEmojiPanel(focusAnchor: boolean): void {
  if (emojiPanel.hidden) return;
  emojiPanel.hidden = true;
  if (focusAnchor) emojiAnchor?.focus();
  emojiTarget = null;
  emojiAnchor = null;
}

document.addEventListener('pointerdown', event => {
  const target = event.target as Node | null;
  if (emojiPanel.hidden || !target || emojiPanel.contains(target) || emojiAnchor?.contains(target)) return;
  closeEmojiPanel(false);
});
emojiPanel.addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.preventDefault(); closeEmojiPanel(true); }
});

// ---------------------------------------------------------------------------
// Prévia de anexos
// ---------------------------------------------------------------------------

const previewDialog = byId('preview-dialog', HTMLDialogElement);
const previewTitle = byId('preview-title', HTMLHeadingElement);
const previewBody = byId('preview-body', HTMLDivElement);
byId('preview-close', HTMLButtonElement).addEventListener('click', () => { previewDialog.close(); });
previewDialog.addEventListener('click', event => { if (event.target === previewDialog) previewDialog.close(); });

function showPreview(file: File, url: string | null): void {
  previewTitle.textContent = file.name;
  if (url) {
    const image = document.createElement('img');
    image.src = url;
    image.alt = file.name;
    previewBody.replaceChildren(image);
  } else {
    const text = document.createElement('p');
    text.textContent = `${file.name} · ${sizeLabel(file.size)}. A prévia de outros tipos de arquivo fica com o app.`;
    previewBody.replaceChildren(text);
  }
  previewDialog.showModal();
}

// ---------------------------------------------------------------------------
// Compositor principal (#geral)
// ---------------------------------------------------------------------------

interface PendingFile {
  id: string;
  file: File;
  url: string | null;
  phase: ComposerAttachment['phase'];
  error?: string | undefined;
  timer?: number | undefined;
}

const DRAFT_KEY = 'tottem-demo:rascunho:geral';
const ACCEPTED = new Set(DEFAULT_ACCEPT.split(','));
const draftStatus = byId('draft-status', HTMLSpanElement);
const typing = byId('typing', HTMLParagraphElement);
const failNext = byId('fail-next', HTMLInputElement);
const slowMode = byId('slow-mode', HTMLInputElement);

let pending: PendingFile[] = [];
let attachmentSpoiler: { active: boolean; type: SpoilerType } = { active: false, type: 'spoiler' };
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
  maxAttachments: MAX_FILES,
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
  onAddFiles: addFiles,
  onRemoveAttachment: id => {
    const item = pending.find(entry => entry.id === id);
    if (!item) return;
    window.clearTimeout(item.timer);
    if (item.url) URL.revokeObjectURL(item.url);
    pending = pending.filter(entry => entry !== item);
    renderPending();
  },
  onPreviewAttachment: id => {
    const item = pending.find(entry => entry.id === id);
    if (item) showPreview(item.file, item.url);
  },
  onEditedImage: (id, image) => {
    const item = pending.find(entry => entry.id === id);
    if (!item) return;
    if (item.url) URL.revokeObjectURL(item.url);
    item.file = new File([image], `${item.file.name.replace(/\.[^.]+$/, '')}.png`, { type: 'image/png' });
    item.url = URL.createObjectURL(item.file);
    // A imagem marcada é nova: passa pela análise de novo.
    analyze(item);
  },
  onAttachmentSpoilerChange: (active, type) => {
    attachmentSpoiler = { active, type };
    composer.setAttachmentSpoiler(active, type);
  },
  onRequestEmoji: anchor => { openEmojiPanel(anchor, composer); },
  onRequestGif: () => { flashNotice('Os GIFs ficam com o app. Aqui é só um exemplo.'); },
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
    name: item.file.name,
    size: item.file.size,
    previewUrl: item.url ?? undefined,
    phase: item.phase,
    error: item.error,
    canSpoil: item.file.type.startsWith('image/') || item.file.type.startsWith('video/'),
  };
}

function renderPending(): void {
  composer.setAttachments(pending.map(toAttachment));
}

function problemWith(file: File): string | null {
  if (/erro/i.test(file.name)) return 'Arquivo recusado pela análise (simulado).';
  const extension = `.${(file.name.split('.').pop() ?? '').toLowerCase()}`;
  if (!ACCEPTED.has(extension)) return 'Tipo de arquivo não aceito.';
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
    const problem = problemWith(item.file);
    item.phase = problem ? 'error' : 'ready';
    item.error = problem ?? undefined;
    renderPending();
  }, 1500);
}

function addFiles(files: File[]): void {
  if (editingId) {
    composer.setFeedback('Não dá para anexar arquivos ao editar uma mensagem.');
    return;
  }
  composer.setFeedback(null);
  const room = MAX_FILES - pending.length;
  if (files.length > room) composer.setFeedback(`Até ${String(MAX_FILES)} arquivos por mensagem.`);
  for (const file of files.slice(0, Math.max(0, room))) {
    const item: PendingFile = { id: crypto.randomUUID(), file, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null, phase: 'analyzing' };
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
  const files: SentFile[] = ready.map(item => ({ name: item.file.name, size: item.file.size, type: item.file.type, url: item.url }));
  const message: DemoMessage = {
    id: crypto.randomUUID(),
    author: ME,
    contextId: 'canal:geral',
    createdAt: new Date(),
    value,
    files,
    attachmentSpoiler: files.length && attachmentSpoiler.active ? attachmentSpoiler.type : null,
    replyTo: replyTo ? { id: replyTo.id, authorName: replyTo.author.name, text: plainText(replyTo.value).slice(0, 80) } : null,
  };
  list.append([message], { scrollToBottom: true });

  // As URLs dos arquivos enviados continuam vivas: a mensagem as mostra.
  for (const item of pending) window.clearTimeout(item.timer);
  pending = [];
  renderPending();
  attachmentSpoiler = { active: false, type: 'spoiler' };
  composer.setAttachmentSpoiler(false, 'spoiler');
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
  if (button.dataset.action === 'reply') startReply(message); else startEditing(message);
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

// ---------------------------------------------------------------------------
// Segunda instância: conversa direta no painel estreito
// ---------------------------------------------------------------------------

const SIDE_DRAFT_KEY = 'tottem-demo:rascunho:direta';
const sideList = new MessageList<DemoMessage>(byId('side-messages', HTMLElement), { renderContent });
sideList.replace([{ id: 'd1', author: BRUNO, contextId: 'direta:bruno', createdAt: minutesAgo(3), value: 'Oi! Me avisa quando sair a programação?' }]);
sideList.root.addEventListener('click', revealSpoilers);

const side = createChatComposer(byId('side-composer', HTMLDivElement), {
  id: 'mensagem-direta',
  ariaLabel: 'Mensagem para Bruno Lima',
  placeholder: 'Conversar com @Bruno',
  initialValue: storageGet(SIDE_DRAFT_KEY),
  maxLength: MAX_LENGTH,
  mentionOptions: MEMBERS,
  onChange: value => { storageSet(SIDE_DRAFT_KEY, value); },
  onRequestEmoji: anchor => { openEmojiPanel(anchor, side); },
  onSubmit: async ({ value }) => {
    await delay(200);
    sideList.append([{ id: crypto.randomUUID(), author: ME, contextId: 'direta:bruno', createdAt: new Date(), value }], { scrollToBottom: true });
    storageSet(SIDE_DRAFT_KEY, '');
    window.setTimeout(() => {
      sideList.append([{ id: crypto.randomUUID(), author: BRUNO, contextId: 'direta:bruno', createdAt: new Date(), value: 'Recebido! 👍' }], { scrollToBottom: true });
    }, 900);
  },
});
