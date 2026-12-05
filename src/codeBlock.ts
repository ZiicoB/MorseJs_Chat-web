/**
 * Bloco de código da caixa, com a mesma cara do bloco do MorseJs_Forum: "Linguagem: X",
 * Editar, Copiar e Remover, e o código realçado pelo Shiki. O texto fica fixo e só muda
 * pela janela de código.
 *
 * O `<pre>` de origem guarda o código e é o que a gravação lê. A barra e o realce são só
 * exibição (`data-editor-ui`): nunca são gravados. Enquanto o realce não chega, o `<pre>`
 * de origem fica à mostra.
 */

import { DEFAULT_CODE_THEME, SAFE_CODE_OPTION, codeLanguageName, highlightCode } from './codeHighlighter';
import { h, selectRange, type Instance } from './core';
import { EDITOR_ATTRIBUTES } from './format/message';
import { execNative } from './formatting';
import { createIcon } from './icons';

export interface CodeInfo {
  language: string;
  theme: string;
  code: string;
}

export type CodeAction = 'edit' | 'copy' | 'delete';

const COPIED_CLASS = 'chat-composer__code-button--copied';
const READY = 'data-code-ready';

/**
 * Lê o texto devolvido pela janela de código: "```linguagem:tema\ncódigo\n```".
 * Sem ":tema", vale o tema padrão (a janela omite o padrão). Linguagem e tema fora de
 * `/^[a-z0-9_+-]{1,64}$/i` viram `text` e o tema padrão.
 */
export function parseCodeMarkdown(markdown: string): CodeInfo {
  const match = /^```([^\n]*)\n([\s\S]*?)\n?```\s*$/.exec(markdown.trim());
  const [language = 'text', theme = DEFAULT_CODE_THEME] = (match?.[1]?.trim() || 'text').split(':');
  const safe = (value: string, fallback: string): string => (SAFE_CODE_OPTION.test(value) ? value : fallback);
  return {
    language: safe(language, 'text'),
    theme: safe(theme, DEFAULT_CODE_THEME),
    code: match?.[2] ?? markdown,
  };
}

/** O `<pre>` que é gravado: só `data-language` e `data-theme` válidos, e o texto puro. */
export function codeSource(doc: Document, info: { language?: string | null; theme?: string | null; code: string }): HTMLPreElement {
  const pre = doc.createElement('pre');
  if (info.language && SAFE_CODE_OPTION.test(info.language)) pre.setAttribute('data-language', info.language);
  if (info.theme && SAFE_CODE_OPTION.test(info.theme)) pre.setAttribute('data-theme', info.theme);
  const code = doc.createElement('code');
  code.textContent = info.code;
  pre.append(code);
  return pre;
}

/**
 * Copia texto puro. Se o navegador bloquear `navigator.clipboard`, usa um textarea
 * escondido e o comando antigo de copiar. Devolve se a cópia deu certo.
 */
export async function copyText(host: HTMLElement, plain: string): Promise<boolean> {
  const doc = host.ownerDocument;
  try {
    const clipboard: Clipboard | undefined = doc.defaultView?.navigator.clipboard;
    if (!clipboard) throw new Error('Sem área de transferência');
    await clipboard.writeText(plain);
    return true;
  } catch {
    const active = doc.activeElement;
    const selection = doc.getSelection();
    const saved = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    const field = h(doc, 'textarea', { className: 'chat-composer__visually-hidden', attrs: { readonly: '', tabindex: '-1', 'aria-hidden': 'true' } });
    field.value = plain;
    host.append(field);
    field.focus({ preventScroll: true });
    field.select();
    const copied = execNative(doc, 'copy');
    field.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
    if (saved) selectRange(saved);
    return copied;
  }
}

/** Rótulo e ícone do botão de copiar: "Copiar" ou "Copiado!". */
export function setCodeCopyState(inst: Instance, copyButton: HTMLElement, copied: boolean): void {
  copyButton.classList.toggle(COPIED_CLASS, copied);
  copyButton.replaceChildren(createIcon(inst.doc, copied ? 'check' : 'copy'), h(inst.doc, 'span', { text: copied ? inst.t('Copiado!') : inst.t('Copiar') }));
}

function sourceOf(card: Element): HTMLPreElement | null {
  return card.querySelector<HTMLPreElement>(':scope > pre');
}

/** Linguagem, tema e código do bloco, como estão no `<pre>` de origem. */
export function codeInfo(card: Element): CodeInfo {
  const pre = sourceOf(card);
  return {
    language: pre?.getAttribute('data-language') ?? 'text',
    theme: pre?.getAttribute('data-theme') ?? DEFAULT_CODE_THEME,
    code: pre?.textContent ?? '',
  };
}

/**
 * Monta o cartão em volta de um `<pre>` de origem. O `<pre>` já precisa ter só atributos
 * válidos (vem de `codeSource` ou da lista de permissões).
 */
export function createCodeCard(inst: Instance, pre: HTMLPreElement): HTMLElement {
  const { doc, t } = inst;
  const language = pre.getAttribute('data-language');
  const name = codeLanguageName(t, language);
  const card = h(doc, 'div', {
    className: 'chat-composer__code',
    attrs: { contenteditable: 'false', role: 'group', 'aria-label': t('Bloco de código {linguagem}', { linguagem: name }), [EDITOR_ATTRIBUTES.code]: '' },
  });
  const bar = h(doc, 'div', { className: 'chat-composer__code-bar', attrs: { [EDITOR_ATTRIBUTES.ui]: '' } });
  const label = h(doc, 'span', { className: 'chat-composer__code-language', text: `${t('Linguagem:')} ` });
  label.append(h(doc, 'strong', { text: name }));
  const actionButton = (action: CodeAction, text: string, title?: string): HTMLButtonElement => {
    const node = h(doc, 'button', { className: 'chat-composer__code-button', attrs: { type: 'button', 'data-code-action': action } });
    if (title) node.title = title;
    node.textContent = text;
    return node;
  };
  const copy = actionButton('copy', '', t('Copiar código'));
  setCodeCopyState(inst, copy, false);
  const actions = h(doc, 'span', { className: 'chat-composer__code-actions' }, [
    actionButton('edit', t('Editar')),
    copy,
    actionButton('delete', t('Remover')),
  ]);
  bar.append(label, actions);
  pre.hidden = false;
  const view = h(doc, 'div', { className: 'chat-composer__code-view', attrs: { [EDITOR_ATTRIBUTES.ui]: '' } });
  view.hidden = true;
  card.append(bar, pre, view);
  refreshCodeCard(card);
  return card;
}

/**
 * Pede o realce, se o cartão ainda não tem. Cartões copiados pelo desfazer antes do
 * realce chegar também passam por aqui (o HTML vem do cache).
 */
export function refreshCodeCard(card: Element): void {
  if (card.hasAttribute(READY)) return;
  const { language, theme, code } = codeInfo(card);
  void highlightCode(code, language, theme).then(html => {
    const view = card.querySelector<HTMLElement>(':scope > .chat-composer__code-view');
    const pre = sourceOf(card);
    if (!view || !pre) return;
    // Só HTML gerado pelo Shiki ou o plano B escapado (codeHighlighter.ts).
    view.innerHTML = html;
    view.hidden = false;
    pre.hidden = true;
    card.setAttribute(READY, '');
  });
}
