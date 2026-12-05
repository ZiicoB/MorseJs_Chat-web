/**
 * Formato gravado das mensagens do chat do TottemCamp.
 *
 * - Texto simples: linhas separadas por "\n", menções como token e emojis como texto.
 * - Mensagem formatada: RICH_PREFIX seguido de HTML com uma lista fechada de elementos.
 *
 * Tudo o que entra (setValue, colar, HTML de fora) passa por `serializeMessage`, que só
 * sabe escrever os elementos permitidos. `sanitizeMessageHtml` é a mesma rotina aplicada a
 * um HTML qualquer.
 */

export const RICH_PREFIX = '::tottem-rich::' as const;

export type SpoilerType = 'spoiler' | 'sensivel' | '18plus';
export const SPOILER_TYPES: readonly SpoilerType[] = ['spoiler', 'sensivel', '18plus'];

export type MentionKind = 'user' | 'role';

/** `@[Nome](user:<id>)` ou `@[Nome](role:<id>)`. */
export const MENTION_TOKEN_PATTERN = /@\[([^\]\n]{1,100})\]\((user|role):([^)\s]{1,128})\)/g;
/** Prévias de link, acrescentadas pelo app ao enviar. */
export const CARD_MARKER_PATTERN = /::tottem-card:[0-9a-f-]{36}::/gi;
/** Spoiler dos anexos, no começo do texto. Pertence ao app. */
export const ATTACHMENT_SPOILER_PATTERN = /^::tottem-attachment-spoiler:(spoiler|sensivel|18plus)::/;

const CODE_ATTRIBUTE = /^[a-z0-9_+-]{1,64}$/i;
const URL_IN_TEXT = /https?:\/\/[^\s<>"]+/gi;
const ZERO_WIDTH = /[\u200b\ufeff]/g;

export function isSpoilerType(value: unknown): value is SpoilerType {
  return typeof value === 'string' && (SPOILER_TYPES as readonly string[]).includes(value);
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function escapeAttribute(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}

/** Nome seguro para dentro do token: sem colchetes nem quebras de linha. */
export function cleanMentionName(name: string): string {
  return name.replace(/[[\]\n\r]/g, '').trim().slice(0, 100) || '?';
}

export function mentionToken(name: string, kind: MentionKind, id: string): string {
  return `@[${cleanMentionName(name)}](${kind}:${id})`;
}

export interface ParsedMention { name: string; kind: MentionKind; id: string }

export function parseMentionToken(token: string): ParsedMention | null {
  const match = new RegExp(`^${MENTION_TOKEN_PATTERN.source}$`).exec(token);
  if (!match) return null;
  const [, name, kind, id] = match;
  if (name === undefined || id === undefined || (kind !== 'user' && kind !== 'role')) return null;
  return { name, kind, id };
}

/** Só `http:`/`https:`, sem usuário e senha. Devolve o texto original, para a ida e volta ser exata. */
export function safeHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!/^https?:\/\//i.test(value) || /[\s<>"]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    return value;
  } catch {
    return null;
  }
}

/** Cor como `#rrggbb` minúsculo, ou null. Aceita #rgb, #rrggbb e rgb()/rgba() opacos. */
export function normalizeHexColor(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short) return `#${short.slice(1).map(part => part + part).join('')}`;
  if (/^#[0-9a-f]{6}$/.test(text)) return text;
  const rgb = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(text);
  if (rgb) {
    const alpha = rgb[4];
    if (alpha !== undefined && alpha !== '1' && alpha !== '100%') return null;
    const parts = [rgb[1], rgb[2], rgb[3]].map(part => Number(part));
    if (parts.some(part => !Number.isInteger(part) || part > 255)) return null;
    return `#${parts.map(part => part.toString(16).padStart(2, '0')).join('')}`;
  }
  return null;
}

const graphemes = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
/** Emojis compostos contam como um caractere. */
export function countGraphemes(text: string): number {
  return Array.from(graphemes.segment(text)).length;
}

// ---------------------------------------------------------------------------
// Serialização
// ---------------------------------------------------------------------------

/** Atributos que o compositor usa no editor para os elementos especiais. */
export const EDITOR_ATTRIBUTES = {
  ui: 'data-editor-ui',
  /** Cartão do bloco de código: só o `<pre>` de dentro é gravado. */
  code: 'data-code-card',
  mention: 'data-mention-token',
  emoji: 'data-emoji',
  color: 'data-color',
  spoiler: 'data-spoiler',
  spoilerType: 'data-spoiler-type',
  fold: 'data-fold',
  foldTitle: 'data-fold-title',
  foldBody: 'data-fold-body',
  foldCollapsed: 'data-fold-collapsed',
} as const;

type Token =
  | { kind: 'inline'; html: string; text: string; visible: string }
  | { kind: 'break' }
  | { kind: 'block'; html: string; visible: string };

interface Context {
  /** Encontrou algo que só existe na mensagem formatada. */
  rich: boolean;
  folds: boolean;
  /** Ao colar: cores de estilo (`style`, `<font>`) vêm do tema de outra página e são descartadas. */
  styleColors: boolean;
  ids: Set<string>;
}

const DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'NOSCRIPT', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'HEAD', 'TITLE', 'META', 'LINK']);
const BLOCKS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'DL', 'DT', 'DD', 'FIGURE', 'FIGCAPTION', 'ADDRESS', 'HR', 'SUMMARY', 'DETAILS', 'FIELDSET', 'CENTER']);
const CELLS = new Set(['TD', 'TH']);

function atLineStart(tokens: Token[]): boolean {
  const last = tokens.at(-1);
  return !last || last.kind !== 'inline';
}

function trimTrailingBreaks(tokens: Token[]): Token[] {
  const copy = [...tokens];
  while (copy.at(-1)?.kind === 'break') copy.pop();
  return copy;
}

function tokensToHtml(tokens: readonly Token[]): string {
  return tokens.map(token => token.kind === 'break' ? '<br>' : token.html).join('');
}

function tokensToText(tokens: readonly Token[]): string {
  return tokens.map(token => token.kind === 'break' ? '\n' : token.kind === 'inline' ? token.text : `\n${token.visible}\n`).join('');
}

function tokensToVisible(tokens: readonly Token[]): string {
  let result = '';
  for (const token of tokens) {
    if (token.kind === 'break') result += '\n';
    else if (token.kind === 'inline') result += token.visible;
    else result += `${result && !result.endsWith('\n') ? '\n' : ''}${token.visible}\n`;
  }
  return result;
}

function pushText(tokens: Token[], value: string): void {
  const clean = value.replace(ZERO_WIDTH, '').replace(/\u00a0/g, ' ');
  clean.split('\n').forEach((line, index) => {
    if (index > 0) tokens.push({ kind: 'break' });
    if (line) tokens.push({ kind: 'inline', html: escapeHtml(line), text: line, visible: line });
  });
}

function isElement(node: Node): node is HTMLElement {
  return node.nodeType === 1;
}

/** Texto de um bloco de código, com `<br>` e linhas de `<div>` como "\n". */
function preformattedText(root: Node): string {
  let result = '';
  const visit = (node: Node): void => {
    if (node.nodeType === 3) { result += (node.nodeValue ?? '').replace(ZERO_WIDTH, ''); return; }
    if (!isElement(node) || node.hasAttribute(EDITOR_ATTRIBUTES.ui)) return;
    if (node.tagName === 'BR') { result += '\n'; return; }
    const block = node.tagName === 'DIV' || node.tagName === 'P';
    if (block && result && !result.endsWith('\n')) result += '\n';
    node.childNodes.forEach(visit);
    if (block && !result.endsWith('\n')) result += '\n';
  };
  root.childNodes.forEach(visit);
  return result.replace(/\n$/, '');
}

function elementColor(element: HTMLElement, context: Context): string | null {
  const data = element.getAttribute(EDITOR_ATTRIBUTES.color);
  if (data !== null) return normalizeHexColor(data);
  if (!context.styleColors) return null;
  return normalizeHexColor(element.tagName === 'FONT' ? element.getAttribute('color') : null) ?? normalizeHexColor(element.style.color);
}

/** Envolve o conteúdo num elemento inline; quebras finais ficam do lado de fora. */
function wrapInline(tokens: Token[], inner: Token[], open: string, close: string): void {
  const trailing: Token[] = [];
  while (inner.at(-1)?.kind === 'break') { inner.pop(); trailing.push({ kind: 'break' }); }
  if (inner.length) tokens.push({ kind: 'inline', html: `${open}${tokensToHtml(inner)}${close}`, text: tokensToText(inner), visible: tokensToVisible(inner) });
  tokens.push(...trailing);
}

function serializeChildren(node: Node, context: Context): Token[] {
  const tokens: Token[] = [];
  node.childNodes.forEach(child => { serializeNode(child, tokens, context); });
  return tokens;
}

/** Bloco de linha (`<div>`, `<p>`…): o conteúdo seguido de uma quebra. */
function serializeLineBlock(element: HTMLElement, tokens: Token[], context: Context): void {
  const start = tokens.length;
  const addedBreak = !atLineStart(tokens);
  if (addedBreak) tokens.push({ kind: 'break' });
  const contentStart = tokens.length;
  element.childNodes.forEach(child => { serializeNode(child, tokens, context); });
  const empty = addedBreak ? tokens.length === contentStart && tokens.at(-1)?.kind === 'break' : tokens.length === start;
  if (empty) { tokens.length = start; return; }
  const last = tokens.at(-1);
  if (last?.kind === 'inline') tokens.push({ kind: 'break' });
}

/** Linhas internas de citação, item de lista ou corpo de bloco retrátil. */
function lines(element: Node, context: Context): Token[] {
  return trimTrailingBreaks(serializeChildren(element, context));
}

function pushBlock(tokens: Token[], html: string, visible: string): void {
  // "a<br><ul>" e "a<ul>" aparecem iguais: grava a forma curta.
  if (tokens.at(-1)?.kind === 'break' && tokens.at(-2)?.kind === 'inline') tokens.pop();
  tokens.push({ kind: 'block', html, visible });
}

function serializeList(element: HTMLElement, tokens: Token[], context: Context): void {
  const tag = element.tagName === 'OL' ? 'ol' : 'ul';
  const items: { html: string; visible: string }[] = [];
  let loose: Token[] = [];
  const flush = (): void => {
    const content = trimTrailingBreaks(loose);
    if (content.length) items.push({ html: tokensToHtml(content), visible: tokensToVisible(content) });
    loose = [];
  };
  element.childNodes.forEach(child => {
    if (isElement(child) && child.tagName === 'LI') {
      flush();
      const content = lines(child, context);
      items.push({ html: tokensToHtml(content), visible: tokensToVisible(content).replace(/\n$/, '') });
    } else if (isElement(child) && (child.tagName === 'UL' || child.tagName === 'OL')) {
      // Lista aninhada fora de <li>: entra no item anterior.
      const nested: Token[] = [];
      serializeList(child, nested, context);
      const previous = items.at(-1);
      const html = tokensToHtml(nested);
      if (previous) { previous.html += html; previous.visible += `\n${tokensToVisible(nested)}`; }
      else items.push({ html, visible: tokensToVisible(nested) });
    } else {
      serializeNode(child, loose, context);
    }
  });
  flush();
  if (!items.length) return;
  context.rich = true;
  pushBlock(tokens, `<${tag}>${items.map(item => `<li>${item.html}</li>`).join('')}</${tag}>`, items.map(item => `• ${item.visible}`).join('\n'));
}

function serializeFold(element: HTMLElement, tokens: Token[], context: Context): void {
  const title = element.querySelector<HTMLElement>(`[${EDITOR_ATTRIBUTES.foldTitle}]`) ?? element.querySelector('summary');
  const body = element.querySelector<HTMLElement>(`[${EDITOR_ATTRIBUTES.foldBody}]`) ?? element.querySelector(':scope > div');
  if (!context.folds) {
    // Sem a extensão, título e corpo viram linhas comuns.
    if (title) serializeLineBlock(title, tokens, context);
    if (body) serializeLineBlock(body, tokens, context);
    return;
  }
  const titleTokens = title ? trimTrailingBreaks(serializeChildren(title, context)).filter(token => token.kind === 'inline') : [];
  const bodyTokens = body ? lines(body, context) : [];
  const open = element.tagName === 'DETAILS' ? element.hasAttribute('open') : !element.hasAttribute(EDITOR_ATTRIBUTES.foldCollapsed);
  context.rich = true;
  pushBlock(tokens, `<details data-fold${open ? ' open' : ''}><summary>${tokensToHtml(titleTokens)}</summary><div>${tokensToHtml(bodyTokens)}</div></details>`,
    `${tokensToVisible(titleTokens)}\n${tokensToVisible(bodyTokens)}`);
}

function serializeNode(node: Node, tokens: Token[], context: Context): void {
  if (node.nodeType === 3) { pushText(tokens, node.nodeValue ?? ''); return; }
  if (!isElement(node) && node.nodeType !== 11) return;
  if (node.nodeType === 11) { node.childNodes.forEach(child => { serializeNode(child, tokens, context); }); return; }
  const element = node as HTMLElement;
  const tag = element.tagName;
  if (element.hasAttribute(EDITOR_ATTRIBUTES.ui)) return;
  if (element.hasAttribute(EDITOR_ATTRIBUTES.code)) {
    const source = element.querySelector(':scope > pre');
    if (source) serializeNode(source, tokens, context);
    return;
  }

  const token = element.getAttribute(EDITOR_ATTRIBUTES.mention);
  if (token !== null) {
    const mention = parseMentionToken(token);
    if (mention) {
      context.ids.add(mention.id);
      tokens.push({ kind: 'inline', html: escapeHtml(token), text: token, visible: `@${mention.name}` });
    } else {
      pushText(tokens, element.textContent);
    }
    return;
  }
  const emoji = element.getAttribute(EDITOR_ATTRIBUTES.emoji);
  if (emoji !== null) { pushText(tokens, emoji); return; }
  if (element.hasAttribute(EDITOR_ATTRIBUTES.fold) || tag === 'DETAILS') { serializeFold(element, tokens, context); return; }
  if (DROP.has(tag)) return;

  switch (tag) {
    case 'BR': tokens.push({ kind: 'break' }); return;
    case 'STRONG': case 'B': case 'EM': case 'I': case 'U': case 'INS': case 'S': case 'STRIKE': case 'DEL': {
      const name = { STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', U: 'u', INS: 'u', S: 's', STRIKE: 's', DEL: 's' }[tag];
      const inner = serializeChildren(element, context);
      if (inner.some(item => item.kind === 'inline')) context.rich = true;
      wrapInline(tokens, inner, `<${name}>`, `</${name}>`);
      return;
    }
    case 'A': {
      const href = safeHref(element.getAttribute('href'));
      const inner = serializeChildren(element, context);
      if (!href) { tokens.push(...inner); return; }
      const plain = inner.length === 1 && inner[0]?.kind === 'inline' && inner[0].html === escapeHtml(href);
      if (!plain && inner.some(item => item.kind === 'inline')) context.rich = true;
      wrapInline(tokens, inner, `<a href="${escapeAttribute(href)}">`, '</a>');
      return;
    }
    case 'CODE': {
      if (element.closest('pre')) break;
      const text = element.textContent.replace(ZERO_WIDTH, '');
      if (!text) return;
      context.rich = true;
      tokens.push({ kind: 'inline', html: `<code>${escapeHtml(text)}</code>`, text, visible: text });
      return;
    }
    case 'PRE': {
      const text = preformattedText(element);
      const language = element.getAttribute('data-language');
      const theme = element.getAttribute('data-theme');
      const attributes = `${language && CODE_ATTRIBUTE.test(language) ? ` data-language="${language}"` : ''}${theme && CODE_ATTRIBUTE.test(theme) ? ` data-theme="${theme}"` : ''}`;
      context.rich = true;
      pushBlock(tokens, `<pre${attributes}><code>${escapeHtml(text)}</code></pre>`, text);
      return;
    }
    case 'BLOCKQUOTE': {
      const content = lines(element, context);
      if (!content.length) return;
      context.rich = true;
      pushBlock(tokens, `<blockquote>${tokensToHtml(content)}</blockquote>`, tokensToVisible(content).replace(/\n$/, '').split('\n').map(line => `> ${line}`).join('\n'));
      return;
    }
    case 'UL': case 'OL': serializeList(element, tokens, context); return;
    case 'LI': serializeLineBlock(element, tokens, context); return;
    default: break;
  }

  if (tag === 'CODE') { pushText(tokens, element.textContent); return; }

  if (tag === 'SPAN' || tag === 'FONT' || tag === 'MARK') {
    let inner = serializeChildren(element, context);
    const spoiler = element.getAttribute(EDITOR_ATTRIBUTES.spoiler) === 'true';
    const color = elementColor(element, context);
    if (color) {
      const before = inner;
      inner = [];
      if (before.some(item => item.kind === 'inline')) context.rich = true;
      wrapInline(inner, before, `<span data-color="${color}">`, '</span>');
    }
    if (spoiler) {
      const rawType = element.getAttribute(EDITOR_ATTRIBUTES.spoilerType);
      const type = isSpoilerType(rawType) ? rawType : 'spoiler';
      if (inner.some(item => item.kind === 'inline')) context.rich = true;
      wrapInline(tokens, inner, `<span data-spoiler="true" data-spoiler-type="${type}">`, '</span>');
      return;
    }
    tokens.push(...inner);
    return;
  }

  if (BLOCKS.has(tag)) { serializeLineBlock(element, tokens, context); return; }
  if (CELLS.has(tag)) {
    const inner = serializeChildren(element, context);
    if (!atLineStart(tokens) && inner.length) tokens.push({ kind: 'inline', html: ' ', text: ' ', visible: ' ' });
    tokens.push(...inner);
    return;
  }
  // Elemento desconhecido: só o conteúdo.
  element.childNodes.forEach(child => { serializeNode(child, tokens, context); });
}

export interface SerializeOptions {
  /** Grava blocos retráteis (extensão proposta, desligada por padrão). */
  folds?: boolean | undefined;
}

export interface SerializedMessage {
  /** Valor gravado: texto simples ou RICH_PREFIX + HTML. */
  value: string;
  /** Texto legível, com menções como "@Nome". */
  text: string;
  /** Ids das menções presentes, sem repetição. */
  mentions: string[];
}

export function serializeMessageDetailed(root: Node, options: SerializeOptions = {}): SerializedMessage {
  const context: Context = { rich: false, folds: options.folds === true, styleColors: true, ids: new Set() };
  const tokens = trimTrailingBreaks(serializeChildren(root, context));
  const value = context.rich ? `${RICH_PREFIX}${tokensToHtml(tokens)}` : tokensToText(tokens);
  return { value, text: tokensToVisible(tokens).replace(/\n+$/, ''), mentions: [...context.ids] };
}

/** Lê o conteúdo do editor e devolve o valor gravado. */
export function serializeMessage(root: HTMLElement, options: SerializeOptions = {}): string {
  return serializeMessageDetailed(root, options).value;
}

export interface SanitizeOptions extends SerializeOptions {
  /** Mantém cores de `style`/`<font>` (padrão: true). Ao colar, use false. */
  styleColors?: boolean | undefined;
}

function parseHtml(html: string, doc: Document): DocumentFragment {
  const template = doc.createElement('template');
  template.innerHTML = html;
  return template.content;
}

/** Passa um HTML qualquer pela lista de permissões e devolve o HTML gravável (sem o prefixo). */
export function sanitizeMessageHtml(html: string, options: SanitizeOptions = {}, doc: Document = document): string {
  const context: Context = { rich: true, folds: options.folds === true, styleColors: options.styleColors !== false, ids: new Set() };
  return tokensToHtml(trimTrailingBreaks(serializeChildren(parseHtml(html, doc), context)));
}

// ---------------------------------------------------------------------------
// Leitura (valor gravado → DOM do editor)
// ---------------------------------------------------------------------------

export interface FoldParts { root: HTMLElement; title: HTMLElement; body: HTMLElement }

export interface ParseOptions {
  document?: Document | undefined;
  folds?: boolean | undefined;
  /** Cria o selo de menção. Padrão: `<span contenteditable="false" data-mention-token>`. */
  createMention?: ((mention: ParsedMention, token: string) => HTMLElement) | undefined;
  /** Cria a estrutura editável do bloco retrátil. */
  createFold?: ((collapsed: boolean) => FoldParts) | undefined;
  /** Troca cada `<pre>` (já filtrado pela lista de permissões) pelo bloco de código do editor. */
  createCode?: ((source: HTMLPreElement) => HTMLElement) | undefined;
  /** Transforma URLs do texto simples em `<a href>`. Padrão: true. */
  linkify?: boolean | undefined;
}

export interface ParsedMessage {
  fragment: DocumentFragment;
  attachmentSpoiler: SpoilerType | null;
}

export function defaultMentionElement(doc: Document, mention: ParsedMention, token: string): HTMLElement {
  const span = doc.createElement('span');
  span.setAttribute('contenteditable', 'false');
  span.setAttribute(EDITOR_ATTRIBUTES.mention, token);
  span.dataset.mentionKind = mention.kind;
  span.dataset.mentionId = mention.id;
  span.textContent = `@${mention.name}`;
  return span;
}

/** Separa URLs em `<a>`, mantendo a pontuação final fora do link. */
export function linkifyText(doc: Document, text: string): Node[] {
  const nodes: Node[] = [];
  let last = 0;
  for (const match of text.matchAll(new RegExp(URL_IN_TEXT.source, 'gi'))) {
    const raw = match[0].replace(/[.,;:!?)\]}'"]+$/, '');
    const href = safeHref(raw);
    const index = match.index;
    if (!href) continue;
    if (index > last) nodes.push(doc.createTextNode(text.slice(last, index)));
    const link = doc.createElement('a');
    link.href = href;
    link.setAttribute('href', href);
    link.textContent = href;
    nodes.push(link);
    last = index + raw.length;
  }
  if (last < text.length) nodes.push(doc.createTextNode(text.slice(last)));
  return nodes;
}

function mentionsInText(doc: Document, text: string, options: ParseOptions, linkify: boolean): Node[] {
  const nodes: Node[] = [];
  let last = 0;
  const push = (value: string): void => {
    if (!value) return;
    if (linkify) nodes.push(...linkifyText(doc, value));
    else nodes.push(doc.createTextNode(value));
  };
  // Cópia própria: matchAll herda o lastIndex do padrão exportado (que o app pode ter usado).
  for (const match of text.matchAll(new RegExp(MENTION_TOKEN_PATTERN.source, 'g'))) {
    const mention = parseMentionToken(match[0]);
    if (!mention) continue;
    push(text.slice(last, match.index));
    nodes.push(options.createMention ? options.createMention(mention, match[0]) : defaultMentionElement(doc, mention, match[0]));
    last = match.index + match[0].length;
  }
  push(text.slice(last));
  return nodes;
}

/** Remove os marcadores do app: prévias de link (ignoradas) e spoiler dos anexos. */
export function stripAppMarkers(value: string): { value: string; attachmentSpoiler: SpoilerType | null } {
  let text = value;
  let attachmentSpoiler: SpoilerType | null = null;
  const spoiler = ATTACHMENT_SPOILER_PATTERN.exec(text);
  if (spoiler && isSpoilerType(spoiler[1])) {
    attachmentSpoiler = spoiler[1];
    text = text.slice(spoiler[0].length);
  }
  return { value: text.replace(CARD_MARKER_PATTERN, ''), attachmentSpoiler };
}

/** Constrói o DOM do editor a partir do valor gravado. */
export function parseMessage(value: string, options: ParseOptions = {}): ParsedMessage {
  const doc = options.document ?? document;
  const { value: clean, attachmentSpoiler } = stripAppMarkers(value);
  const fragment = doc.createDocumentFragment();

  if (!clean.startsWith(RICH_PREFIX)) {
    clean.split('\n').forEach((line, index) => {
      if (index > 0) fragment.append(doc.createElement('br'));
      fragment.append(...mentionsInText(doc, line, options, options.linkify !== false));
    });
    return { fragment, attachmentSpoiler };
  }

  // O HTML canônico só tem elementos da lista, então pode ser montado com segurança.
  const canonical = sanitizeMessageHtml(clean.slice(RICH_PREFIX.length), { folds: options.folds }, doc);
  const parsed = parseHtml(canonical, doc);
  const textNodes: Text[] = [];
  const walker = doc.createTreeWalker(parsed, 4);
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);
  for (const node of textNodes) {
    if (node.parentElement?.closest('code, pre')) continue;
    if (!node.data.includes('@[')) continue;
    node.replaceWith(...mentionsInText(doc, node.data, options, false));
  }
  for (const span of parsed.querySelectorAll<HTMLElement>(`span[${EDITOR_ATTRIBUTES.color}]`)) {
    const color = span.getAttribute(EDITOR_ATTRIBUTES.color);
    if (color) span.style.color = color;
  }
  // Antes dos blocos retráteis, para valer também dentro deles.
  if (options.createCode) {
    for (const pre of [...parsed.querySelectorAll('pre')]) {
      // O bloco adota o próprio <pre>: marca o lugar antes de trocar.
      const marker = doc.createComment('');
      pre.replaceWith(marker);
      marker.replaceWith(options.createCode(pre));
    }
  }
  if (options.folds && options.createFold) {
    const create = options.createFold;
    for (const details of [...parsed.querySelectorAll('details[data-fold]')]) {
      const parts = create(!details.hasAttribute('open'));
      const summary = details.querySelector(':scope > summary');
      const body = details.querySelector(':scope > div');
      if (summary) parts.title.append(...summary.childNodes);
      if (body) parts.body.append(...body.childNodes);
      details.replaceWith(parts.root);
    }
  }
  fragment.append(parsed);
  return { fragment, attachmentSpoiler };
}
