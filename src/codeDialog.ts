/**
 * Janela "Inserir Bloco de Código", igual à do MorseJs_Forum e do chat do TottemCamp:
 * linguagem de programação, tema visual (Shiki) e o código. Usada quando o app não passa
 * `onRequestCode`. Devolve o formato da janela do chat: "```linguagem\ncódigo\n```", ou
 * "```linguagem:tema\n…" quando o tema não é o padrão.
 *
 * Teclas: Tab escreve dois espaços, Ctrl+Enter (⌘+Enter) insere e Esc fecha.
 */

import { CODE_THEMES, DEFAULT_CODE_THEME, codeLanguages, isCodeTheme, normalizeCodeLanguage } from './codeHighlighter';
import { button, h, type Instance } from './core';
import { createIcon } from './icons';

export interface ExistingCode {
  language: string;
  theme: string;
}

export class CodeDialog {
  readonly node: HTMLDialogElement;
  private readonly form: HTMLFormElement;
  private readonly language: HTMLSelectElement;
  private readonly theme: HTMLSelectElement;
  private readonly code: HTMLTextAreaElement;
  private readonly confirm: HTMLButtonElement;
  /** Um bloco novo abre com a linguagem e o tema da última vez. */
  private lastLanguage = 'javascript';
  private lastTheme = DEFAULT_CODE_THEME;

  constructor(private readonly inst: Instance, handlers: { submit: (markdown: string) => void; cancel: () => void }) {
    const { doc, t, prefix, signal } = inst;
    const on = { signal };
    const titleId = `${prefix}-code-title`;
    this.node = h(doc, 'dialog', { className: 'chat-composer__dialog chat-composer__code-dialog', attrs: { 'aria-labelledby': titleId } });
    this.form = h(doc, 'form', { attrs: { method: 'dialog' } });

    const close = button(inst, { label: t('Fechar'), icon: 'close', className: 'chat-composer__icon-button chat-composer__code-close' });
    const title = h(doc, 'span', { className: 'chat-composer__code-title' }, [createIcon(doc, 'code'), h(doc, 'h2', { text: t('Inserir Bloco de Código'), attrs: { id: titleId } })]);
    const header = h(doc, 'div', { className: 'chat-composer__dialog-header chat-composer__code-head' }, [title, close]);

    this.language = h(doc, 'select', { className: 'chat-composer__input', attrs: { id: `${prefix}-code-language` } });
    for (const option of codeLanguages(t)) this.language.append(h(doc, 'option', { text: option.name, attrs: { value: option.id } }));
    this.theme = h(doc, 'select', { className: 'chat-composer__input', attrs: { id: `${prefix}-code-theme` } });
    for (const option of CODE_THEMES) this.theme.append(h(doc, 'option', { text: option.name, attrs: { value: option.id } }));
    this.code = h(doc, 'textarea', {
      className: 'chat-composer__input chat-composer__code-input',
      attrs: { id: `${prefix}-code-text`, placeholder: t('Cole ou digite seu código aqui...'), spellcheck: 'false' },
    });
    const field = (control: HTMLElement, text: string, grow = false): HTMLElement => h(doc, 'div', { className: grow ? 'chat-composer__code-field chat-composer__code-field--grow' : 'chat-composer__code-field' }, [
      h(doc, 'label', { className: 'chat-composer__code-label', text, attrs: { for: control.id } }),
      control,
    ]);
    const row = h(doc, 'div', { className: 'chat-composer__code-row' }, [
      field(this.language, t('Linguagem de Programação')),
      field(this.theme, t('Tema Visual (Shiki)')),
    ]);
    const body = h(doc, 'div', { className: 'chat-composer__dialog-fields chat-composer__code-body' }, [row, field(this.code, t('Código ou Texto'), true)]);

    const cancel = h(doc, 'button', { className: 'chat-composer__button', text: t('Cancelar'), attrs: { type: 'button' } });
    this.confirm = h(doc, 'button', { className: 'chat-composer__button chat-composer__button--primary', text: t('Inserir Código'), attrs: { type: 'submit' } });
    const footer = h(doc, 'div', { className: 'chat-composer__dialog-footer chat-composer__code-footer' }, [cancel, this.confirm]);

    this.form.append(header, body, footer);
    this.node.append(this.form);
    inst.root.append(this.node);

    const dismiss = (): void => { this.close(); handlers.cancel(); };
    cancel.addEventListener('click', dismiss, on);
    close.addEventListener('click', dismiss, on);
    this.node.addEventListener('cancel', event => { event.preventDefault(); dismiss(); }, on);
    this.code.addEventListener('input', () => { this.syncConfirm(); }, on);
    this.code.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        this.form.requestSubmit();
        return;
      }
      // Tab escreve recuo dentro do código; Shift+Tab e Esc continuam saindo.
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      this.code.setRangeText('  ', this.code.selectionStart, this.code.selectionEnd, 'end');
      this.syncConfirm();
    }, on);
    this.form.addEventListener('submit', event => {
      event.preventDefault();
      const text = this.code.value.replace(/\r\n?/g, '\n').trim();
      if (!text) return;
      this.lastLanguage = this.language.value;
      this.lastTheme = this.theme.value;
      this.close();
      const head = this.theme.value === DEFAULT_CODE_THEME ? this.language.value : `${this.language.value}:${this.theme.value}`;
      handlers.submit('```' + head + '\n' + text + '\n```');
    }, on);
  }

  get isOpen(): boolean { return this.node.open; }

  /** Abre para um bloco novo (`existing` nulo) ou para editar um bloco. */
  open(seed: string, existing: ExistingCode | null): void {
    this.selectLanguage(existing?.language ?? this.lastLanguage);
    this.theme.value = existing && isCodeTheme(existing.theme) ? existing.theme : this.lastTheme;
    this.code.value = seed;
    this.syncConfirm();
    if (typeof this.node.showModal === 'function') this.node.showModal(); else this.node.setAttribute('open', '');
    this.code.focus();
  }

  close(): void {
    if (!this.node.open) return;
    if (typeof this.node.close === 'function') this.node.close(); else this.node.removeAttribute('open');
  }

  /** "Inserir Código" fica desligado enquanto o código está vazio (só espaços também). */
  private syncConfirm(): void {
    this.confirm.disabled = !this.code.value.trim();
  }

  /** Um bloco com linguagem fora da lista ganha a opção dela, para não trocá-la. */
  private selectLanguage(value: string): void {
    const normalized = normalizeCodeLanguage(value);
    this.language.querySelector('[data-extra]')?.remove();
    if (![...this.language.options].some(option => option.value === normalized)) {
      this.language.append(h(this.inst.doc, 'option', { text: normalized.toUpperCase(), attrs: { value: normalized, 'data-extra': '' } }));
    }
    this.language.value = normalized;
  }
}
