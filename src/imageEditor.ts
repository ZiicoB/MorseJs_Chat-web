/**
 * Editor de imagens com marcações: zoom, deslocamento, desenho livre, texto, formas,
 * cores, tamanho, borracha, seleção, desfazer e refazer. Ao salvar, gera um PNG com as
 * marcações e entrega ao app, que troca o arquivo e analisa de novo.
 */

import type { ColorPicker } from './colorPicker';
import { button, clamp, h, type Instance } from './core';
import type { Message } from './messages';
import { createIcon, setIcon, type IconName } from './icons';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Cores das marcações e da seleção: dados desenhados na imagem, não tema. */
const DEFAULT_MARK_COLOR = '#ef4444';
const SELECTION_COLOR = '#a78bfa';
const HANDLE_COLOR = '#7a52ff';

interface Point { x: number; y: number }
type ShapeType = 'rect' | 'ellipse' | 'line' | 'arrow';
type MarkType = 'pen' | 'text' | ShapeType;
type Tool = 'select' | 'pen' | 'text' | 'shapes' | 'erase';

interface Mark {
  id: string;
  type: MarkType;
  color: string;
  strokeSize: number;
  fontSize: number;
  a: Point;
  b: Point;
  points: Point[];
  text: string;
}

type Gesture =
  | { kind: 'pan'; x: number; y: number; pan: Point }
  | { kind: 'erase' }
  | { kind: 'draw'; id: string }
  | { kind: 'move'; item: Mark; start: Point }
  | { kind: 'resize'; item: Mark; start: Point };

export interface ImageEditorRequest {
  /** Endereço que pode ser desenhado e salvo (veja `editableImage`). */
  src: string;
  name: string;
  onSave(image: Blob): void | Promise<void>;
  /** Chamado ao fechar, salvando ou não. */
  onClose?: (() => void) | undefined;
}

const copyMark = (mark: Mark): Mark => ({ ...mark, a: { ...mark.a }, b: { ...mark.b }, points: mark.points.map(point => ({ ...point })) });

function svg<K extends keyof SVGElementTagNameMap>(doc: Document, name: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = doc.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

export class ImageEditor {
  private dialog: HTMLDialogElement | null = null;
  private parts: {
    viewport: HTMLDivElement; stage: HTMLDivElement; photo: HTMLImageElement; overlay: SVGSVGElement; tools: HTMLDivElement;
    zoomValue: HTMLOutputElement; zoomIn: HTMLButtonElement; zoomOut: HTMLButtonElement; markToggle: HTMLButtonElement;
    size: HTMLInputElement; sizeValue: HTMLOutputElement; color: HTMLButtonElement; undo: HTMLButtonElement; redo: HTMLButtonElement;
    textPanel: HTMLDivElement; textInput: HTMLInputElement; pending: HTMLDivElement; status: HTMLParagraphElement;
    shapeTrigger: HTMLButtonElement; shapeMenu: HTMLDivElement; save: HTMLButtonElement; close: HTMLButtonElement; title: HTMLElement;
  } | null = null;
  private request: ImageEditorRequest | null = null;
  private source: HTMLImageElement | null = null;
  private origin: Element | null = null;
  private items: Mark[] = [];
  private original = '[]';
  private history: string[] = [];
  private index = 0;
  private selected: string | null = null;
  private tool: Tool = 'select';
  private shapeType: ShapeType = 'rect';
  private marking = false;
  private color = DEFAULT_MARK_COLOR;
  private size = 4;
  private width = 1000;
  private height = 1000;
  private base = 1;
  private zoom = 1;
  private pan: Point = { x: 0, y: 0 };
  private gesture: Gesture | null = null;
  private sequence = 0;
  private saving = false;
  private opening = false;

  constructor(private readonly inst: Instance, private readonly picker: ColorPicker) {}

  get isOpen(): boolean { return this.dialog?.open === true; }

  private t(text: Message, params?: Record<string, string | number>): string { return this.inst.t(text, params); }

  private build(): NonNullable<ImageEditor['parts']> {
    if (this.parts && this.dialog) return this.parts;
    const { doc, signal } = this.inst;
    const t = this.t.bind(this);
    const iconButton = (label: Message, icon: IconName, className = 'chat-composer__viewer-button'): HTMLButtonElement => button(this.inst, { label: t(label), icon, className });

    const dialog = h(doc, 'dialog', { className: 'chat-composer__viewer', attrs: { 'aria-labelledby': `${this.inst.prefix}-viewer-title` } });
    const title = h(doc, 'strong', { className: 'chat-composer__visually-hidden', attrs: { id: `${this.inst.prefix}-viewer-title` }, text: t('Marcar imagem') });
    const zoomOut = iconButton('Diminuir zoom', 'minus');
    const zoomValue = h(doc, 'output', { className: 'chat-composer__viewer-zoom', text: '100%' });
    const zoomIn = iconButton('Aumentar zoom', 'plus');
    const zoomFit = iconButton('Ajustar à janela', 'fit');
    const markToggle = button(this.inst, { label: t('Marcação'), icon: 'pen', text: t('Marcação'), className: 'chat-composer__viewer-button chat-composer__viewer-toggle', pressed: false });
    const close = iconButton('Fechar imagem', 'close');
    const header = h(doc, 'div', { className: 'chat-composer__viewer-header' }, [
      title,
      h(doc, 'div', { className: 'chat-composer__viewer-controls' }, [zoomOut, zoomValue, zoomIn, zoomFit, markToggle]),
      h(doc, 'div', { className: 'chat-composer__viewer-actions' }, [close]),
    ]);
    const photo = h(doc, 'img', { attrs: { alt: '', draggable: 'false' } });
    const overlay = svg(doc, 'svg', { class: 'chat-composer__viewer-overlay' });
    const stage = h(doc, 'div', { className: 'chat-composer__viewer-stage' }, [photo, overlay]);
    const viewport = h(doc, 'div', { className: 'chat-composer__viewer-viewport', attrs: { tabindex: '0', 'aria-label': t('Imagem ampliada. Use os botões para zoom e arraste para deslocar.') } }, [stage]);

    const save = h(doc, 'button', { className: 'chat-composer__button chat-composer__button--primary', text: t('Salvar'), attrs: { type: 'button' } });
    const cancel = h(doc, 'button', { className: 'chat-composer__button', text: t('Cancelar'), attrs: { type: 'button' } });
    const footer = h(doc, 'div', { className: 'chat-composer__viewer-footer' }, [save, cancel]);

    const toolButton = (tool: Tool, label: Message, icon: IconName): HTMLButtonElement => {
      const node = button(this.inst, { label: t(label), icon, className: 'chat-composer__viewer-button', pressed: false });
      node.dataset.tool = tool;
      return node;
    };
    const grip = h(doc, 'span', { className: 'chat-composer__viewer-grip', text: '⠿', attrs: { role: 'button', tabindex: '0', 'aria-label': t('Mover barra de marcação') } });
    const shapeTrigger = toolButton('shapes', 'Formas', 'rect');
    shapeTrigger.setAttribute('aria-haspopup', 'menu');
    shapeTrigger.setAttribute('aria-expanded', 'false');
    const size = h(doc, 'input', { attrs: { type: 'range', min: '2', max: '20', step: '1', value: '4', 'aria-label': t('Tamanho da marcação') } });
    const sizeValue = h(doc, 'output', { text: t('{size} px', { size: 4 }) });
    const color = button(this.inst, { label: t('Cor da marcação'), className: 'chat-composer__viewer-button chat-composer__viewer-color' });
    color.append(h(doc, 'span'));
    color.style.setProperty('--chat-composer-mark-color', DEFAULT_MARK_COLOR);
    const undo = iconButton('Desfazer marcação', 'undo');
    const redo = iconButton('Refazer marcação', 'redo');
    const done = iconButton('Fechar marcação', 'close');
    const divider = (): HTMLElement => h(doc, 'span', { className: 'chat-composer__viewer-divider', attrs: { 'aria-hidden': 'true' } });
    const tools = h(doc, 'div', { className: 'chat-composer__viewer-tools', attrs: { role: 'toolbar', 'aria-label': t('Ferramentas de marcação') } }, [
      grip,
      toolButton('select', 'Selecionar marcação', 'select'),
      toolButton('pen', 'Desenho livre', 'pen'),
      toolButton('text', 'Inserir texto', 'text'),
      shapeTrigger,
      h(doc, 'label', { className: 'chat-composer__viewer-size' }, [size, sizeValue]),
      color,
      toolButton('erase', 'Apagar marcação', 'erase'),
      divider(), undo, redo, divider(), done,
    ]);
    tools.hidden = true;

    const shapeLabels: Record<ShapeType, Message> = { rect: 'Retângulo', ellipse: 'Elipse', line: 'Linha', arrow: 'Seta' };
    const shapeMenu = h(doc, 'div', { className: 'chat-composer__viewer-shapes', attrs: { role: 'menu', 'aria-label': t('Formas') } });
    shapeMenu.hidden = true;
    for (const type of Object.keys(shapeLabels) as ShapeType[]) {
      const item = h(doc, 'button', { attrs: { type: 'button', role: 'menuitemradio', 'aria-checked': String(type === this.shapeType) } });
      item.dataset.shape = type;
      item.append(createIcon(doc, type), h(doc, 'span', { text: t(shapeLabels[type]) }));
      shapeMenu.append(item);
    }

    const textInput = h(doc, 'input', { attrs: { placeholder: t('Digite o texto'), id: `${this.inst.prefix}-mark-text` } });
    const textDone = h(doc, 'button', { className: 'chat-composer__button chat-composer__button--primary', text: t('Concluir texto'), attrs: { type: 'button' } });
    const textPanel = h(doc, 'div', { className: 'chat-composer__viewer-text' }, [h(doc, 'label', { text: t('Texto da marcação'), attrs: { for: textInput.id } }), textInput, textDone]);
    textPanel.hidden = true;

    const pendingSave = h(doc, 'button', { className: 'chat-composer__button chat-composer__button--primary', text: t('Salvar e fechar'), attrs: { type: 'button' } });
    const pendingDiscard = h(doc, 'button', { className: 'chat-composer__button', text: t('Descartar alterações'), attrs: { type: 'button' } });
    const pendingBack = h(doc, 'button', { className: 'chat-composer__button', text: t('Continuar editando'), attrs: { type: 'button' } });
    const pending = h(doc, 'div', { className: 'chat-composer__viewer-pending', attrs: { role: 'alertdialog', 'aria-label': t('Alterações não salvas') } }, [
      h(doc, 'p', { text: t('Salvar as marcações antes de fechar?') }), pendingSave, pendingDiscard, pendingBack,
    ]);
    pending.hidden = true;
    const status = h(doc, 'p', { className: 'chat-composer__viewer-status', attrs: { role: 'status' } });

    dialog.append(header, viewport, footer, tools, shapeMenu, textPanel, pending, status);
    this.inst.root.append(dialog);
    this.dialog = dialog;
    this.parts = { viewport, stage, photo, overlay, tools, zoomValue, zoomIn, zoomOut, markToggle, size, sizeValue, color, undo, redo, textPanel, textInput, pending, status, shapeTrigger, shapeMenu, save, close, title };

    // Ligações ------------------------------------------------------------
    zoomIn.addEventListener('click', () => { this.changeZoom(1.25); }, { signal });
    zoomOut.addEventListener('click', () => { this.changeZoom(1 / 1.25); }, { signal });
    zoomFit.addEventListener('click', () => { this.fit(true); }, { signal });
    markToggle.addEventListener('click', () => { this.setMarking(!this.marking); }, { signal });
    done.addEventListener('click', () => { this.setMarking(false); }, { signal });
    undo.addEventListener('click', () => { this.travel(-1); }, { signal });
    redo.addEventListener('click', () => { this.travel(1); }, { signal });
    tools.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(node => {
      node.addEventListener('click', () => {
        const tool = node.dataset.tool as Tool;
        if (tool === 'shapes') this.toggleShapes(); else this.setTool(tool);
      }, { signal });
    });
    shapeMenu.querySelectorAll<HTMLButtonElement>('[data-shape]').forEach(node => {
      node.addEventListener('click', () => {
        this.shapeType = node.dataset.shape as ShapeType;
        shapeMenu.querySelectorAll('[data-shape]').forEach(other => { other.setAttribute('aria-checked', String(other === node)); });
        setIcon(shapeTrigger, this.shapeType);
        this.setTool('shapes');
        this.closeShapes(true);
      }, { signal });
    });
    shapeMenu.addEventListener('keydown', event => {
      const buttons = [...shapeMenu.querySelectorAll('button')];
      const current = buttons.indexOf(doc.activeElement as HTMLButtonElement);
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeShapes(true);
      }
    }, { signal });
    size.addEventListener('input', () => {
      this.showSize(Number(size.value));
      const item = this.selectedItem();
      if (item) { if (item.type === 'text') item.fontSize = this.size; else item.strokeSize = this.size; this.render(); }
    }, { signal });
    size.addEventListener('change', () => { this.record(); }, { signal });
    color.addEventListener('click', () => {
      this.flushText();
      this.picker.open(color, this.color, value => {
        this.color = value;
        color.style.setProperty('--chat-composer-mark-color', value);
        const item = this.selectedItem();
        if (item) { item.color = value; this.record(); }
      });
    }, { signal });
    textInput.addEventListener('input', () => { const item = this.selectedItem(); if (item) { item.text = textInput.value; this.render(); } }, { signal });
    textInput.addEventListener('change', () => { this.flushText(); }, { signal });
    textDone.addEventListener('click', () => { this.flushText(); textPanel.hidden = true; viewport.focus(); }, { signal });
    save.addEventListener('click', () => { void this.apply(); }, { signal });
    cancel.addEventListener('click', () => { this.requestClose(); }, { signal });
    close.addEventListener('click', () => { this.requestClose(); }, { signal });
    pendingSave.addEventListener('click', () => { void this.apply(); }, { signal });
    pendingDiscard.addEventListener('click', () => { this.close(); }, { signal });
    pendingBack.addEventListener('click', () => { pending.hidden = true; close.focus(); }, { signal });
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!pending.hidden) { pending.hidden = true; return; }
      if (!shapeMenu.hidden) { this.closeShapes(true); return; }
      this.requestClose();
    }, { signal });
    dialog.addEventListener('click', event => { if (event.target === dialog) this.requestClose(); }, { signal });
    dialog.addEventListener('keydown', event => {
      if ((event.target as Element | null)?.matches('input, textarea, select')) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) { event.preventDefault(); this.travel(key === 'y' || event.shiftKey ? 1 : -1); }
      if ((event.key === 'Delete' || event.key === 'Backspace') && this.selected) { event.preventDefault(); this.erase(this.selected); this.record(); }
    }, { signal });
    doc.addEventListener('pointerdown', event => {
      const target = event.target as Node | null;
      if (target && !shapeMenu.hidden && !shapeMenu.contains(target) && !shapeTrigger.contains(target)) this.closeShapes(false);
    }, { capture: true, signal });

    viewport.addEventListener('pointerdown', event => { this.pointerDown(event); }, { signal });
    viewport.addEventListener('pointermove', event => { this.pointerMove(event); }, { signal });
    viewport.addEventListener('pointerup', () => { this.finishGesture(); }, { signal });
    viewport.addEventListener('pointercancel', () => { this.finishGesture(); }, { signal });
    viewport.addEventListener('wheel', event => { event.preventDefault(); this.changeZoom(event.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false, signal });

    let gripStart: { x: number; y: number; left: number; top: number } | null = null;
    const moveTools = (left: number, top: number): void => {
      tools.style.transform = 'none';
      tools.style.left = `${clamp(left, 0, Math.max(0, dialog.clientWidth - tools.offsetWidth))}px`;
      tools.style.top = `${clamp(top, 60, Math.max(60, dialog.clientHeight - tools.offsetHeight))}px`;
      tools.style.bottom = 'auto';
    };
    grip.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (typeof grip.setPointerCapture === 'function') grip.setPointerCapture(event.pointerId);
      const box = tools.getBoundingClientRect();
      const parent = dialog.getBoundingClientRect();
      gripStart = { x: event.clientX, y: event.clientY, left: box.left - parent.left, top: box.top - parent.top };
    }, { signal });
    grip.addEventListener('pointermove', event => { if (gripStart) moveTools(gripStart.left + event.clientX - gripStart.x, gripStart.top + event.clientY - gripStart.y); }, { signal });
    grip.addEventListener('pointerup', () => { gripStart = null; }, { signal });
    grip.addEventListener('pointercancel', () => { gripStart = null; }, { signal });
    grip.addEventListener('keydown', event => {
      if (!event.key.startsWith('Arrow')) return;
      event.preventDefault();
      const box = tools.getBoundingClientRect();
      const parent = dialog.getBoundingClientRect();
      moveTools(box.left - parent.left + (event.key === 'ArrowRight' ? 10 : event.key === 'ArrowLeft' ? -10 : 0), box.top - parent.top + (event.key === 'ArrowDown' ? 10 : event.key === 'ArrowUp' ? -10 : 0));
    }, { signal });

    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => { this.fit(); });
      observer.observe(viewport);
      signal.addEventListener('abort', () => { observer.disconnect(); }, { once: true });
    }
    this.inst.win.addEventListener('resize', () => { this.closeShapes(false); tools.removeAttribute('style'); this.fit(); }, { signal });
    return this.parts;
  }

  // Ferramentas ------------------------------------------------------------

  private uid(): string { this.sequence += 1; return `mark-${Date.now().toString(36)}-${this.sequence}`; }

  private showSize(value: number): void {
    const parts = this.parts;
    if (!parts) return;
    this.size = clamp(Math.round(value), 2, 20);
    parts.size.value = String(this.size);
    parts.sizeValue.value = this.t('{size} px', { size: this.size });
    parts.size.setAttribute('aria-valuetext', this.t('{size} pixels', { size: this.size }));
  }

  private toggleShapes(): void {
    const parts = this.parts;
    const dialog = this.dialog;
    if (!parts || !dialog) return;
    if (!parts.shapeMenu.hidden) { this.closeShapes(true); return; }
    this.picker.close(false);
    parts.shapeMenu.hidden = false;
    parts.shapeTrigger.setAttribute('aria-expanded', 'true');
    const anchor = parts.shapeTrigger.getBoundingClientRect();
    const box = parts.shapeMenu.getBoundingClientRect();
    const frame = dialog.getBoundingClientRect();
    parts.shapeMenu.style.left = `${clamp(anchor.left - frame.left, 8, frame.width - box.width - 8)}px`;
    parts.shapeMenu.style.top = `${Math.max(8, anchor.top - frame.top - box.height - 7)}px`;
    parts.shapeMenu.querySelector<HTMLButtonElement>(`[data-shape="${this.shapeType}"]`)?.focus();
  }

  private closeShapes(focus: boolean): void {
    const parts = this.parts;
    if (!parts || parts.shapeMenu.hidden) return;
    parts.shapeMenu.hidden = true;
    parts.shapeTrigger.setAttribute('aria-expanded', 'false');
    if (focus) parts.shapeTrigger.focus();
  }

  private setTool(tool: Tool): void {
    const parts = this.parts;
    if (!parts) return;
    this.closeShapes(false);
    this.flushText();
    this.tool = tool;
    this.selected = null;
    parts.textPanel.hidden = true;
    parts.tools.querySelectorAll('[data-tool]').forEach(node => { node.setAttribute('aria-pressed', String((node as HTMLElement).dataset.tool === tool)); });
    parts.viewport.dataset.tool = tool;
    this.render();
  }

  private setMarking(value: boolean): void {
    const parts = this.parts;
    if (!parts) return;
    this.flushText();
    this.marking = value;
    parts.tools.hidden = !value;
    parts.markToggle.setAttribute('aria-pressed', String(value));
    if (!value) { this.selected = null; parts.textPanel.hidden = true; }
    parts.viewport.classList.toggle('chat-composer__viewer-viewport--marking', value);
    this.setTool('select');
  }

  private selectedItem(): Mark | undefined { return this.items.find(item => item.id === this.selected); }

  private select(id: string | null): void {
    const parts = this.parts;
    if (!parts) return;
    this.flushText();
    this.selected = id;
    const item = this.selectedItem();
    parts.textPanel.hidden = item?.type !== 'text';
    if (item) {
      this.showSize(item.type === 'text' ? item.fontSize : item.strokeSize);
      this.color = item.color;
      parts.color.style.setProperty('--chat-composer-mark-color', item.color);
      if (item.type === 'text') parts.textInput.value = item.text;
    }
    this.render();
  }

  private flushText(): void {
    const parts = this.parts;
    const item = this.selectedItem();
    if (parts && item?.type === 'text' && !parts.textPanel.hidden) {
      item.text = parts.textInput.value || this.t('Texto');
      this.record();
    }
  }

  private record(): void {
    const value = JSON.stringify(this.items);
    if (this.history[this.index] !== value) {
      this.history.splice(this.index + 1);
      this.history.push(value);
      this.index = this.history.length - 1;
    }
    this.render();
  }

  private travel(delta: number): void {
    this.flushText();
    const next = this.index + delta;
    const snapshot = this.history[next];
    if (snapshot === undefined) return;
    this.index = next;
    this.items = JSON.parse(snapshot) as Mark[];
    this.selected = null;
    if (this.parts) this.parts.textPanel.hidden = true;
    this.render();
  }

  private erase(id: string | null): void {
    if (!id) return;
    this.items = this.items.filter(item => item.id !== id);
    this.selected = null;
    this.render();
  }

  // Desenho ---------------------------------------------------------------

  private point(p: Point): [number, number] { return [p.x * this.width, p.y * this.height]; }

  private bounds(item: Mark): { x: number; y: number; right: number; bottom: number } {
    const points = item.type === 'pen' ? item.points : [item.a, item.b];
    const xs = points.map(p => p.x);
    const ys = points.map(p => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  }

  private renderItems(target: SVGSVGElement, marks: readonly Mark[], interactive: boolean): void {
    const doc = this.inst.doc;
    target.replaceChildren();
    target.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);
    for (const item of marks) {
      // Tamanhos em unidades de tela, escalados para a resolução da imagem.
      const unit = Math.max(1, Math.max(this.width, this.height) / 800);
      const size = item.type === 'text' ? item.fontSize * unit * 4 : item.strokeSize * unit;
      const group = svg(doc, 'g', { 'data-mark-id': item.id, stroke: item.color, fill: 'none', 'stroke-width': size, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      const a = this.point(item.a);
      const b = this.point(item.type === 'pen' ? item.points.at(-1) ?? item.b : item.b);
      let shape: SVGElement;
      if (item.type === 'pen') {
        shape = svg(doc, 'path', { d: item.points.map((p, i) => `${i ? 'L' : 'M'}${this.point(p).join(' ')}`).join(' ') });
      } else if (item.type === 'text') {
        const text = svg(doc, 'text', { x: a[0], y: a[1], 'font-size': size, 'font-family': 'Arial, sans-serif', fill: item.color, stroke: 'none' });
        item.text.split('\n').forEach((line, i) => {
          const span = svg(doc, 'tspan', { x: a[0], dy: i ? size * 1.2 : 0 });
          span.textContent = line || ' ';
          text.append(span);
        });
        shape = text;
      } else if (item.type === 'rect') {
        shape = svg(doc, 'rect', { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(b[0] - a[0]), height: Math.abs(b[1] - a[1]) });
      } else if (item.type === 'ellipse') {
        shape = svg(doc, 'ellipse', { cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, rx: Math.abs(b[0] - a[0]) / 2, ry: Math.abs(b[1] - a[1]) / 2 });
      } else {
        let d = `M${a.join(' ')} L${b.join(' ')}`;
        if (item.type === 'arrow') {
          const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
          const length = this.width * 0.018;
          d += ` M${b[0] - length * Math.cos(angle - 0.5)} ${b[1] - length * Math.sin(angle - 0.5)} L${b.join(' ')} L${b[0] - length * Math.cos(angle + 0.5)} ${b[1] - length * Math.sin(angle + 0.5)}`;
        }
        shape = svg(doc, 'path', { d });
      }
      if (interactive) {
        const hit = shape.cloneNode(true) as SVGElement;
        hit.setAttribute('stroke', 'transparent');
        hit.setAttribute('stroke-width', String(this.width * 0.02));
        hit.setAttribute('pointer-events', 'all');
        if (item.type === 'text') hit.setAttribute('fill', 'transparent');
        group.append(hit);
        shape.setAttribute('pointer-events', 'none');
      }
      group.append(shape);
      target.append(group);
      if (interactive && item.id === this.selected && this.tool === 'select') {
        const box = this.bounds(item);
        const scale = this.base * this.zoom || 1;
        target.append(svg(doc, 'rect', { x: box.x * this.width - 4, y: box.y * this.height - 4, width: (box.right - box.x) * this.width + 8, height: (box.bottom - box.y) * this.height + 8, stroke: SELECTION_COLOR, fill: 'none', 'stroke-width': 2 / scale, 'pointer-events': 'none' }));
        target.append(svg(doc, 'circle', { cx: box.right * this.width, cy: box.bottom * this.height, r: 6 / scale, fill: HANDLE_COLOR, stroke: 'white', 'stroke-width': 1 / scale, 'data-resize': item.id }));
      }
    }
  }

  private render(): void {
    const parts = this.parts;
    if (!parts) return;
    this.renderItems(parts.overlay, this.items, true);
    parts.undo.disabled = this.index <= 0;
    parts.redo.disabled = this.index >= this.history.length - 1;
  }

  private fit(reset = false): void {
    const parts = this.parts;
    if (!parts || !this.dialog?.open) return;
    this.base = Math.max(0.01, Math.min((parts.viewport.clientWidth - 40) / this.width, (parts.viewport.clientHeight - 40) / this.height));
    if (reset) { this.zoom = 1; this.pan = { x: 0, y: 0 }; }
    this.updateTransform();
  }

  private updateTransform(): void {
    const parts = this.parts;
    if (!parts) return;
    const w = this.width * this.base * this.zoom;
    const hgt = this.height * this.base * this.zoom;
    const limitX = Math.max(w / 2, parts.viewport.clientWidth / 2);
    const limitY = Math.max(hgt / 2, parts.viewport.clientHeight / 2);
    this.pan = { x: clamp(this.pan.x, -limitX, limitX), y: clamp(this.pan.y, -limitY, limitY) };
    parts.stage.style.width = `${this.width}px`;
    parts.stage.style.height = `${this.height}px`;
    parts.stage.style.transform = `translate(-50%, -50%) translate(${this.pan.x}px, ${this.pan.y}px) scale(${this.base * this.zoom})`;
    parts.zoomValue.value = `${Math.round(this.zoom * 100)}%`;
    parts.zoomOut.disabled = this.zoom <= 0.25;
    parts.zoomIn.disabled = this.zoom >= 8;
    this.render();
  }

  private changeZoom(factor: number): void { this.zoom = clamp(this.zoom * factor, 0.25, 8); this.updateTransform(); }

  private position(event: PointerEvent): Point {
    const rect = this.parts?.overlay.getBoundingClientRect();
    if (!rect?.width || !rect.height) return { x: 0, y: 0 };
    return { x: clamp((event.clientX - rect.left) / rect.width, 0, 1), y: clamp((event.clientY - rect.top) / rect.height, 0, 1) };
  }

  private hitMark(event: PointerEvent): string | null {
    const target = event.target as Element | null;
    return target?.closest('[data-mark-id]')?.getAttribute('data-mark-id') ?? null;
  }

  private pointerDown(event: PointerEvent): void {
    const parts = this.parts;
    if (!parts || !this.request || this.saving || (event.button !== 0 && event.button !== 1)) return;
    event.preventDefault();
    this.flushText();
    parts.viewport.focus();
    if (typeof parts.viewport.setPointerCapture === 'function') parts.viewport.setPointerCapture(event.pointerId);
    const p = this.position(event);
    const id = this.hitMark(event);
    const resize = (event.target as Element | null)?.closest('[data-resize]')?.getAttribute('data-resize') ?? null;
    if (!this.marking || event.button === 1 || event.altKey) { this.gesture = { kind: 'pan', x: event.clientX, y: event.clientY, pan: { ...this.pan } }; return; }
    if (this.tool === 'erase') { this.erase(id); this.gesture = { kind: 'erase' }; return; }
    if (this.tool === 'select') {
      const current = this.selectedItem();
      if (resize && current) { this.gesture = { kind: 'resize', item: copyMark(current), start: p }; return; }
      this.select(id);
      const chosen = this.selectedItem();
      this.gesture = chosen ? { kind: 'move', item: copyMark(chosen), start: p } : { kind: 'pan', x: event.clientX, y: event.clientY, pan: { ...this.pan } };
      return;
    }
    const rect = parts.overlay.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
    const type: MarkType = this.tool === 'shapes' ? this.shapeType : this.tool;
    const item: Mark = { id: this.uid(), type, color: this.color, strokeSize: this.size, fontSize: this.size, a: p, b: { ...p }, points: [], text: '' };
    if (type === 'pen') item.points = [p, { x: p.x + 0.0001, y: p.y + 0.0001 }];
    if (type === 'text') {
      item.text = this.t('Texto');
      item.b = { x: clamp(p.x + 0.12, 0, 1), y: clamp(p.y + 0.04, 0, 1) };
      this.items.push(item);
      this.selected = item.id;
      this.record();
      this.setTool('select');
      this.select(item.id);
      parts.textInput.focus();
      parts.textInput.select();
      return;
    }
    this.items.push(item);
    this.selected = item.id;
    this.gesture = { kind: 'draw', id: item.id };
    this.render();
  }

  private pointerMove(event: PointerEvent): void {
    const parts = this.parts;
    if (!parts) return;
    if (this.marking && this.tool === 'erase') {
      const hovered = this.hitMark(event);
      parts.overlay.querySelectorAll('[data-mark-id]').forEach(group => { group.classList.toggle('chat-composer__mark--hover', group.getAttribute('data-mark-id') === hovered); });
    }
    const gesture = this.gesture;
    if (!gesture) return;
    const p = this.position(event);
    if (gesture.kind === 'pan') { this.pan = { x: gesture.pan.x + event.clientX - gesture.x, y: gesture.pan.y + event.clientY - gesture.y }; this.updateTransform(); return; }
    if (gesture.kind === 'erase') { this.erase(this.hitMark(event)); return; }
    const item = this.selectedItem();
    if (!item) return;
    if (gesture.kind === 'draw') { if (item.type === 'pen') item.points.push(p); else item.b = p; }
    if (gesture.kind === 'move') {
      const original = gesture.item;
      const box = this.bounds(original);
      const dx = clamp(p.x - gesture.start.x, -box.x, 1 - box.right);
      const dy = clamp(p.y - gesture.start.y, -box.y, 1 - box.bottom);
      item.points = original.points.map(point => ({ x: point.x + dx, y: point.y + dy }));
      item.a = { x: original.a.x + dx, y: original.a.y + dy };
      item.b = { x: original.b.x + dx, y: original.b.y + dy };
    }
    if (gesture.kind === 'resize') {
      const original = gesture.item;
      const box = this.bounds(original);
      const sx = Math.max(0.05, (p.x - box.x) / Math.max(0.001, box.right - box.x));
      const sy = Math.max(0.05, (p.y - box.y) / Math.max(0.001, box.bottom - box.y));
      const scale = (point: Point): Point => ({ x: clamp(box.x + (point.x - box.x) * sx, 0, 1), y: clamp(box.y + (point.y - box.y) * sy, 0, 1) });
      item.points = original.points.map(scale);
      item.a = scale(original.a);
      item.b = scale(original.b);
      if (item.type === 'text') { item.fontSize = clamp(Math.round(original.fontSize * Math.max(sx, sy)), 2, 20); this.showSize(item.fontSize); }
    }
    this.render();
  }

  private finishGesture(): void {
    if (!this.gesture) return;
    const changed = this.gesture.kind !== 'pan';
    this.gesture = null;
    if (changed) this.record();
  }

  // Abrir, salvar e fechar --------------------------------------------------

  private requestClose(): void {
    if (this.saving) return;
    this.finishGesture();
    this.flushText();
    const parts = this.parts;
    if (parts && JSON.stringify(this.items) !== this.original) {
      parts.pending.hidden = false;
      parts.pending.querySelector<HTMLButtonElement>('button')?.focus();
    } else {
      this.close();
    }
  }

  close(): void {
    const dialog = this.dialog;
    if (!dialog) return;
    this.closeShapes(false);
    this.picker.close(false);
    this.gesture = null;
    if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
    }
    const origin = this.origin;
    const request = this.request;
    this.request = null;
    this.source = null;
    this.origin = null;
    if (origin instanceof HTMLElement && origin.isConnected) origin.focus();
    request?.onClose?.();
  }

  private async apply(): Promise<void> {
    const parts = this.parts;
    const request = this.request;
    const source = this.source;
    if (this.saving || !parts || !request || !source || !this.dialog) return;
    this.finishGesture();
    this.flushText();
    const buttons = [...this.dialog.querySelectorAll('button')].map(node => [node, node.disabled] as const);
    this.saving = true;
    buttons.forEach(([node]) => { node.disabled = true; });
    parts.viewport.style.pointerEvents = 'none';
    parts.status.textContent = this.t('Salvando imagem…');
    try {
      const canvas = this.inst.doc.createElement('canvas');
      canvas.width = this.width;
      canvas.height = this.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error(this.t('Não foi possível preparar a imagem.'));
      context.drawImage(source, 0, 0, this.width, this.height);
      if (this.items.length) {
        const layer = svg(this.inst.doc, 'svg', { xmlns: SVG_NS, width: this.width, height: this.height });
        this.renderItems(layer, this.items, false);
        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(layer)], { type: 'image/svg+xml' }));
        this.inst.objectUrls.add(url);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          context.drawImage(image, 0, 0, this.width, this.height);
        } finally {
          URL.revokeObjectURL(url);
          this.inst.objectUrls.delete(url);
        }
      }
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(value => { if (value) resolve(value); else reject(new Error(this.t('Não foi possível gerar a imagem.'))); }, 'image/png');
      });
      await request.onSave(blob);
      this.saving = false;
      this.close();
    } catch (error) {
      // Erros do navegador (em inglês) não aparecem: só as frases do próprio editor.
      const blocked = error instanceof DOMException && error.name === 'SecurityError';
      const own = error instanceof Error && !(error instanceof DOMException) && error.message;
      parts.status.textContent = blocked ? this.t('Este site não permite salvar esta imagem.')
        : own ? error.message : this.t('Não foi possível salvar a imagem. Tente novamente.');
    } finally {
      this.saving = false;
      buttons.forEach(([node, disabled]) => { node.disabled = disabled; });
      parts.viewport.style.pointerEvents = '';
    }
  }

  async open(request: ImageEditorRequest): Promise<boolean> {
    if (this.isOpen || this.opening) return false;
    this.opening = true;
    try {
      const parts = this.build();
      const image = new Image();
      const loaded = await new Promise<boolean>(resolve => {
        image.onload = () => { resolve(true); };
        image.onerror = () => { resolve(false); };
        image.src = request.src;
      });
      if (!loaded) return false;
      this.request = request;
      this.source = image;
      this.origin = this.inst.doc.activeElement;
      this.items = [];
      this.width = image.naturalWidth || 800;
      this.height = image.naturalHeight || 600;
      this.original = '[]';
      this.history = ['[]'];
      this.index = 0;
      this.selected = null;
      this.gesture = null;
      this.color = DEFAULT_MARK_COLOR;
      parts.color.style.setProperty('--chat-composer-mark-color', DEFAULT_MARK_COLOR);
      this.showSize(4);
      parts.pending.hidden = true;
      parts.status.textContent = '';
      parts.title.textContent = request.name || this.t('Marcar imagem');
      parts.photo.src = request.src;
      parts.photo.alt = request.name;
      const dialog = this.dialog;
      if (dialog) { if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', ''); }
      this.setMarking(true);
      parts.tools.removeAttribute('style');
      this.fit(true);
      parts.close.focus();
      return true;
    } finally {
      this.opening = false;
    }
  }
}
