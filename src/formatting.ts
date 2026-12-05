/**
 * Formatação da caixa: negrito, itálico, sublinhado, tachado, listas, citação, código,
 * cor, spoiler e links. B/I/U/S e listas usam os comandos nativos do navegador (que cuidam
 * da formatação pendente ao digitar); cor e spoiler são aplicados à mão, para gravar só
 * `span data-color` e `span data-spoiler`.
 */

import { caretAt, closestElement, liveRange, restoreTextSelection, saveTextSelection, selectRange } from './core';
import { EDITOR_ATTRIBUTES, linkifyText, normalizeHexColor, type SpoilerType } from './format/message';
import { SPOILER_REVEALED_CLASS } from './spoilerDust';

export type NativeCommand = 'bold' | 'italic' | 'underline' | 'strikeThrough' | 'insertUnorderedList' | 'insertOrderedList' | 'formatBlock' | 'outdent' | 'removeFormat' | 'insertParagraph' | 'insertLineBreak' | 'styleWithCSS' | 'copy';

/* eslint-disable @typescript-eslint/no-deprecated --
 * Único ponto de uso de execCommand/queryCommandState: o padrão os marca como obsoletos,
 * mas contenteditable não tem alternativa padronizada e todos os navegadores os mantêm. */
export function hasNativeCommands(doc: Document): boolean {
  return typeof doc.execCommand === 'function' && typeof doc.queryCommandState === 'function';
}

export function execNative(doc: Document, command: NativeCommand, value?: string): boolean {
  if (!hasNativeCommands(doc)) return false;
  try {
    return doc.execCommand(command, false, value);
  } catch {
    return false;
  }
}

export function queryNative(doc: Document, command: NativeCommand): boolean {
  if (!hasNativeCommands(doc)) return false;
  try {
    return doc.queryCommandState(command);
  } catch {
    return false;
  }
}
/* eslint-enable @typescript-eslint/no-deprecated */

const ZW = '\u200b';
const STYLED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'INS', 'S', 'STRIKE', 'DEL', 'SPAN', 'FONT', 'DIV', 'P', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'A', 'PRE', 'CODE', 'BR']);

function isOwnElement(element: Element): boolean {
  if (element.closest(`[${EDITOR_ATTRIBUTES.ui}]`)) return true;
  const own = [EDITOR_ATTRIBUTES.mention, EDITOR_ATTRIBUTES.emoji, EDITOR_ATTRIBUTES.code, EDITOR_ATTRIBUTES.fold, EDITOR_ATTRIBUTES.foldTitle, EDITOR_ATTRIBUTES.foldBody, 'data-fold-head'];
  return own.some(attribute => element.hasAttribute(attribute));
}

function unwrap(element: Element): void {
  element.replaceWith(...element.childNodes);
}

/**
 * Limpa o que o navegador deixa no editor: `<font color>` vira `span data-color`,
 * `style` sai dos elementos de texto e listas presas em `<div>`/`<p>` são soltas.
 */
export function normalizeEditor(editor: HTMLElement): void {
  for (const font of [...editor.querySelectorAll<HTMLElement>('font')]) {
    const color = normalizeHexColor(font.getAttribute('color')) ?? normalizeHexColor(font.style.color);
    if (!color) { unwrap(font); continue; }
    const span = editor.ownerDocument.createElement('span');
    span.setAttribute(EDITOR_ATTRIBUTES.color, color);
    span.append(...font.childNodes);
    font.replaceWith(span);
  }
  for (const element of [...editor.querySelectorAll<HTMLElement>('[style], [class]')]) {
    if (!STYLED_TAGS.has(element.tagName) || isOwnElement(element)) continue;
    if (!element.hasAttribute(EDITOR_ATTRIBUTES.color)) element.removeAttribute('style');
    // O trecho oculto onde está o cursor fica à mostra; essa classe é só da tela.
    if (element.hasAttribute(EDITOR_ATTRIBUTES.spoiler) && element.classList.contains(SPOILER_REVEALED_CLASS)) element.className = SPOILER_REVEALED_CLASS;
    else element.removeAttribute('class');
  }
  for (const span of [...editor.querySelectorAll<HTMLElement>(`span[${EDITOR_ATTRIBUTES.color}]`)]) {
    const color = normalizeHexColor(span.getAttribute(EDITOR_ATTRIBUTES.color));
    if (!color) { unwrap(span); continue; }
    span.setAttribute(EDITOR_ATTRIBUTES.color, color);
    span.removeAttribute('style');
    span.style.color = color;
  }
  for (const span of [...editor.querySelectorAll('span')]) {
    if (span.attributes.length === 0 && !isOwnElement(span)) unwrap(span);
  }
  // Armadilha do Chrome: insertUnorderedList pode deixar a lista dentro de <div> ou <p>.
  for (const list of [...editor.querySelectorAll('ul, ol')]) {
    const parent = list.parentElement;
    if (parent && parent !== editor && (parent.tagName === 'DIV' || parent.tagName === 'P') && !isOwnElement(parent)
      && [...parent.childNodes].every(node => node === list || node.nodeType === 3 && !(node as Text).data.trim())) {
      parent.replaceWith(list);
    }
  }
}

// ---------------------------------------------------------------------------
// Estado da barra
// ---------------------------------------------------------------------------

export type FormatKey = 'bold' | 'italic' | 'underline' | 'strikeThrough';
const FORMAT_SELECTORS: Record<FormatKey, string> = {
  bold: 'strong, b',
  italic: 'em, i',
  underline: 'u, ins',
  strikeThrough: 's, strike, del',
};

/** Elementos que contêm cada trecho selecionado (ou o da posição do cursor). */
export function selectedElements(editor: HTMLElement, range: Range | null): Element[] {
  if (!range || !editor.contains(range.commonAncestorContainer)) return [];
  if (range.collapsed) {
    const element = closestElement(range.startContainer);
    return element ? [element] : [];
  }
  const walker = editor.ownerDocument.createTreeWalker(editor, 4);
  const found: Element[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const parent = node.parentElement;
    if (!parent || !node.data.replace(/\u200b/g, '').length || !range.intersectsNode(node) || parent.closest(`[${EDITOR_ATTRIBUTES.ui}]`)) continue;
    if (node === range.endContainer && range.endOffset === 0) continue;
    if (node === range.startContainer && range.startOffset === node.data.length) continue;
    found.push(parent);
  }
  return found;
}

export type Tri = 'on' | 'off' | 'mixed';

export function triState(values: readonly boolean[]): Tri {
  if (!values.length || values.every(value => !value)) return 'off';
  return values.every(Boolean) ? 'on' : 'mixed';
}

export interface ToolbarState {
  formats: Record<FormatKey, Tri>;
  unorderedList: Tri;
  orderedList: Tri;
  quote: Tri;
  spoiler: Tri;
  /** Cor uniforme da seleção; null = cor do tema. */
  color: string | null;
  /** Cores diferentes na seleção. */
  colorMixed: boolean;
}

function within(editor: HTMLElement, element: Element, selector: string): boolean {
  const found = element.closest(selector);
  return found !== null && editor.contains(found) && found !== editor;
}

export function colorOf(editor: HTMLElement, element: Element): string | null {
  const span = element.closest(`span[${EDITOR_ATTRIBUTES.color}]`);
  return span && editor.contains(span) ? span.getAttribute(EDITOR_ATTRIBUTES.color) : null;
}

export function readToolbarState(editor: HTMLElement, range: Range | null): ToolbarState {
  const elements = selectedElements(editor, range);
  const doc = editor.ownerDocument;
  const focused = doc.activeElement === editor || editor.contains(doc.activeElement);
  const formats = {} as Record<FormatKey, Tri>;
  for (const key of Object.keys(FORMAT_SELECTORS) as FormatKey[]) {
    if (range?.collapsed && focused && hasNativeCommands(doc)) formats[key] = queryNative(doc, key) ? 'on' : 'off';
    else formats[key] = triState(elements.map(element => within(editor, element, FORMAT_SELECTORS[key])));
  }
  const colors = elements.map(element => colorOf(editor, element));
  const first = colors[0] ?? null;
  return {
    formats,
    unorderedList: triState(elements.map(element => element.closest('ul, ol')?.tagName === 'UL' && within(editor, element, 'ul'))),
    orderedList: triState(elements.map(element => element.closest('ul, ol')?.tagName === 'OL' && within(editor, element, 'ol'))),
    quote: triState(elements.map(element => within(editor, element, 'blockquote'))),
    spoiler: triState(elements.map(element => within(editor, element, `[${EDITOR_ATTRIBUTES.spoiler}]`))),
    color: first,
    colorMixed: !colors.every(color => color === first),
  };
}

// ---------------------------------------------------------------------------
// Cor e spoiler, aplicados à mão
// ---------------------------------------------------------------------------

type Unit = Text | HTMLElement;

function isAtomicUnit(node: Node): node is HTMLElement {
  return node.nodeType === 1 && ((node as Element).hasAttribute(EDITOR_ATTRIBUTES.mention) || (node as Element).hasAttribute(EDITOR_ATTRIBUTES.emoji));
}

/** Divide os nós de texto nas bordas da seleção e devolve os trechos inteiros dentro dela. */
function selectedUnits(editor: HTMLElement, range: Range): Unit[] {
  if (range.collapsed) return [];
  const { startContainer, startOffset, endContainer, endOffset } = range;
  if (endContainer.nodeType === 3 && endOffset > 0 && endOffset < (endContainer as Text).data.length) {
    (endContainer as Text).splitText(endOffset);
  }
  if (startContainer.nodeType === 3 && startOffset > 0 && startOffset < (startContainer as Text).data.length) {
    const tail = (startContainer as Text).splitText(startOffset);
    if (endContainer === startContainer) range.setEnd(tail, endOffset - startOffset);
    range.setStart(tail, 0);
  }
  const units: Unit[] = [];
  const walker = editor.ownerDocument.createTreeWalker(editor, 1 | 4, {
    acceptNode: node => {
      const parent = node.parentElement;
      if (parent?.closest(`[${EDITOR_ATTRIBUTES.mention}], [${EDITOR_ATTRIBUTES.emoji}], [${EDITOR_ATTRIBUTES.ui}], pre`)) return 2;
      if (node.nodeType === 1) return isAtomicUnit(node) ? 1 : 3;
      return 1;
    },
  });
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === 3 && !(node as Text).data.length) continue;
    const nodeRange = editor.ownerDocument.createRange();
    nodeRange.selectNode(node);
    const inside = range.compareBoundaryPoints(Range.START_TO_START, nodeRange) <= 0 && range.compareBoundaryPoints(Range.END_TO_END, nodeRange) >= 0;
    if (node.nodeType === 3 && !inside && range.intersectsNode(node)) {
      const text = node as Text;
      const start = text === range.startContainer ? range.startOffset : 0;
      const end = text === range.endContainer ? range.endOffset : text.data.length;
      if (end > start) units.push(text);
      continue;
    }
    if (inside) units.push(node as Unit);
  }
  return units;
}

/** Faz `ancestor` conter só o caminho até `unit`, levando o resto para cópias antes e depois. */
function isolate(unit: Node, ancestor: Element): void {
  const doc = ancestor.ownerDocument;
  const before = doc.createRange();
  before.selectNodeContents(ancestor);
  before.setEndBefore(unit);
  const head = before.extractContents();
  if (head.textContent || head.querySelector('br, img, [contenteditable="false"]')) {
    const clone = ancestor.cloneNode(false);
    clone.appendChild(head);
    ancestor.before(clone);
  }
  const after = doc.createRange();
  after.selectNodeContents(ancestor);
  after.setStartAfter(unit);
  const tail = after.extractContents();
  if (tail.textContent || tail.querySelector('br, img, [contenteditable="false"]')) {
    const clone = ancestor.cloneNode(false);
    clone.appendChild(tail);
    ancestor.after(clone);
  }
}

function liftOut(editor: HTMLElement, unit: Node, selector: string): void {
  for (;;) {
    const parent = unit.parentElement?.closest(selector);
    if (!parent || !editor.contains(parent) || parent === editor) return;
    isolate(unit, parent);
    unwrap(parent);
  }
}

/** Embrulha sequências de irmãos vizinhos num elemento criado por `make`. */
function wrapRuns(units: readonly Unit[], make: () => HTMLElement): void {
  let run: Unit[] = [];
  const flush = (): void => {
    const first = run[0];
    if (first) {
      const wrapper = make();
      first.before(wrapper);
      wrapper.append(...run);
    }
    run = [];
  };
  for (const unit of units) {
    const last = run.at(-1);
    if (last && last.nextSibling !== unit) flush();
    run.push(unit);
  }
  flush();
}

function mergeSiblings(editor: HTMLElement, selector: string, key: (element: Element) => string): void {
  for (const element of [...editor.querySelectorAll(selector)]) {
    const next = element.nextSibling;
    if (next && next.nodeType === 1 && (next as Element).matches(selector) && key(next as Element) === key(element)) {
      (next as Element).prepend(...element.childNodes);
      element.remove();
    }
  }
}

function selectUnits(units: readonly Unit[]): Range | null {
  const first = units[0];
  const last = units.at(-1);
  if (!first || !last) return null;
  const range = first.ownerDocument.createRange();
  if (first.nodeType === 3) range.setStart(first, 0); else range.setStartBefore(first);
  if (last.nodeType === 3) range.setEnd(last, (last as Text).data.length); else range.setEndAfter(last);
  selectRange(range);
  return range;
}

/** Marcador invisível no cursor, já fora dos `span` indicados, para a digitação seguinte. */
function caretMarker(editor: HTMLElement, range: Range, liftSelector: string): Text {
  const marker = editor.ownerDocument.createTextNode(ZW);
  range.insertNode(marker);
  liftOut(editor, marker, liftSelector);
  return marker;
}

function colorSpan(doc: Document, color: string): HTMLElement {
  const span = doc.createElement('span');
  span.setAttribute(EDITOR_ATTRIBUTES.color, color);
  span.style.color = color;
  return span;
}

/** Aplica uma cor (`#rrggbb`) ou, com null, volta à cor padrão removendo o `span`. */
export function applyColor(editor: HTMLElement, range: Range, value: string | null): Range | null {
  const color = value === null ? null : normalizeHexColor(value);
  if (value !== null && !color) return null;
  const selector = `span[${EDITOR_ATTRIBUTES.color}]`;
  const doc = editor.ownerDocument;
  if (range.collapsed) {
    const marker = caretMarker(editor, range, selector);
    if (color) { const span = colorSpan(doc, color); marker.before(span); span.append(marker); }
    return caretAt(marker, 1);
  }
  const units = selectedUnits(editor, range);
  for (const unit of units) liftOut(editor, unit, selector);
  if (color) wrapRuns(units, () => colorSpan(doc, color));
  mergeSiblings(editor, selector, element => element.getAttribute(EDITOR_ATTRIBUTES.color) ?? '');
  return selectUnits(units);
}

function spoilerSpan(doc: Document, type: SpoilerType): HTMLElement {
  const span = doc.createElement('span');
  span.setAttribute(EDITOR_ATTRIBUTES.spoiler, 'true');
  span.setAttribute(EDITOR_ATTRIBUTES.spoilerType, type);
  return span;
}

/** Marca o trecho como texto oculto do tipo indicado, ou tira a marcação (type null). */
export function applySpoiler(editor: HTMLElement, range: Range, type: SpoilerType | null): Range | null {
  const selector = `span[${EDITOR_ATTRIBUTES.spoiler}]`;
  const doc = editor.ownerDocument;
  if (range.collapsed) {
    const marker = caretMarker(editor, range, selector);
    if (type) { const span = spoilerSpan(doc, type); marker.before(span); span.append(marker); }
    return caretAt(marker, 1);
  }
  const units = selectedUnits(editor, range);
  for (const unit of units) liftOut(editor, unit, selector);
  if (type) wrapRuns(units, () => spoilerSpan(doc, type));
  mergeSiblings(editor, selector, element => element.getAttribute(EDITOR_ATTRIBUTES.spoilerType) ?? '');
  return selectUnits(units);
}

/**
 * Item de um tipo de texto oculto, com as regras do editor MorseJs_Forum:
 * - dentro de um trecho oculto do mesmo tipo, desfaz o trecho inteiro;
 * - dentro de um trecho de outro tipo, troca o tipo;
 * - sem seleção, insere o rótulo do tipo já oculto e selecionado;
 * - com seleção, oculta (trechos ocultos de dentro são desfeitos antes).
 */
export function toggleSpoiler(editor: HTMLElement, range: Range, type: SpoilerType, label: string): Range | null {
  const selector = `span[${EDITOR_ATTRIBUTES.spoiler}]`;
  const existing = closestElement(range.commonAncestorContainer)?.closest(selector);
  if (existing && existing !== editor && editor.contains(existing)) {
    const saved = saveTextSelection(editor, range);
    if ((existing.getAttribute(EDITOR_ATTRIBUTES.spoilerType) ?? 'spoiler') === type) unwrap(existing);
    else existing.setAttribute(EDITOR_ATTRIBUTES.spoilerType, type);
    mergeSiblings(editor, selector, element => element.getAttribute(EDITOR_ATTRIBUTES.spoilerType) ?? '');
    return restoreTextSelection(editor, saved);
  }
  if (!range.collapsed) return applySpoiler(editor, range, type);
  const span = spoilerSpan(editor.ownerDocument, type);
  span.textContent = label;
  range.insertNode(span);
  const next = editor.ownerDocument.createRange();
  next.selectNodeContents(span);
  return next;
}

// ---------------------------------------------------------------------------
// Links digitados
// ---------------------------------------------------------------------------

/**
 * Transforma URLs digitadas em `<a href>`. Com `caret`, deixa de fora a URL que ainda
 * está sendo digitada (a que encosta no cursor).
 */
export function linkifyEditor(editor: HTMLElement, caret: Range | null): boolean {
  const doc = editor.ownerDocument;
  const saved = saveTextSelection(editor, liveRange(editor));
  const walker = doc.createTreeWalker(editor, 4);
  const texts: Text[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (!/https?:\/\//i.test(text.data)) continue;
    if (text.parentElement?.closest(`a, code, pre, [contenteditable="false"], [${EDITOR_ATTRIBUTES.ui}]`)) continue;
    texts.push(text);
  }
  let changed = false;
  for (const text of texts) {
    let nodes = linkifyText(doc, text.data);
    if (!nodes.some(node => node.nodeType === 1)) continue;
    if (caret?.collapsed && caret.startContainer === text) {
      // A URL que termina exatamente no cursor ainda está sendo digitada.
      let position = 0;
      nodes = nodes.flatMap(node => {
        const length = node.textContent?.length ?? 0;
        const end = position + length;
        position = end;
        return node.nodeType === 1 && end === caret.startOffset ? [doc.createTextNode(node.textContent ?? '')] : [node];
      });
      if (!nodes.some(node => node.nodeType === 1)) continue;
    }
    text.replaceWith(...nodes);
    changed = true;
  }
  if (changed) {
    editor.normalize();
    const range = restoreTextSelection(editor, saved);
    if (range && saved) selectRange(range);
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Citação: dois Shift+Enter saem da citação; Backspace em linha vazia tira a linha.
// ---------------------------------------------------------------------------

const LINE_BLOCKS = 'p,div,ul,ol,li,pre,h1,h2,h3,h4,h5,h6,blockquote';

function lineHasText(line: Node): boolean {
  return Boolean((line.textContent ?? '').replace(/[\u200b\ufeff]/g, '').trim()) || (line.nodeType === 1 && (line as Element).querySelector('img, [contenteditable="false"]') !== null);
}

export class QuoteKeys {
  private lastBreak: { quote: Element; line: Element } | null = null;

  constructor(private readonly editor: HTMLElement, private readonly onChange: () => void) {}

  reset(): void { this.lastBreak = null; }

  private context(): { range: Range; quote: HTMLElement } | null {
    const range = liveRange(this.editor);
    if (!range) return null;
    const quote = closestElement(range.startContainer)?.closest('blockquote');
    return quote instanceof HTMLElement && this.editor.contains(quote) && quote.contains(range.endContainer) ? { range, quote } : null;
  }

  inQuote(): boolean { return this.context() !== null; }

  /** Organiza a citação em parágrafos e devolve a linha que contém o marcador. */
  private lineOf(quote: HTMLElement, marker: Node): HTMLElement {
    const doc = quote.ownerDocument;
    const fragment = doc.createDocumentFragment();
    let paragraph: HTMLElement | null = null;
    for (const node of [...quote.childNodes]) {
      if (node.nodeType === 1 && (node as Element).matches(LINE_BLOCKS)) {
        paragraph = null;
        fragment.append(node);
      } else {
        if (!paragraph) { paragraph = doc.createElement('p'); fragment.append(paragraph); }
        if (node.nodeName === 'BR') {
          if (!lineHasText(paragraph)) paragraph.append(node);
          paragraph = null;
        } else {
          paragraph.append(node);
        }
      }
    }
    quote.replaceChildren(fragment);
    let line = marker;
    while (line.parentNode && line.parentNode !== quote) line = line.parentNode;
    return line as HTMLElement;
  }

  private unquote(quote: HTMLElement, line: HTMLElement): void {
    const doc = quote.ownerDocument;
    const fragment = doc.createDocumentFragment();
    const before = quote.cloneNode(false) as HTMLElement;
    const after = quote.cloneNode(false) as HTMLElement;
    while (quote.firstChild && quote.firstChild !== line) before.append(quote.firstChild);
    while (line.nextSibling) after.append(line.nextSibling);
    const plain = doc.createElement('p');
    while (line.firstChild) plain.append(line.firstChild);
    if (!lineHasText(plain)) plain.replaceChildren(doc.createElement('br'));
    if (before.hasChildNodes()) fragment.append(before);
    fragment.append(plain);
    if (after.hasChildNodes()) fragment.append(after);
    quote.replaceWith(fragment);
    const outer = plain.parentElement?.closest('blockquote');
    if (outer instanceof HTMLElement && this.editor.contains(outer)) {
      let wrapper: HTMLElement = plain;
      while (wrapper.parentElement && wrapper.parentElement !== outer) wrapper = wrapper.parentElement;
      this.unquote(outer, wrapper);
      return;
    }
    this.lastBreak = null;
    caretAt(plain, 0);
    this.onChange();
  }

  /** Shift+Enter dentro da citação. Devolve true se tratou a tecla. */
  lineBreak(): boolean {
    const context = this.context();
    if (!context) { this.lastBreak = null; return false; }
    const { quote, range } = context;
    const doc = quote.ownerDocument;
    const previous = this.lastBreak;
    range.deleteContents();
    const marker = doc.createElement('span');
    marker.setAttribute(EDITOR_ATTRIBUTES.ui, '');
    range.insertNode(marker);
    const line = this.lineOf(quote, marker);
    if (previous?.quote === quote && previous.line === line) {
      marker.remove();
      this.unquote(quote, line);
      return true;
    }
    const tail = doc.createRange();
    tail.selectNodeContents(line);
    tail.setStartAfter(marker);
    const next = doc.createElement('p');
    next.append(tail.extractContents());
    marker.remove();
    if (!lineHasText(line)) line.replaceChildren(doc.createElement('br'));
    if (!lineHasText(next)) next.replaceChildren(doc.createElement('br'));
    line.after(next);
    caretAt(next, 0);
    this.lastBreak = { quote, line: next };
    this.onChange();
    return true;
  }

  /** Backspace numa linha citada vazia tira só essa linha da citação. */
  backspace(): boolean {
    const context = this.context();
    if (!context?.range.collapsed) return false;
    const { quote, range } = context;
    const doc = quote.ownerDocument;
    const marker = doc.createElement('span');
    marker.setAttribute(EDITOR_ATTRIBUTES.ui, '');
    range.insertNode(marker);
    const line = this.lineOf(quote, marker);
    const empty = !lineHasText(line);
    const caret = doc.createRange();
    caret.setStartBefore(marker);
    caret.collapse(true);
    marker.remove();
    selectRange(caret);
    if (!empty) return false;
    this.unquote(quote, line);
    return true;
  }
}
