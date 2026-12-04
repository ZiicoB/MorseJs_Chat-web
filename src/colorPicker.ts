/** Seletor de cor completo (saturação/brilho, matiz, hexadecimal e conta-gotas), por instância. */

import { button, clamp, h, type Instance } from './core';

interface EyeDropperResult { sRGBHex: string }
type EyeDropperConstructor = new () => { open(): Promise<EyeDropperResult> };

/** Faixa de matiz: dado do controle, não cor de tema, por isso fica fora do CSS. */
const HUE_GRADIENT = 'linear-gradient(to right, hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%))';

function supportsPopover(element: HTMLElement): boolean {
  return typeof element.showPopover === 'function';
}

export class ColorPicker {
  readonly panel: HTMLDivElement;
  private readonly sv: HTMLDivElement;
  private readonly thumb: HTMLElement;
  private readonly hue: HTMLInputElement;
  private readonly hex: HTMLInputElement;
  private readonly apply: HTMLButtonElement;
  private readonly error: HTMLParagraphElement;
  private readonly eye: HTMLButtonElement;
  private anchor: HTMLElement | null = null;
  private callback: ((color: string) => void) | null = null;
  private h = 0;
  private s = 1;
  private v = 1;
  private value = '#ff0000';

  constructor(private readonly inst: Instance) {
    const { doc, t, signal } = inst;
    this.panel = h(doc, 'div', { className: 'chat-composer__picker', attrs: { role: 'dialog', 'aria-label': t('Escolher cor'), id: `${inst.prefix}-picker` } });
    if (supportsPopover(this.panel)) this.panel.popover = 'manual';
    this.panel.hidden = true;
    this.thumb = h(doc, 'i');
    this.sv = h(doc, 'div', { className: 'chat-composer__picker-sv', attrs: { role: 'slider', tabindex: '0', 'aria-label': t('Saturação e brilho'), 'aria-valuemin': '0', 'aria-valuemax': '100' } }, [this.thumb]);
    this.hue = h(doc, 'input', { className: 'chat-composer__picker-hue', attrs: { type: 'range', min: '0', max: '360', step: '1', 'aria-label': t('Matiz') } });
    this.hue.style.backgroundImage = HUE_GRADIENT;
    this.hex = h(doc, 'input', { className: 'chat-composer__picker-hex', attrs: { 'aria-label': t('Cor hexadecimal'), maxlength: '7', spellcheck: 'false', autocomplete: 'off' } });
    this.eye = button(inst, { label: t('Capturar cor da tela'), icon: 'eyedropper', className: 'chat-composer__picker-eye' });
    this.error = h(doc, 'p', { className: 'chat-composer__picker-error', attrs: { role: 'alert' } });
    this.apply = h(doc, 'button', { className: 'chat-composer__picker-apply', text: t('Aplicar'), attrs: { type: 'button' } });
    const row = h(doc, 'div', { className: 'chat-composer__picker-hex-row' }, [h(doc, 'span', { text: '#', attrs: { 'aria-hidden': 'true' } }), this.hex, this.eye]);
    this.panel.append(this.sv, this.hue, row, this.error, this.apply);
    inst.root.append(this.panel);

    this.sv.addEventListener('pointerdown', event => {
      event.preventDefault();
      this.sv.focus();
      if (typeof this.sv.setPointerCapture === 'function') this.sv.setPointerCapture(event.pointerId);
      this.point(event);
    }, { signal });
    this.sv.addEventListener('pointermove', event => {
      if (typeof this.sv.hasPointerCapture === 'function' && this.sv.hasPointerCapture(event.pointerId)) this.point(event);
    }, { signal });
    this.sv.addEventListener('keydown', event => {
      if (!event.key.startsWith('Arrow')) return;
      event.preventDefault();
      this.s = clamp(this.s + (event.key === 'ArrowRight' ? 0.01 : event.key === 'ArrowLeft' ? -0.01 : 0), 0, 1);
      this.v = clamp(this.v + (event.key === 'ArrowUp' ? 0.01 : event.key === 'ArrowDown' ? -0.01 : 0), 0, 1);
      this.paint();
      this.valid();
    }, { signal });
    this.hue.addEventListener('input', () => { this.h = Number(this.hue.value); this.paint(); this.valid(); }, { signal });
    this.hex.addEventListener('input', () => { this.validate(); }, { signal });
    this.apply.addEventListener('click', () => {
      if (!this.validate()) return;
      const action = this.callback;
      const color = this.value;
      this.close();
      action?.(color);
    }, { signal });

    const EyeDropper = (inst.win as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper;
    if (!EyeDropper) {
      this.eye.disabled = true;
      this.eye.title = t('Conta-gotas indisponível neste navegador');
      this.eye.setAttribute('aria-label', this.eye.title);
    } else {
      this.eye.addEventListener('click', () => {
        void new EyeDropper().open().then(result => {
          if (this.anchor && this.parse(result.sRGBHex)) this.valid();
        }).catch(() => undefined);
      }, { signal });
    }

    doc.addEventListener('pointerdown', event => {
      const target = event.target as Node | null;
      if (this.anchor && target && !this.panel.contains(target) && !this.anchor.contains(target)) this.close(false);
    }, { capture: true, signal });
    doc.addEventListener('keydown', event => {
      if (!this.anchor) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.close();
      } else if (event.key === 'Tab') {
        const stops = [this.sv, this.hue, this.hex, this.eye, this.apply].filter(node => !(node instanceof HTMLButtonElement && node.disabled));
        const index = (stops as HTMLElement[]).indexOf(doc.activeElement as HTMLElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); stops.at(-1)?.focus(); }
        else if (!event.shiftKey && index === stops.length - 1) { event.preventDefault(); stops[0]?.focus(); }
      }
    }, { capture: true, signal });
    inst.win.addEventListener('resize', () => { this.position(); }, { signal });
    doc.addEventListener('scroll', () => { this.position(); }, { capture: true, signal });
  }

  get isOpen(): boolean { return this.anchor !== null; }

  private valid(): void { this.error.textContent = ''; this.apply.disabled = false; }

  private paint(updateHex = true): void {
    const sector = this.h / 60;
    const c = this.v * this.s;
    const x = c * (1 - Math.abs(sector % 2 - 1));
    const m = this.v - c;
    const table: [number, number, number][] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]];
    const rgb = table[Math.floor(sector) % 6] ?? [c, x, 0];
    this.value = `#${rgb.map(n => Math.round((n + m) * 255).toString(16).padStart(2, '0')).join('')}`;
    if (updateHex) this.hex.value = this.value.slice(1).toUpperCase();
    this.hue.value = String(this.h);
    this.sv.style.setProperty('--chat-composer-picker-hue', `hsl(${this.h} 100% 50%)`);
    this.thumb.style.left = `${this.s * 100}%`;
    this.thumb.style.top = `${(1 - this.v) * 100}%`;
    this.sv.setAttribute('aria-valuetext', this.inst.t('{saturation}% de saturação, {brightness}% de brilho, {color}', { saturation: Math.round(this.s * 100), brightness: Math.round(this.v * 100), color: this.value }));
  }

  private parse(input: string): boolean {
    const match = /^#?([\da-f]{6})$/i.exec(input.trim());
    const digits = match?.[1];
    if (!digits) return false;
    const rgb = (digits.match(/../g) ?? []).map(n => parseInt(n, 16) / 255);
    const [r = 0, g = 0, b = 0] = rgb;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    this.h = d === 0 ? 0 : 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    this.s = max ? d / max : 0;
    this.v = max;
    this.paint();
    return true;
  }

  private validate(): boolean {
    const ok = this.parse(this.hex.value);
    this.error.textContent = ok ? '' : this.inst.t('Use seis dígitos, como 5865F2.');
    this.apply.disabled = !ok;
    return ok;
  }

  private point(event: PointerEvent): void {
    const rect = this.sv.getBoundingClientRect();
    this.s = clamp((event.clientX - rect.left) / (rect.width || 1), 0, 1);
    this.v = 1 - clamp((event.clientY - rect.top) / (rect.height || 1), 0, 1);
    this.paint();
    this.valid();
  }

  private position(): void {
    if (!this.anchor) return;
    const rect = this.anchor.getBoundingClientRect();
    const box = this.panel.getBoundingClientRect();
    const gap = 7;
    const { innerWidth, innerHeight } = this.inst.win;
    const top = rect.bottom + gap + box.height <= innerHeight - 8 ? rect.bottom + gap : Math.max(8, rect.top - box.height - gap);
    this.panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - box.width - 8))}px`;
    this.panel.style.top = `${top}px`;
  }

  open(anchor: HTMLElement, color: string, onApply: (color: string) => void): void {
    this.close(false);
    this.anchor = anchor;
    this.callback = onApply;
    // Dentro de um diálogo modal, o painel precisa estar no diálogo para não ficar inerte.
    (anchor.closest('dialog') ?? this.inst.root).append(this.panel);
    if (!this.parse(color)) this.parse('#7a52ff');
    this.valid();
    anchor.setAttribute('aria-expanded', 'true');
    anchor.setAttribute('aria-controls', this.panel.id);
    this.panel.hidden = false;
    if (supportsPopover(this.panel)) this.panel.showPopover();
    this.position();
    this.sv.focus();
  }

  close(focus = true): void {
    const source = this.anchor;
    if (!source) return;
    this.anchor = null;
    if (supportsPopover(this.panel) && this.panel.matches(':popover-open')) this.panel.hidePopover();
    this.panel.hidden = true;
    source.setAttribute('aria-expanded', 'false');
    if (focus && source.isConnected) source.focus();
  }
}
