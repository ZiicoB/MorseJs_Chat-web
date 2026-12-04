import { vi } from 'vitest';
import { createChatComposer } from '../src/composer';
import type { ChatComposerController, ChatComposerOptions } from '../src/types';

export type Options = Partial<ChatComposerOptions>;

export interface Mounted {
  host: HTMLDivElement;
  composer: ChatComposerController;
  editor: HTMLDivElement;
  root: HTMLElement;
  onSubmit: ReturnType<typeof vi.fn<ChatComposerOptions['onSubmit']>>;
}

let counter = 0;

export function mount(options: Options = {}): Mounted {
  counter += 1;
  const host = document.createElement('div');
  document.body.append(host);
  const onSubmit = vi.fn<ChatComposerOptions['onSubmit']>(() => Promise.resolve());
  const composer = createChatComposer(host, {
    id: `editor-${counter}`,
    ariaLabel: 'Mensagem em #geral',
    placeholder: 'Conversar em #geral',
    onSubmit,
    ...options,
  });
  const root = host.querySelector<HTMLElement>('.chat-composer');
  if (!root) throw new Error('compositor não montado');
  return { host, composer, editor: composer.editor, root, onSubmit: (options.onSubmit as typeof onSubmit | undefined) ?? onSubmit };
}

/** Põe o cursor no fim do editor (ou no fim de um nó). */
export function caretAtEnd(node: Node): void {
  const range = document.createRange();
  range.selectNodeContents(node);
  range.collapse(false);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function currentRange(): Range {
  const selection = document.getSelection();
  if (!selection?.rangeCount) throw new Error('sem seleção');
  return selection.getRangeAt(0);
}

/** Simula a digitação: o jsdom não edita contenteditable, então inserimos e disparamos `input`. */
export function type(editor: HTMLElement, text: string): void {
  for (const char of Array.from(text)) {
    const range = currentRange();
    let node = range.startContainer;
    let offset = range.startOffset;
    if (node.nodeType !== 3) {
      const created = document.createTextNode('');
      range.insertNode(created);
      node = created;
      offset = 0;
    }
    const textNode = node as Text;
    textNode.insertData(offset, char);
    const caret = document.createRange();
    caret.setStart(textNode, offset + char.length);
    caret.collapse(true);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(caret);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: char }));
  }
}

export function key(editor: HTMLElement, keyName: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true, ...init });
  editor.dispatchEvent(event);
  return event;
}

export function selectText(node: Text, start: number, end: number): void {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
}

export async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

export function buttonByLabel(root: HTMLElement, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll<HTMLButtonElement>('button')].find(node => node.getAttribute('aria-label') === label || node.textContent.trim() === label);
  if (!found) throw new Error(`botão não encontrado: ${label}`);
  return found;
}
