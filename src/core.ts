/** Utilitários, tradução, seleção e histórico (desfazer/refazer) do compositor. */

import { createIcon, type IconName } from './icons';
import type { Message } from './messages';
import { SPOILER_REVEALED_CLASS } from './spoilerDust';
import type { Translate } from './types';

export type T = (text: Message, params?: Record<string, string | number>) => string;

/** Troca `{nome}` pelos parâmetros. É o padrão quando o app não manda `translate`. */
export function interpolate(text: string, params?: Record<string, string | number>): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}

export function createTranslator(translate?: Translate): T {
  return (text, params) => translate ? translate(text, params) : interpolate(text, params);
}

/** Tudo o que uma parte do compositor precisa saber da instância. */
export interface Instance {
  doc: Document;
  win: Window;
  root: HTMLElement;
  /** Sinal do AbortController da instância: todo ouvinte e observador usa este sinal. */
  signal: AbortSignal;
  t: T;
  /** Prefixo único da instância, para IDs gerados. */
  prefix: string;
  /** Object URLs criados pelo compositor, revogados em destroy(). */
  objectUrls: Set<string>;
}

export function uniqueId(): string {
  const random = globalThis.crypto.randomUUID();
  return `cc-${random}`;
}

interface ElementProps {
  className?: string;
  text?: string;
  attrs?: Record<string, string>;
}

export function h<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, props: ElementProps = {}, children: (Node | string)[] = []): HTMLElementTagNameMap[K] {
  const element = doc.createElement(tag);
  if (props.className) element.className = props.className;
  if (props.text !== undefined) element.textContent = props.text;
  if (props.attrs) for (const [key, value] of Object.entries(props.attrs)) element.setAttribute(key, value);
  if (children.length) element.append(...children);
  return element;
}

export function button(inst: Instance, options: { label: string; icon?: IconName; className?: string; text?: string; title?: string; pressed?: boolean }): HTMLButtonElement {
  const node = h(inst.doc, 'button', { className: options.className ?? 'chat-composer__icon-button', attrs: { type: 'button', 'aria-label': options.label, title: options.title ?? options.label } });
  if (options.icon) node.append(createIcon(inst.doc, options.icon));
  if (options.text !== undefined) node.append(h(inst.doc, 'span', { text: options.text }));
  if (options.pressed !== undefined) node.setAttribute('aria-pressed', String(options.pressed));
  return node;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function sizeLabel(size: number): string {
  if (size < 1024 * 1024) return `${Math.max(1, Math.ceil(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

export function extensionLabel(name: string): string {
  const parts = name.split('.');
  const last = parts.length > 1 ? parts.at(-1) : undefined;
  return last ? last.slice(0, 4).toUpperCase() : 'ARQ';
}

/** URL de imagem segura: http, https, blob ou data:image. Caminhos relativos do próprio site valem. */
export function safeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, 'https://invalid.local/');
    return ['http:', 'https:', 'blob:', 'data:'].includes(parsed.protocol) && (parsed.protocol !== 'data:' || url.startsWith('data:image/')) ? url : null;
  } catch {
    return null;
  }
}

export function closestElement(node: Node | null): Element | null {
  if (!node) return null;
  return node.nodeType === 1 ? node as Element : node.parentElement;
}

// ---------------------------------------------------------------------------
// Seleção
// ---------------------------------------------------------------------------

export function liveRange(editor: HTMLElement): Range | null {
  const selection = editor.ownerDocument.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  return editor.contains(range.startContainer) && editor.contains(range.endContainer) ? range : null;
}

export function selectRange(range: Range): void {
  const selection = range.startContainer.ownerDocument?.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
}

export function caretAt(node: Node, offset = 0): Range {
  const range = node.ownerDocument?.createRange() ?? document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  selectRange(range);
  return range;
}

/** Guarda a última seleção dentro da caixa, para os botões e painéis a usarem depois. */
export class SelectionKeeper {
  private range: Range | null = null;
  constructor(private readonly editor: HTMLElement) {}

  remember(): void {
    const range = liveRange(this.editor);
    if (range) this.range = range.cloneRange();
  }

  saved(): Range | null {
    const range = this.range;
    if (!range || !this.editor.contains(range.startContainer) || !this.editor.contains(range.endContainer)) return null;
    return range.cloneRange();
  }

  set(range: Range | null): void { this.range = range ? range.cloneRange() : null; }

  /** Foca a caixa e devolve a seleção guardada (ou o fim do texto). */
  restore(): Range {
    // A seleção viva dentro da caixa vale mais que a guardada (ela pode ter mudado sem selectionchange).
    let range = liveRange(this.editor)?.cloneRange() ?? this.saved();
    if (this.editor.ownerDocument.activeElement !== this.editor) this.editor.focus({ preventScroll: true });
    if (!range) {
      range = this.editor.ownerDocument.createRange();
      range.selectNodeContents(this.editor);
      range.collapse(false);
    }
    selectRange(range);
    this.range = range.cloneRange();
    return range;
  }
}

/** Nós que contam como um único caractere (selos, emojis em imagem, quebras). */
function isAtomic(node: Node): boolean {
  if (node.nodeType !== 1) return false;
  const element = node as Element;
  return element.tagName === 'BR' || element.tagName === 'IMG' || element.getAttribute('contenteditable') === 'false' && !element.hasAttribute('data-fold');
}

/** Posição como contagem de caracteres desde o começo do editor. Resiste a nós divididos ou embrulhados. */
export function textOffset(editor: HTMLElement, container: Node, offset: number): number {
  let count = 0;
  let done = false;
  const target = container.nodeType === 3 ? container : container.childNodes[offset] ?? null;
  const visit = (node: Node): void => {
    if (done) return;
    if (node === target) {
      if (node.nodeType === 3) count += offset;
      done = true;
      return;
    }
    if (node.nodeType === 3) { count += (node as Text).data.length; return; }
    if (isAtomic(node)) { count += 1; return; }
    node.childNodes.forEach(visit);
  };
  editor.childNodes.forEach(visit);
  return count;
}

export function positionAt(editor: HTMLElement, wanted: number): { node: Node; offset: number } {
  let remaining = wanted;
  let found: { node: Node; offset: number } | null = null;
  const visit = (node: Node): void => {
    if (found) return;
    if (node.nodeType === 3) {
      const length = (node as Text).data.length;
      if (remaining <= length) { found = { node, offset: remaining }; return; }
      remaining -= length;
      return;
    }
    if (isAtomic(node)) {
      if (remaining === 0) { found = indexIn(node); return; }
      remaining -= 1;
      if (remaining === 0) { const position = indexIn(node); found = { node: position.node, offset: position.offset + 1 }; }
      return;
    }
    node.childNodes.forEach(visit);
  };
  editor.childNodes.forEach(visit);
  const result = found as { node: Node; offset: number } | null;
  return result ?? { node: editor, offset: editor.childNodes.length };
}

function indexIn(node: Node): { node: Node; offset: number } {
  const parent = node.parentNode;
  if (!parent) return { node, offset: 0 };
  return { node: parent, offset: Array.from(parent.childNodes).indexOf(node as ChildNode) };
}

export interface TextSelection { start: number; end: number }

export function saveTextSelection(editor: HTMLElement, range: Range | null): TextSelection | null {
  if (!range) return null;
  return { start: textOffset(editor, range.startContainer, range.startOffset), end: textOffset(editor, range.endContainer, range.endOffset) };
}

export function restoreTextSelection(editor: HTMLElement, saved: TextSelection | null): Range | null {
  if (!saved) return null;
  const range = editor.ownerDocument.createRange();
  const start = positionAt(editor, saved.start);
  const end = positionAt(editor, saved.end);
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return range;
}

// ---------------------------------------------------------------------------
// Histórico
// ---------------------------------------------------------------------------

interface Snapshot { nodes: Node[]; html: string; selection: TextSelection | null }

/**
 * Desfazer/refazer próprio: as operações feitas à mão (citação, menções, colar, cor)
 * não entram na pilha nativa do navegador.
 */
export class EditorHistory {
  private stack: Snapshot[] = [];
  private index = -1;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly editor: HTMLElement, private readonly limit = 100) {}

  private snapshot(): Snapshot {
    // O retrato não leva o que é só da tela (o trecho oculto revelado pelo cursor).
    const holder = this.editor.ownerDocument.createElement('div');
    holder.append(...[...this.editor.childNodes].map(node => node.cloneNode(true)));
    holder.querySelectorAll(`.${SPOILER_REVEALED_CLASS}`).forEach(element => {
      element.classList.remove(SPOILER_REVEALED_CLASS);
      if (!element.classList.length) element.removeAttribute('class');
    });
    return {
      nodes: [...holder.childNodes],
      html: holder.innerHTML,
      selection: saveTextSelection(this.editor, liveRange(this.editor)),
    };
  }

  /** Grava o estado atual, se mudou. */
  record(): void {
    this.cancel();
    const current = this.stack[this.index];
    const next = this.snapshot();
    if (current?.html === next.html) { current.selection = next.selection; return; }
    this.stack.splice(this.index + 1);
    this.stack.push(next);
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
  }

  /** Agrupa a digitação: grava depois de uma pausa. */
  schedule(delay = 600): void {
    this.cancel();
    this.timer = setTimeout(() => { this.record(); }, delay);
  }

  cancel(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  reset(): void {
    this.cancel();
    this.stack = [];
    this.index = -1;
    this.record();
  }

  private apply(snapshot: Snapshot): void {
    this.editor.replaceChildren(...snapshot.nodes.map(node => node.cloneNode(true)));
    const range = restoreTextSelection(this.editor, snapshot.selection);
    if (range) selectRange(range);
  }

  undo(): boolean {
    if (this.timer !== undefined) this.record();
    if (this.index <= 0) return false;
    this.index -= 1;
    const snapshot = this.stack[this.index];
    if (snapshot) this.apply(snapshot);
    return true;
  }

  redo(): boolean {
    this.cancel();
    if (this.index >= this.stack.length - 1) return false;
    this.index += 1;
    const snapshot = this.stack[this.index];
    if (snapshot) this.apply(snapshot);
    return true;
  }
}
