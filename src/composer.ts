/**
 * Monta a caixa de digitação, a barra de formatação e os painéis, e liga os módulos.
 * Cada chamada cria uma instância isolada: IDs gerados, ouvintes presos ao AbortController
 * da instância e painéis/diálogos dentro do elemento raiz.
 */

import { AttachmentTray, isImageAttachment } from './attachments';
import { codeInfo, codeSource, copyText, createCodeCard, parseCodeMarkdown, refreshCodeCard, setCodeCopyState, type CodeAction } from './codeBlock';
import { CodeDialog } from './codeDialog';
import { ColorPicker } from './colorPicker';
import {
  EditorHistory, SelectionKeeper, button, caretAt, closestElement, createTranslator, h, liveRange,
  restoreTextSelection, safeImageUrl, saveTextSelection, selectRange, uniqueId, type Instance,
} from './core';
import {
  EDITOR_ATTRIBUTES, RICH_PREFIX, countGraphemes, normalizeHexColor, parseMessage, safeHref,
  sanitizeMessageHtml, serializeMessageDetailed, type FoldParts, type ParsedMention, type SpoilerType,
} from './format/message';
import {
  QuoteKeys, applyColor, applySpoiler, execNative, linkifyEditor, normalizeEditor, readToolbarState,
  toggleSpoiler, type FormatKey, type Tri,
} from './formatting';
import { createIcon, setIcon, type IconName } from './icons';
import { editableImage } from './editableImage';
import { ImageEditor } from './imageEditor';
import { MentionMenu, createMentionElement } from './mentions';
import type { Message } from './messages';
import { linkName } from './linkAttachment';
import { SPOILER_REVEALED_CLASS, SPOILER_TEXT_SELECTOR, setupSpoilerDust } from './spoilerDust';
import type { ChatComposerController, ChatComposerOptions, ComposerAttachment, EmojiInsert, MentionOption, TextColor } from './types';

/** Cores de texto da mensagem: dados gravados (não tema). O app pode trocar por `textColors`. */
export const DEFAULT_TEXT_COLORS: ReadonlyArray<TextColor & { label: Message }> = [
  { label: 'Branco', value: '#ffffff' },
  { label: 'Cinza', value: '#9ca3af' },
  { label: 'Verde', value: '#4caf78' },
  { label: 'Azul', value: '#529cca' },
  { label: 'Amarelo', value: '#e5c84b' },
  { label: 'Laranja', value: '#f29d49' },
  { label: 'Vermelho', value: '#e06464' },
  { label: 'Roxo', value: '#7a52ff' },
];

const TYPING_INTERVAL = 2500;
const CODE_FENCE = /^```([a-z0-9_+-]{1,64})?(?::([a-z0-9_+-]{1,64}))?[ \t]*\r?\n([\s\S]*?)\r?\n?```\s*$/i;

/** Lê "```linguagem:tema\ncódigo\n```". */
export function parseCodeFence(markdown: string): { language: string | null; theme: string | null; code: string } {
  const match = CODE_FENCE.exec(markdown.trim());
  if (!match) return { language: null, theme: null, code: markdown };
  return { language: match[1] ?? null, theme: match[2] ?? null, code: match[3] ?? '' };
}

type PanelName = 'lists' | 'color' | 'spoiler';

export function createChatComposer(host: HTMLElement, options: ChatComposerOptions): ChatComposerController {
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;
  const abort = new AbortController();
  const { signal } = abort;
  const t = createTranslator(options.translate);
  const prefix = uniqueId();
  const folds = options.folds === true;
  const maxLength = options.maxLength !== undefined && options.maxLength > 0 ? Math.floor(options.maxLength) : null;

  const root = h(doc, 'div', { className: 'chat-composer', attrs: { lang: options.lang ?? 'pt-BR' } });
  root.dataset.composerId = prefix;
  const inst: Instance = { doc, win, root, signal, t, prefix, objectUrls: new Set() };

  let sending = false;
  let disabled = false;
  let destroyed = false;
  let lastTyping = Number.NEGATIVE_INFINITY;
  let ownFeedback = false;
  let reply: { authorName: string; content: string } | null = null;
  let editing: string | null = null;
  let openPanel: PanelName | null = null;
  /** Bloco de código em edição pela janela (a do compositor ou a do app). */
  let codeTarget: HTMLElement | null = null;

  // Avisos e faixas de contexto ----------------------------------------------
  const feedback = h(doc, 'div', { className: 'chat-composer__feedback', attrs: { role: 'alert' } });
  const notice = h(doc, 'div', { className: 'chat-composer__notice', attrs: { role: 'status' } });
  /** Avisos só para leitor de tela (por exemplo, "Código copiado."). */
  const announcer = h(doc, 'div', { className: 'chat-composer__visually-hidden', attrs: { role: 'status', 'aria-live': 'polite' } });
  const contextBar = h(doc, 'div', { className: 'chat-composer__context' });
  contextBar.hidden = true;
  const contextIcon = h(doc, 'span', { className: 'chat-composer__context-icon', attrs: { 'aria-hidden': 'true' } });
  const contextText = h(doc, 'span', { className: 'chat-composer__context-text' });
  const contextCancel = h(doc, 'button', { className: 'chat-composer__context-cancel', text: t('Cancelar'), attrs: { type: 'button' } });
  contextBar.append(contextIcon, contextText, contextCancel);

  // Caixa ----------------------------------------------------------------------
  const box = h(doc, 'div', { className: 'chat-composer__box' });
  const editor = h(doc, 'div', {
    className: 'chat-composer__editor',
    attrs: {
      id: options.id, contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': options.ariaLabel,
      'data-placeholder': options.placeholder, spellcheck: 'true', translate: 'no',
    },
  });
  editor.dataset.empty = 'true';
  const keeper = new SelectionKeeper(editor);
  const history = new EditorHistory(editor);

  const tray = new AttachmentTray(inst, {
    remove: options.onRemoveAttachment,
    edit: options.onEditedImage ? item => { void editImage(item); } : undefined,
    spoilerChange: options.onAttachmentSpoilerChange,
  });

  const row = h(doc, 'div', { className: 'chat-composer__row' });
  // O clipe só aceita links: abre a janela "Anexar por link". O compositor não recebe arquivos.
  const attachButton = button(inst, { label: t('Anexar por link'), icon: 'attach', className: 'chat-composer__icon-button chat-composer__action' });
  row.append(attachButton, h(doc, 'span', { className: 'chat-composer__divider', attrs: { 'aria-hidden': 'true' } }), editor);

  const actions = h(doc, 'div', { className: 'chat-composer__actions' });
  const mentionButton = button(inst, { label: t('Mencionar alguém'), icon: 'mention', className: 'chat-composer__icon-button chat-composer__action' });
  mentionButton.setAttribute('aria-expanded', 'false');
  mentionButton.setAttribute('aria-haspopup', 'dialog');
  // Emojis e figurinhas: à direita do "Mencionar alguém". A janela é do app (onRequestEmoji).
  const emojiButton = options.onRequestEmoji
    ? button(inst, { label: t('Emojis e figurinhas'), icon: 'smile', className: 'chat-composer__icon-button chat-composer__action' })
    : null;
  actions.append(mentionButton);
  if (emojiButton) actions.append(emojiButton);
  // Enviar só aparece no celular (toque ou caixa estreita); no computador, Enter envia.
  const sendButton = button(inst, { label: t('Enviar mensagem'), title: t('Enviar mensagem (Enter)'), icon: 'send', className: 'chat-composer__icon-button chat-composer__send' });
  sendButton.disabled = true;
  actions.append(sendButton);
  const counter = h(doc, 'span', { className: 'chat-composer__counter', attrs: { id: `${prefix}-counter` } });
  counter.hidden = true;
  const actionsColumn = h(doc, 'div', { className: 'chat-composer__actions-column' }, [actions, counter]);
  row.append(actionsColumn);
  editor.setAttribute('aria-describedby', counter.id);

  // Barra de formatação ----------------------------------------------------------
  const toolbar = h(doc, 'div', { className: 'chat-composer__toolbar', attrs: { role: 'toolbar', 'aria-label': t('Formatação da mensagem') } });
  const formatButtons = new Map<FormatKey, HTMLButtonElement>();
  const formatSpecs: { key: FormatKey; label: Message; title: Message; glyph: string; tag: 'b' | 'i' | 'u' | 's' }[] = [
    { key: 'bold', label: 'Negrito', title: 'Negrito (Ctrl+B)', glyph: 'B', tag: 'b' },
    { key: 'italic', label: 'Itálico', title: 'Itálico (Ctrl+I)', glyph: 'I', tag: 'i' },
    { key: 'underline', label: 'Sublinhado', title: 'Sublinhado (Ctrl+U)', glyph: 'U', tag: 'u' },
    { key: 'strikeThrough', label: 'Tachado', title: 'Tachado', glyph: 'S', tag: 's' },
  ];
  for (const spec of formatSpecs) {
    const node = button(inst, { label: t(spec.label), title: t(spec.title), className: 'chat-composer__icon-button chat-composer__tool', pressed: false });
    node.append(h(doc, spec.tag, { text: spec.glyph, attrs: { 'aria-hidden': 'true' } }));
    node.dataset.format = spec.key;
    formatButtons.set(spec.key, node);
    toolbar.append(node);
  }
  const toolDivider = (): HTMLElement => h(doc, 'span', { className: 'chat-composer__tool-divider', attrs: { 'aria-hidden': 'true' } });
  const tool = (label: Message, icon: IconName, extra: { pressed?: boolean; panel?: string } = {}): HTMLButtonElement => {
    const node = button(inst, { label: t(label), icon, className: 'chat-composer__icon-button chat-composer__tool', ...(extra.pressed === undefined ? {} : { pressed: extra.pressed }) });
    if (extra.panel) { node.setAttribute('aria-haspopup', 'true'); node.setAttribute('aria-expanded', 'false'); node.setAttribute('aria-controls', extra.panel); }
    return node;
  };
  const listsButton = tool('Listas', 'bullets', { pressed: false, panel: `${prefix}-lists` });
  const quoteButton = tool('Citação', 'quote', { pressed: false });
  const codeButton = tool('Inserir código', 'code');
  const spoilerButton = tool('Texto oculto (spoiler)', 'eyeOff', { pressed: false, panel: `${prefix}-spoiler` });
  const colorButton = tool('Cor do texto', 'color', { pressed: false, panel: `${prefix}-color` });
  toolbar.append(toolDivider(), listsButton, quoteButton, codeButton, spoilerButton, toolDivider(), colorButton);
  // Emojis e figurinhas vêm da janela do app (onRequestEmoji); o botão fica na barra de baixo.
  const foldButton = folds ? tool('Bloco retrátil', 'fold') : null;
  if (foldButton) toolbar.append(foldButton);
  const pollButton = options.onCreatePoll ? tool('Criar enquete', 'poll') : null;
  if (pollButton) toolbar.append(toolDivider(), pollButton);

  // Painéis ------------------------------------------------------------------------
  const panel = (name: PanelName, label: Message): HTMLDivElement => {
    const node = h(doc, 'div', { className: `chat-composer__panel chat-composer__panel--${name}`, attrs: { id: `${prefix}-${name}`, role: 'group', 'aria-label': t(label) } });
    node.hidden = true;
    return node;
  };
  const listsPanel = panel('lists', 'Tipos de lista');
  const bulletButton = h(doc, 'button', { className: 'chat-composer__menu-item', attrs: { type: 'button', 'aria-pressed': 'false' } }, [createIcon(doc, 'bullets'), t('Lista com marcadores')]);
  const numberedButton = h(doc, 'button', { className: 'chat-composer__menu-item', attrs: { type: 'button', 'aria-pressed': 'false' } }, [createIcon(doc, 'numbered'), t('Lista numerada')]);
  listsPanel.append(bulletButton, numberedButton);

  const colorPanel = panel('color', 'Cores do texto');
  const swatches = h(doc, 'div', { className: 'chat-composer__swatches', attrs: { role: 'group', 'aria-label': t('Cores predefinidas') } });
  const colors = (options.textColors ?? DEFAULT_TEXT_COLORS).flatMap(color => {
    const value = normalizeHexColor(color.value);
    return value ? [{ label: options.textColors ? color.label : t(color.label as Message), value }] : [];
  });
  const swatchButtons = colors.map(color => {
    const swatch = h(doc, 'button', { className: 'chat-composer__swatch', attrs: { type: 'button', 'aria-label': color.label, title: color.label, 'aria-pressed': 'false' } });
    swatch.dataset.color = color.value;
    swatch.style.setProperty('--chat-composer-swatch', color.value);
    swatches.append(swatch);
    return swatch;
  });
  const customColor = button(inst, { label: t('Cor personalizada'), icon: 'brush', className: 'chat-composer__icon-button chat-composer__panel-button' });
  customColor.setAttribute('aria-expanded', 'false');
  const defaultColor = button(inst, { label: t('Restaurar cor padrão'), icon: 'close', className: 'chat-composer__icon-button chat-composer__panel-button' });
  colorPanel.append(swatches, h(doc, 'span', { className: 'chat-composer__panel-divider', attrs: { 'aria-hidden': 'true' } }), customColor, defaultColor);

  const spoilerPanel = panel('spoiler', 'Tipos de texto oculto');
  const spoilerLabels: Record<SpoilerType, Message> = { spoiler: 'Spoiler', sensivel: 'Sensível', '18plus': '18+' };
  /** Texto inserido sem seleção, já oculto e selecionado (como no fórum). */
  const spoilerInsertLabels: Record<SpoilerType, Message> = { spoiler: 'Spoiler', sensivel: 'Conteúdo sensível', '18plus': 'Conteúdo +18' };
  const spoilerItems = (Object.keys(spoilerLabels) as SpoilerType[]).map(type => {
    const item = h(doc, 'button', { className: 'chat-composer__menu-item', text: t(spoilerLabels[type]), attrs: { type: 'button' } });
    item.dataset.spoilerType = type;
    return item;
  });
  const spoilerRemove = h(doc, 'button', { className: 'chat-composer__menu-item', text: t('Remover texto oculto'), attrs: { type: 'button' } });
  spoilerPanel.append(...spoilerItems, spoilerRemove);

  const mentionMenu = new MentionMenu(inst, editor, mentionButton, () => { afterChange(); }, () => { closePanels(false); });
  mentionMenu.setOptions(options.mentionOptions ?? []);

  box.append(tray.element, row, toolbar, listsPanel, colorPanel, spoilerPanel, mentionMenu.panel);
  // Partículas do texto oculto, num canvas irmão do editor (fora do texto e do histórico).
  setupSpoilerDust({ host: row, area: editor, signal });
  root.append(feedback, notice, announcer, contextBar, box);

  // Diálogos -------------------------------------------------------------------------
  const dialog = (titleText: Message, fields: Node[], submitText: Message): { node: HTMLDialogElement; form: HTMLFormElement; error: HTMLParagraphElement } => {
    const titleId = `${prefix}-${Math.random().toString(36).slice(2)}`;
    const node = h(doc, 'dialog', { className: 'chat-composer__dialog', attrs: { 'aria-labelledby': titleId } });
    const form = h(doc, 'form', { attrs: { method: 'dialog' } });
    const close = button(inst, { label: t('Fechar'), icon: 'close' });
    const error = h(doc, 'p', { className: 'chat-composer__dialog-error', attrs: { role: 'alert' } });
    const cancel = h(doc, 'button', { className: 'chat-composer__button', text: t('Cancelar'), attrs: { type: 'button' } });
    const submit = h(doc, 'button', { className: 'chat-composer__button chat-composer__button--primary', text: t(submitText), attrs: { type: 'submit' } });
    form.append(
      h(doc, 'div', { className: 'chat-composer__dialog-header' }, [h(doc, 'h2', { text: t(titleText), attrs: { id: titleId } }), close]),
      h(doc, 'div', { className: 'chat-composer__dialog-fields' }, [...fields, error]),
      h(doc, 'div', { className: 'chat-composer__dialog-footer' }, [cancel, submit]),
    );
    node.append(form);
    for (const control of [close, cancel]) control.addEventListener('click', () => { closeDialog(node); keeper.restore(); }, { signal });
    node.addEventListener('cancel', () => { win.setTimeout(() => { keeper.restore(); }, 0); }, { signal });
    node.addEventListener('click', event => { if (event.target === node) { closeDialog(node); keeper.restore(); } }, { signal });
    root.append(node);
    return { node, form, error };
  };
  const codeDialog = new CodeDialog(inst, {
    submit: markdown => { insertCodeMarkdown(markdown); },
    cancel: () => { cancelCode(); },
  });
  const urlId = `${prefix}-url`;
  const labelId = `${prefix}-url-label`;
  const linkUrl = h(doc, 'input', { className: 'chat-composer__input', attrs: { id: urlId, type: 'url', placeholder: 'https://', autocomplete: 'off', required: '' } });
  const linkLabel = h(doc, 'input', { className: 'chat-composer__input', attrs: { id: labelId, autocomplete: 'off' } });
  // Com onAttachLink, o endereço vira um anexo acima da caixa; sem ela, entra no texto como link.
  const attachesLink = Boolean(options.onAttachLink);
  const linkDialog = attachesLink
    ? dialog('Anexar por link', [
      h(doc, 'label', { text: t('Endereço da imagem, vídeo ou arquivo (HTTP ou HTTPS)'), attrs: { for: urlId } }), linkUrl,
      h(doc, 'label', { text: t('Nome (opcional)'), attrs: { for: labelId } }), linkLabel,
      h(doc, 'p', { className: 'chat-composer__dialog-hint', text: t('O anexo aparece acima da caixa e vai junto com a mensagem.') }),
    ], 'Anexar')
    : dialog('Anexar por link', [
      h(doc, 'label', { text: t('Endereço do arquivo, vídeo ou site (HTTP ou HTTPS)'), attrs: { for: urlId } }), linkUrl,
      h(doc, 'label', { text: t('Texto do link (opcional)'), attrs: { for: labelId } }), linkLabel,
      h(doc, 'p', { className: 'chat-composer__dialog-hint', text: t('O link entra no texto da mensagem; a prévia aparece depois do envio.') }),
    ], 'Inserir link');

  const picker = new ColorPicker(inst);
  const imageEditor = new ImageEditor(inst, picker);

  host.append(root);

  // Funções auxiliares -------------------------------------------------------------------

  function openDialog(node: HTMLDialogElement): void {
    if (typeof node.showModal === 'function') node.showModal(); else node.setAttribute('open', '');
  }
  function closeDialog(node: HTMLDialogElement): void {
    if (!node.open) return;
    if (typeof node.close === 'function') node.close(); else node.removeAttribute('open');
  }

  /** Menção aberta de um texto gravado (rascunho, edição): o cargo leva a cor dele. */
  function createMention(mention: ParsedMention, token: string): HTMLElement {
    return createMentionElement(doc, mention, token, mention.kind === 'role' ? mentionMenu.roleColor(mention.id) : null);
  }

  /** Pinta de novo as menções de cargo da caixa (as cores vêm de `mentionOptions`). */
  function paintRoleMentions(): void {
    for (const node of editor.querySelectorAll<HTMLElement>('.chat-composer__mention[data-mention-kind="role"]')) {
      const color = mentionMenu.roleColor(node.dataset.mentionId ?? '');
      if (color) node.style.setProperty('--chat-composer-role-color', color);
      else node.style.removeProperty('--chat-composer-role-color');
      if (!node.getAttribute('style')) node.removeAttribute('style');
    }
  }

  function createFold(collapsed: boolean): FoldParts {
    const fold = h(doc, 'section', { className: 'chat-composer__fold', attrs: { contenteditable: 'false', [EDITOR_ATTRIBUTES.fold]: '' } });
    if (collapsed) fold.setAttribute(EDITOR_ATTRIBUTES.foldCollapsed, '');
    const head = h(doc, 'div', { className: 'chat-composer__fold-head', attrs: { 'data-fold-head': '' } });
    const toggle = button(inst, { label: t(collapsed ? 'Expandir bloco' : 'Recolher bloco'), icon: collapsed ? 'chevronDown' : 'chevronUp', className: 'chat-composer__fold-toggle' });
    toggle.setAttribute(EDITOR_ATTRIBUTES.ui, '');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    const title = h(doc, 'div', { className: 'chat-composer__fold-title', attrs: { contenteditable: 'true', role: 'textbox', 'aria-label': t('Título do bloco'), [EDITOR_ATTRIBUTES.foldTitle]: '', 'data-placeholder': t('Título do bloco') } });
    const remove = button(inst, { label: t('Remover bloco retrátil'), icon: 'close', className: 'chat-composer__fold-delete' });
    remove.setAttribute(EDITOR_ATTRIBUTES.ui, '');
    const body = h(doc, 'div', { className: 'chat-composer__fold-body', attrs: { contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Texto do bloco'), [EDITOR_ATTRIBUTES.foldBody]: '', 'data-placeholder': t('Escreva o conteúdo…') } });
    body.hidden = collapsed;
    head.append(toggle, title, remove);
    fold.append(head, body);
    return { root: fold, title, body };
  }

  function buildValue(value: string): DocumentFragment {
    const parsed = parseMessage(value, { document: doc, folds, createMention, createFold, createCode: pre => createCodeCard(inst, pre) });
    return parsed.fragment;
  }

  function normalize(): void {
    const before = editor.innerHTML;
    const saved = saveTextSelection(editor, liveRange(editor));
    normalizeEditor(editor);
    if (editor.innerHTML !== before && saved && doc.activeElement === editor) {
      const range = restoreTextSelection(editor, saved);
      if (range) selectRange(range);
    }
  }

  function serialize(): ReturnType<typeof serializeMessageDetailed> {
    return serializeMessageDetailed(editor, { folds });
  }

  function hasStructure(): boolean {
    return editor.querySelector(`blockquote, ul, ol, pre, [${EDITOR_ATTRIBUTES.fold}], [${EDITOR_ATTRIBUTES.mention}], [${EDITOR_ATTRIBUTES.emoji}]`) !== null;
  }

  function emitChange(value?: string): void {
    options.onChange?.(value ?? serialize().value);
  }

  function setFeedbackText(message: string | null, own: boolean): void {
    feedback.textContent = message ?? '';
    ownFeedback = own && message !== null;
    root.classList.toggle('chat-composer--error', Boolean(message));
  }

  function controls(): HTMLButtonElement[] {
    return [...root.querySelectorAll<HTMLButtonElement>('button')].filter(node => !node.closest('dialog, .chat-composer__picker') && !node.closest(`[${EDITOR_ATTRIBUTES.fold}]`));
  }

  function updateUi(): void {
    const result = serialize();
    const text = result.text.trim();
    editor.dataset.empty = String(!text && !hasStructure());
    const length = countGraphemes(result.value);
    if (maxLength !== null) {
      const near = length >= Math.floor(maxLength * 0.9);
      counter.hidden = !near;
      counter.textContent = near ? t('{count}/{max}', { count: length.toLocaleString('pt-BR'), max: maxLength.toLocaleString('pt-BR') }) : '';
      counter.classList.toggle('chat-composer__counter--over', length > maxLength);
      counter.setAttribute('aria-label', near ? t('{count} de {max} caracteres', { count: length, max: maxLength }) : '');
      if (ownFeedback && length <= maxLength) setFeedbackText(null, false);
    }
    const blocked = sending || disabled;
    sendButton.disabled = blocked || (!text && !tray.hasSendable()) || tray.blocksSubmit();
  }

  function setState(node: HTMLButtonElement, state: Tri): void {
    node.classList.toggle('chat-composer__tool--active', state === 'on');
    node.classList.toggle('chat-composer__tool--mixed', state === 'mixed');
    node.setAttribute('aria-pressed', state === 'mixed' ? 'mixed' : String(state === 'on'));
  }

  function syncToolbar(): void {
    const range = liveRange(editor) ?? keeper.saved();
    const state = readToolbarState(editor, range);
    for (const [key, node] of formatButtons) setState(node, state.formats[key]);
    setState(quoteButton, state.quote);
    setState(spoilerButton, state.spoiler);
    const list = state.orderedList === 'on' ? 'on' : state.unorderedList === 'on' ? 'on' : state.unorderedList === 'off' && state.orderedList === 'off' ? 'off' : 'mixed';
    setState(listsButton, list);
    setIcon(listsButton, state.orderedList === 'on' ? 'numbered' : 'bullets');
    setState(bulletButton, state.unorderedList);
    setState(numberedButton, state.orderedList);
    const mixed = state.colorMixed;
    setState(colorButton, mixed ? 'mixed' : state.color ? 'on' : 'off');
    colorButton.style.setProperty('--chat-composer-text-color', !mixed && state.color ? state.color : 'currentcolor');
    colorButton.title = mixed ? t('Cor do texto: cores diferentes') : t('Cor do texto');
    for (const swatch of swatchButtons) setState(swatch, !mixed && state.color === swatch.dataset.color ? 'on' : 'off');
    spoilerRemove.hidden = state.spoiler === 'off';
  }

  function syncControls(): void {
    const blocked = sending || disabled;
    editor.setAttribute('contenteditable', String(!blocked));
    editor.setAttribute('aria-disabled', String(blocked));
    editor.querySelectorAll<HTMLElement>(`[${EDITOR_ATTRIBUTES.foldTitle}], [${EDITOR_ATTRIBUTES.foldBody}]`).forEach(field => { field.setAttribute('contenteditable', String(!blocked)); });
    root.setAttribute('aria-busy', String(sending));
    root.classList.toggle('chat-composer--disabled', blocked);
    for (const node of controls()) {
      if (node === sendButton) continue;
      node.disabled = blocked;
    }
    tray.setDisabled(blocked);
    updateUi();
  }

  /** Depois de qualquer mudança feita pelo compositor (botões, painéis, colar). */
  function afterChange(record = true): void {
    normalize();
    // Cartões copiados pelo desfazer/refazer antes de o realce chegar.
    editor.querySelectorAll(`[${EDITOR_ATTRIBUTES.code}]`).forEach(refreshCodeCard);
    keeper.remember();
    if (record) history.record();
    syncToolbar();
    updateUi();
    emitChange();
  }

  function blocked(): boolean { return sending || disabled || destroyed; }

  function closePanels(focusTrigger = false): void {
    const triggers: Record<PanelName, HTMLButtonElement> = { lists: listsButton, color: colorButton, spoiler: spoilerButton };
    const opened = openPanel;
    for (const [name, node] of [['lists', listsPanel], ['color', colorPanel], ['spoiler', spoilerPanel]] as const) {
      node.hidden = true;
      triggers[name].setAttribute('aria-expanded', 'false');
    }
    openPanel = null;
    if (mentionMenu.isOpen) mentionMenu.close(false);
    if (focusTrigger && opened) triggers[opened].focus();
  }

  function positionPanel(node: HTMLElement, trigger: HTMLElement): void {
    const trig = trigger.getBoundingClientRect();
    const frame = box.getBoundingClientRect();
    node.style.left = `${Math.max(0, Math.min(trig.left - frame.left, box.clientWidth - node.offsetWidth - 8))}px`;
    node.style.bottom = `${Math.max(0, frame.bottom - trig.top + 8)}px`;
  }

  function togglePanel(name: PanelName): void {
    const nodes: Record<PanelName, [HTMLDivElement, HTMLButtonElement]> = { lists: [listsPanel, listsButton], color: [colorPanel, colorButton], spoiler: [spoilerPanel, spoilerButton] };
    const [node, trigger] = nodes[name];
    const opening = node.hidden;
    keeper.remember();
    closePanels();
    picker.close(false);
    if (!opening || blocked()) return;
    node.hidden = false;
    openPanel = name;
    trigger.setAttribute('aria-expanded', 'true');
    syncToolbar();
    positionPanel(node, trigger);
    node.querySelector<HTMLElement>('button:not([hidden])')?.focus();
  }

  function insertNodes(nodes: Node[], range?: Range): void {
    const target = range ?? liveRange(editor) ?? keeper.restore();
    target.deleteContents();
    const fragment = doc.createDocumentFragment();
    fragment.append(...nodes);
    const last = fragment.lastChild;
    target.insertNode(fragment);
    if (last) {
      const caret = doc.createRange();
      if (last.nodeType === 3) caret.setStart(last, (last as Text).data.length); else caret.setStartAfter(last);
      caret.collapse(true);
      selectRange(caret);
    }
  }

  function insertBlock(node: HTMLElement): void {
    history.record();
    const range = keeper.restore();
    range.deleteContents();
    range.insertNode(node);
    const after = doc.createTextNode('\u200b');
    node.after(after);
    caretAt(after, 1);
    afterChange();
  }

  /** Abre a janela de código: a do app (`onRequestCode`) ou a do compositor. */
  function requestCode(seed: string, card: HTMLElement | null): void {
    codeTarget = card;
    const existing = card ? (({ language, theme }) => ({ language, theme }))(codeInfo(card)) : null;
    if (options.onRequestCode) options.onRequestCode(seed, existing);
    else codeDialog.open(seed, existing);
  }

  /** Recebe "```linguagem:tema\ncódigo\n```": troca o bloco em edição ou insere um novo. */
  function insertCodeMarkdown(markdown: string): void {
    const target = codeTarget;
    codeTarget = null;
    if (blocked()) return;
    const card = createCodeCard(inst, codeSource(doc, parseCodeMarkdown(markdown)));
    if (!target?.isConnected || !editor.contains(target)) { insertBlock(card); return; }
    history.record();
    target.replaceWith(card);
    editor.focus({ preventScroll: true });
    const caret = doc.createRange();
    caret.setStartAfter(card);
    caret.collapse(true);
    selectRange(caret);
    afterChange();
  }

  function cancelCode(): void {
    codeTarget = null;
    keeper.restore();
  }

  /** Editar, copiar e remover, nos botões da barra do bloco. */
  function codeAction(action: CodeAction, card: HTMLElement, trigger: HTMLElement): void {
    const { code } = codeInfo(card);
    if (action === 'copy') {
      void copyText(root, code).then(copied => {
        announcer.textContent = copied ? t('Código copiado.') : t('A cópia foi bloqueada pelo navegador. Use Ctrl+C ou Ctrl+X.');
        if (!copied || destroyed) return;
        // "Copiado!" com o ícone de confirmação por 2 segundos.
        setCodeCopyState(inst, trigger, true);
        win.setTimeout(() => { setCodeCopyState(inst, trigger, false); }, 2000);
      });
      return;
    }
    if (blocked()) return;
    closePanels();
    if (action === 'edit') { requestCode(code, card); return; }
    history.record();
    // Entre duas linhas de texto, o bloco vira uma quebra: as linhas não se juntam.
    const inline = (node: Node | null): boolean => node !== null && (node.nodeType === 3
      ? (node as Text).data.replaceAll(String.fromCharCode(0x200b), '') !== ''
      : node.nodeType === 1 && !/^(BR|DIV|P|UL|OL|BLOCKQUOTE|PRE|SECTION)$/.test((node as Element).tagName) && !(node as Element).hasAttribute(EDITOR_ATTRIBUTES.code));
    const keepLines = inline(card.previousSibling) && inline(card.nextSibling);
    const replacement = keepLines ? doc.createElement('br') : null;
    const after = card.nextSibling;
    if (replacement) card.replaceWith(replacement); else card.remove();
    editor.focus({ preventScroll: true });
    const caret = doc.createRange();
    if (replacement) caret.setStartAfter(replacement);
    else if (after?.isConnected) caret.setStartBefore(after);
    else { caret.selectNodeContents(editor); caret.collapse(false); }
    caret.collapse(true);
    selectRange(caret);
    afterChange();
  }

  /** Quebra de linha com Shift+Enter fora de citação e lista. */
  function insertLineBreak(): void {
    const range = liveRange(editor);
    if (!range) return;
    range.deleteContents();
    const br = doc.createElement('br');
    range.insertNode(br);
    let next = br.nextSibling;
    while (next?.nodeType === 3 && !(next as Text).data.replace(/\u200b/g, '')) next = next.nextSibling;
    // No fim de um bloco, o navegador precisa de um segundo <br> para mostrar a linha nova.
    if (!next || next.nodeType === 1 && /^(DIV|P|UL|OL|BLOCKQUOTE|PRE|SECTION)$/.test((next as Element).tagName)) br.after(doc.createElement('br'));
    const caret = doc.createRange();
    caret.setStartAfter(br);
    caret.collapse(true);
    selectRange(caret);
  }

  function linkify(caret: Range | null): void {
    if (linkifyEditor(editor, caret)) keeper.remember();
  }

  /** Um clique duplo no lápis não abre duas vezes enquanto a imagem é baixada. */
  let preparingImage = false;

  async function editImage(item: ComposerAttachment): Promise<void> {
    if (blocked() || preparingImage || imageEditor.isOpen || !item.previewUrl || !isImageAttachment(item)) return;
    const src = item.previewUrl;
    preparingImage = true;
    try {
      // Imagem de outro site: baixada com CORS ou pelo buscador do app (imageProxy).
      const source = await editableImage(src, win, options.imageProxy);
      if (source) {
        const opened = await imageEditor.open({
          src: source.url,
          name: item.name,
          onSave: image => { options.onEditedImage?.(item.id, image); },
          onClose: () => { source.release(); },
        });
        if (opened) return;
        source.release();
      }
      // A imagem abre, mas o site não deixa salvar o desenho (e o app não tem buscador).
      const refused = !source && await canLoadImage(src);
      setFeedbackText(t(refused ? 'Este site não permite editar a imagem.' : 'Não foi possível abrir esta imagem.'), true);
    } finally {
      preparingImage = false;
    }
  }

  function canLoadImage(src: string): Promise<boolean> {
    return new Promise(resolve => {
      const probe = new Image();
      probe.onload = () => { resolve(true); };
      probe.onerror = () => { resolve(false); };
      probe.src = src;
    });
  }

  function clearEditor(): void {
    const quote = quoteKeys;
    quote.reset();
    mentionMenu.close(false);
    closePanels();
    if (doc.activeElement === editor) {
      // Limpa a formatação pendente, para a próxima mensagem não herdar negrito ou cor.
      const paragraph = doc.createElement('p');
      paragraph.append(doc.createElement('br'));
      editor.replaceChildren(paragraph);
      caretAt(paragraph, 0);
      execNative(doc, 'removeFormat');
      editor.replaceChildren();
      caretAt(editor, 0);
    } else {
      editor.replaceChildren();
    }
    keeper.set(null);
    history.reset();
    syncToolbar();
    updateUi();
  }

  async function submit(): Promise<void> {
    if (blocked()) return;
    linkify(null);
    normalize();
    const result = serialize();
    const hasText = result.text.trim().length > 0;
    if (!hasText && !tray.hasSendable()) return;
    if (tray.blocksSubmit()) return;
    if (maxLength !== null && countGraphemes(result.value) > maxLength) {
      setFeedbackText(t('Mensagem maior do que o permitido ({max} caracteres).', { max: maxLength.toLocaleString('pt-BR') }), true);
      return;
    }
    closePanels();
    picker.close(false);
    sending = true;
    syncControls();
    const accepted = await options.onSubmit({ value: hasText ? result.value : '', text: result.text, mentions: result.mentions })
      .then(() => true, () => false);
    sending = false;
    if (!destroyed) syncControls();
    if (destroyed) return;
    if (accepted) {
      editor.focus({ preventScroll: true });
      clearEditor();
      emitChange('');
    } else {
      editor.focus({ preventScroll: true });
      keeper.restore();
    }
  }

  const quoteKeys = new QuoteKeys(editor, () => { afterChange(); });

  function command(name: 'bold' | 'italic' | 'underline' | 'strikeThrough' | 'insertUnorderedList' | 'insertOrderedList'): void {
    if (blocked()) return;
    quoteKeys.reset();
    history.record();
    closePanels();
    keeper.restore();
    execNative(doc, name);
    afterChange();
  }

  function renderContext(): void {
    contextText.replaceChildren();
    if (editing !== null) {
      contextBar.hidden = false;
      contextBar.dataset.kind = 'editing';
      contextIcon.replaceChildren(createIcon(doc, 'pencil'));
      contextText.append(h(doc, 'strong', { text: editing || t('Editando mensagem') }));
      contextCancel.hidden = !options.onCancelEditing;
      contextCancel.setAttribute('aria-label', t('Cancelar edição'));
    } else if (reply) {
      contextBar.hidden = false;
      contextBar.dataset.kind = 'reply';
      contextIcon.replaceChildren(createIcon(doc, 'reply'));
      const snippet = reply.content.replace(/\s+/g, ' ').trim();
      // A frase traduzida pode mudar a posição do nome: divide no marcador.
      const marker = '\u0000';
      const [before = '', after = ''] = t('Respondendo a {name}', { name: marker }).split(marker);
      contextText.append(
        before,
        h(doc, 'strong', { text: `@${reply.authorName}` }),
        after,
        snippet ? h(doc, 'span', { className: 'chat-composer__context-snippet', text: `: ${snippet.length > 120 ? `${snippet.slice(0, 117)}…` : snippet}` }) : '',
      );
      contextCancel.hidden = !options.onCancelReply;
      contextCancel.setAttribute('aria-label', t('Cancelar resposta'));
    } else {
      contextBar.hidden = true;
      delete contextBar.dataset.kind;
    }
  }

  // Eventos da caixa ------------------------------------------------------------------------

  editor.addEventListener('keydown', event => {
    // IME: durante a composição, Enter não envia.
    if (event.isComposing || event.key === 'Process') return;
    // Teclas nos botões do bloco de código são dos botões (Enter clica, não envia).
    if (event.target instanceof Element && event.target !== editor && event.target.closest(`[${EDITOR_ATTRIBUTES.code}]`)) return;
    if (mentionMenu.handleKey(event)) return;
    const key = event.key;
    const ctrl = event.ctrlKey || event.metaKey;
    if (key === 'Escape') {
      if (openPanel || mentionMenu.isOpen) { closePanels(); return; }
      if (editing !== null && options.onCancelEditing) { event.preventDefault(); options.onCancelEditing(); return; }
      if (reply && options.onCancelReply) { event.preventDefault(); options.onCancelReply(); }
      return;
    }
    if (ctrl && !event.altKey && (key.toLowerCase() === 'z' || key.toLowerCase() === 'y')) {
      event.preventDefault();
      const redo = key.toLowerCase() === 'y' || event.shiftKey;
      if (redo ? history.redo() : history.undo()) afterChange(false);
      return;
    }
    if (blocked()) { if (key === 'Enter') event.preventDefault(); return; }
    const shiftEnter = key === 'Enter' && event.shiftKey;
    if (!shiftEnter && key !== 'Shift') quoteKeys.reset();
    const element = closestElement(liveRange(editor)?.startContainer ?? null);
    if (key === 'Enter' && element?.closest(`[${EDITOR_ATTRIBUTES.foldTitle}]`)) {
      event.preventDefault();
      element.closest(`[${EDITOR_ATTRIBUTES.fold}]`)?.querySelector<HTMLElement>(`[${EDITOR_ATTRIBUTES.foldBody}]`)?.focus();
      return;
    }
    if (shiftEnter) {
      event.preventDefault();
      history.record();
      linkify(null);
      if (quoteKeys.lineBreak()) return;
      if (element?.closest('li')) { execNative(doc, 'insertParagraph'); afterChange(); return; }
      insertLineBreak();
      afterChange();
      return;
    }
    if (key === 'Backspace' && quoteKeys.backspace()) { event.preventDefault(); return; }
    if (key === 'Enter') {
      event.preventDefault();
      void submit();
    }
  }, { signal });

  editor.addEventListener('beforeinput', event => {
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      event.preventDefault();
      if (event.inputType === 'historyUndo' ? history.undo() : history.redo()) afterChange(false);
      return;
    }
    if (blocked()) { event.preventDefault(); return; }
    if (event.inputType === 'insertFromDrop' || event.inputType === 'insertFromPaste' && !event.dataTransfer) {
      // Colar e soltar passam pela lista de permissões (ouvintes de paste/drop).
      if (event.inputType === 'insertFromDrop') event.preventDefault();
    }
  }, { signal });

  editor.addEventListener('input', event => {
    const inputEvent = event;
    if (inputEvent.isComposing) return;
    const type = inputEvent.inputType;
    if (type === 'historyUndo' || type === 'historyRedo') return;
    quoteKeys.reset();
    if (!serialize().text.trim() && !hasStructure() && (type.startsWith('delete') || type === 'insertText')) {
      if (editor.querySelector('br') && !editor.textContent.replace(/\u200b/g, '')) editor.replaceChildren();
    }
    const data = inputEvent.data ?? '';
    if (/\s/.test(data) || type === 'insertParagraph' || type === 'insertLineBreak') linkify(liveRange(editor));
    normalize();
    keeper.remember();
    mentionMenu.update();
    history.schedule();
    syncToolbar();
    updateUi();
    emitChange();
    const now = Date.now();
    if (options.onTyping && now - lastTyping >= TYPING_INTERVAL && (type.startsWith('insert') || type.startsWith('delete'))) {
      lastTyping = now;
      options.onTyping();
    }
  }, { signal });

  editor.addEventListener('compositionend', () => { mentionMenu.update(); updateUi(); }, { signal });

  editor.addEventListener('paste', event => {
    event.preventDefault();
    if (blocked()) return;
    const data = event.clipboardData;
    if (!data) return;
    // Só texto entra: arquivos colados são ignorados (o compositor só aceita links).
    const html = data.getData('text/html');
    const text = data.getData('text/plain');
    if (!html && !text) return;
    history.record();
    let fragment: DocumentFragment;
    if (html) {
      const clean = sanitizeMessageHtml(html, { styleColors: false, folds }, doc);
      fragment = buildValue(`${RICH_PREFIX}${clean}`);
    } else {
      fragment = buildValue(text.replace(/\r\n?/g, '\n'));
    }
    insertNodes([...fragment.childNodes]);
    afterChange();
  }, { signal });

  editor.addEventListener('drop', event => {
    event.preventDefault();
    if (blocked()) return;
    const data = event.dataTransfer;
    if (!data || data.files.length) return;
    const text = data.getData('text/plain');
    if (!text) return;
    const position = typeof doc.caretPositionFromPoint === 'function' ? doc.caretPositionFromPoint(event.clientX, event.clientY) : null;
    let point: Range | undefined;
    if (position && editor.contains(position.offsetNode)) {
      point = doc.createRange();
      point.setStart(position.offsetNode, position.offset);
      point.collapse(true);
    }
    history.record();
    editor.focus({ preventScroll: true });
    insertNodes([...buildValue(text).childNodes], point);
    afterChange();
  }, { signal });

  editor.addEventListener('blur', () => {
    keeper.remember();
    linkify(null);
    updateUi();
  }, { signal });

  editor.addEventListener('pointerdown', () => { quoteKeys.reset(); }, { signal });

  editor.addEventListener('click', event => {
    const trigger = (event.target as Element | null)?.closest<HTMLElement>('[data-code-action]');
    const card = trigger?.closest<HTMLElement>(`[${EDITOR_ATTRIBUTES.code}]`);
    if (!trigger || !card) return;
    event.preventDefault();
    codeAction(trigger.dataset.codeAction as CodeAction, card, trigger);
  }, { signal });

  editor.addEventListener('click', event => {
    const target = (event.target as Element | null)?.closest<HTMLButtonElement>('.chat-composer__fold-toggle, .chat-composer__fold-delete');
    if (!target || blocked()) return;
    const fold = target.closest(`[${EDITOR_ATTRIBUTES.fold}]`);
    if (!fold) return;
    history.record();
    if (target.classList.contains('chat-composer__fold-delete')) {
      fold.remove();
    } else {
      const body = fold.querySelector<HTMLElement>(`[${EDITOR_ATTRIBUTES.foldBody}]`);
      const collapsed = !fold.hasAttribute(EDITOR_ATTRIBUTES.foldCollapsed);
      fold.toggleAttribute(EDITOR_ATTRIBUTES.foldCollapsed, collapsed);
      if (body) body.hidden = collapsed;
      setIcon(target, collapsed ? 'chevronDown' : 'chevronUp');
      target.setAttribute('aria-expanded', String(!collapsed));
      target.setAttribute('aria-label', t(collapsed ? 'Expandir bloco' : 'Recolher bloco'));
      target.title = target.getAttribute('aria-label') ?? '';
    }
    afterChange();
  }, { signal });

  doc.addEventListener('selectionchange', () => {
    const range = liveRange(editor);
    revealAtCaret(range);
    if (range) { keeper.remember(); syncToolbar(); }
  }, { signal });

  /** O trecho oculto onde está o cursor fica à mostra para quem escreve. */
  function revealAtCaret(range: Range | null): void {
    const inside = range ? closestElement(range.startContainer)?.closest(SPOILER_TEXT_SELECTOR) : null;
    editor.querySelectorAll(`.${SPOILER_REVEALED_CLASS}`).forEach(element => {
      if (element === inside) return;
      element.classList.remove(SPOILER_REVEALED_CLASS);
      if (!element.classList.length) element.removeAttribute('class');
    });
    if (inside && editor.contains(inside)) inside.classList.add(SPOILER_REVEALED_CLASS);
  }

  // Botões não roubam o foco da caixa (a seleção continua visível).
  box.addEventListener('pointerdown', event => {
    const target = (event.target as Element | null)?.closest('button');
    if (!target || target.closest(`[${EDITOR_ATTRIBUTES.fold}]`)) return;
    keeper.remember();
    if (doc.activeElement === editor && !target.closest('.chat-composer__attachments')) event.preventDefault();
  }, { signal });

  doc.addEventListener('pointerdown', event => {
    const target = event.target as Node | null;
    if (!target || (!openPanel && !mentionMenu.isOpen)) return;
    const inside = [listsPanel, colorPanel, spoilerPanel, mentionMenu.panel, listsButton, colorButton, spoilerButton, mentionButton, picker.panel].some(node => node.contains(target));
    if (!inside) closePanels();
  }, { signal });

  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (openPanel || mentionMenu.isOpen) && !(event.target instanceof Node && editor.contains(event.target))) {
      event.preventDefault();
      closePanels(true);
    }
  }, { signal });

  for (const node of [listsPanel, colorPanel, spoilerPanel]) {
    node.addEventListener('keydown', event => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
      const buttons = [...node.querySelectorAll<HTMLButtonElement>('button')].filter(item => !item.hidden);
      const current = buttons.indexOf(doc.activeElement as HTMLButtonElement);
      const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
      event.preventDefault();
      buttons[(current + direction + buttons.length) % buttons.length]?.focus();
    }, { signal });
  }

  win.addEventListener('resize', () => {
    const map: Record<PanelName, [HTMLElement, HTMLElement]> = { lists: [listsPanel, listsButton], color: [colorPanel, colorButton], spoiler: [spoilerPanel, spoilerButton] };
    if (openPanel) { const [node, trigger] = map[openPanel]; positionPanel(node, trigger); }
  }, { signal });

  // Botões ---------------------------------------------------------------------------------

  for (const [key, node] of formatButtons) node.addEventListener('click', () => { command(key); }, { signal });
  bulletButton.addEventListener('click', () => { command('insertUnorderedList'); }, { signal });
  numberedButton.addEventListener('click', () => { command('insertOrderedList'); }, { signal });
  listsButton.addEventListener('click', () => { togglePanel('lists'); }, { signal });
  colorButton.addEventListener('click', () => { togglePanel('color'); }, { signal });
  spoilerButton.addEventListener('click', () => { togglePanel('spoiler'); }, { signal });

  quoteButton.addEventListener('click', () => {
    if (blocked()) return;
    history.record();
    closePanels();
    keeper.restore();
    if (quoteKeys.inQuote()) execNative(doc, 'outdent'); else execNative(doc, 'formatBlock', 'blockquote');
    quoteKeys.reset();
    afterChange();
  }, { signal });

  for (const swatch of swatchButtons) {
    swatch.addEventListener('click', () => {
      if (blocked()) return;
      history.record();
      closePanels();
      const range = keeper.restore();
      const result = applyColor(editor, range, swatch.dataset.color ?? null);
      if (result) keeper.set(result);
      afterChange();
    }, { signal });
  }
  customColor.addEventListener('click', () => {
    if (blocked()) return;
    keeper.remember();
    const range = keeper.saved();
    const element = closestElement(range?.startContainer ?? null);
    const current = element ? element.closest(`span[${EDITOR_ATTRIBUTES.color}]`)?.getAttribute(EDITOR_ATTRIBUTES.color) : null;
    picker.open(customColor, current ?? '#7a52ff', color => {
      history.record();
      closePanels();
      const target = keeper.restore();
      const result = applyColor(editor, target, color);
      if (result) keeper.set(result);
      afterChange();
    });
  }, { signal });
  defaultColor.addEventListener('click', () => {
    if (blocked()) return;
    history.record();
    closePanels();
    const range = keeper.restore();
    const result = applyColor(editor, range, null);
    if (result) keeper.set(result);
    afterChange();
  }, { signal });

  for (const item of spoilerItems) {
    item.addEventListener('click', () => {
      if (blocked()) return;
      history.record();
      closePanels();
      const type = item.dataset.spoilerType as SpoilerType;
      const result = toggleSpoiler(editor, keeper.restore(), type, t(spoilerInsertLabels[type]));
      if (result) keeper.set(result);
      afterChange();
    }, { signal });
  }
  spoilerRemove.addEventListener('click', () => {
    if (blocked()) return;
    history.record();
    closePanels();
    const result = applySpoiler(editor, keeper.restore(), null);
    if (result) keeper.set(result);
    afterChange();
  }, { signal });

  codeButton.addEventListener('click', () => {
    if (blocked()) return;
    keeper.remember();
    closePanels();
    requestCode(keeper.saved()?.toString() ?? '', null);
  }, { signal });

  attachButton.addEventListener('click', () => {
    if (blocked()) return;
    keeper.remember();
    closePanels();
    linkDialog.form.reset();
    linkDialog.error.textContent = '';
    linkLabel.value = attachesLink ? '' : keeper.saved()?.toString().trim() ?? '';
    openDialog(linkDialog.node);
    linkUrl.focus();
  }, { signal });
  linkDialog.form.addEventListener('submit', event => {
    event.preventDefault();
    const href = safeHref(linkUrl.value);
    if (!href) { linkDialog.error.textContent = t('Por enquanto só aceitamos links HTTP/HTTPS.'); return; }
    closeDialog(linkDialog.node);
    if (options.onAttachLink) {
      // O app mostra o anexo com setAttachments; o texto da mensagem não muda.
      keeper.restore();
      options.onAttachLink({ url: href, name: linkLabel.value.trim() || linkName(href) });
      return;
    }
    history.record();
    const range = keeper.restore();
    const anchor = doc.createElement('a');
    anchor.setAttribute('href', href);
    anchor.textContent = linkLabel.value.trim() || href;
    insertNodes([anchor, doc.createTextNode(' ')], range);
    afterChange();
  }, { signal });

  foldButton?.addEventListener('click', () => {
    if (blocked()) return;
    const parts = createFold(false);
    insertBlock(parts.root);
    parts.title.focus();
  }, { signal });
  pollButton?.addEventListener('click', () => { if (!blocked()) options.onCreatePoll?.(); }, { signal });
  emojiButton?.addEventListener('click', () => { keeper.remember(); closePanels(); if (!blocked()) options.onRequestEmoji?.(emojiButton); }, { signal });
  mentionButton.addEventListener('click', () => { if (blocked()) return; keeper.remember(); mentionMenu.openFromButton(keeper.saved()); }, { signal });
  sendButton.addEventListener('click', () => { void submit(); }, { signal });
  contextCancel.addEventListener('click', () => {
    if (editing !== null) options.onCancelEditing?.();
    else if (reply) options.onCancelReply?.();
  }, { signal });

  // Estado inicial -----------------------------------------------------------------------------
  if (options.initialValue) editor.replaceChildren(buildValue(options.initialValue));
  normalizeEditor(editor);
  history.reset();
  syncToolbar();
  updateUi();

  // Controle público ---------------------------------------------------------------------------
  const controller: ChatComposerController = {
    editor,
    getValue: () => serialize().value,
    setValue(value: string) {
      if (destroyed) return;
      quoteKeys.reset();
      mentionMenu.close(false);
      editor.replaceChildren(buildValue(value));
      normalizeEditor(editor);
      keeper.set(null);
      history.reset();
      syncToolbar();
      updateUi();
    },
    clear() { if (!destroyed) clearEditor(); },
    focus() {
      if (destroyed) return;
      editor.focus({ preventScroll: true });
      const range = keeper.saved();
      if (range) selectRange(range);
    },
    getLength: () => countGraphemes(serialize().value),
    setDisabled(value: boolean) {
      disabled = value;
      if (value) { closePanels(); picker.close(false); }
      syncControls();
    },
    setAttachments(items: readonly ComposerAttachment[]) {
      tray.set(items);
      tray.setDisabled(sending || disabled);
      updateUi();
    },
    setReply(value) { reply = value ? { authorName: value.authorName, content: value.content } : null; renderContext(); },
    setEditing(label) { editing = label; renderContext(); },
    setFeedback(message) { setFeedbackText(message, false); },
    setNotice(message) { notice.textContent = message ?? ''; },
    setMentionOptions(list: readonly MentionOption[]) { mentionMenu.setOptions(list); paintRoleMentions(); },
    insertEmoji(emoji: EmojiInsert) {
      if (blocked() || !emoji.text) return;
      history.record();
      const range = keeper.restore();
      let node: Node;
      const image = safeImageUrl(emoji.imageUrl);
      if (image) {
        const img = h(doc, 'img', { className: 'chat-composer__emoji', attrs: { alt: emoji.label ?? emoji.text, title: emoji.label ?? emoji.text, draggable: 'false', contenteditable: 'false', [EDITOR_ATTRIBUTES.emoji]: emoji.text } });
        img.src = image;
        node = img;
      } else {
        node = doc.createTextNode(emoji.text);
      }
      insertNodes([node], range);
      afterChange();
    },
    insertCode(markdown: string) { insertCodeMarkdown(markdown); },
    cancelCode() { cancelCode(); },
    saved: () => keeper.saved(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      history.cancel();
      imageEditor.close();
      picker.close(false);
      for (const node of root.querySelectorAll('dialog')) closeDialog(node);
      abort.abort();
      for (const url of inst.objectUrls) URL.revokeObjectURL(url);
      inst.objectUrls.clear();
      root.remove();
    },
  };
  return controller;
}
