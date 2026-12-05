import { afterEach, describe, expect, it, vi } from 'vitest';
import { RICH_PREFIX, parseMessage, serializeMessage } from '../src/format/message';
import type { ComposerAttachment } from '../src/types';
import { buttonByLabel, caretAtEnd, key, mount, selectText } from './helpers';

afterEach(() => {
  document.body.replaceChildren();
});

const SPAN = (type: string, text: string) => `<span data-spoiler="true" data-spoiler-type="${type}">${text}</span>`;

function menuItem(root: HTMLElement, type: string): HTMLButtonElement {
  const found = root.querySelector<HTMLButtonElement>(`.chat-composer__panel--spoiler button[data-spoiler-type="${type}"]`);
  if (!found) throw new Error(`item não encontrado: ${type}`);
  return found;
}

function selectionChange(): void {
  document.dispatchEvent(new Event('selectionchange'));
}

const image = (changes: Partial<ComposerAttachment> = {}): ComposerAttachment => ({
  id: 'a1', name: 'foto.png', size: 2048, phase: 'ready', canSpoil: true, previewUrl: 'blob:foto', ...changes,
});

describe('conteúdo oculto no texto', () => {
  it('oculta o texto selecionado e, clicando de novo no mesmo tipo, desfaz', () => {
    const { composer, editor, root } = mount();
    composer.setValue('fim do filme');
    selectText(editor.firstChild as Text, 7, 12);
    menuItem(root, 'spoiler').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}fim do ${SPAN('spoiler', 'filme')}`);
    menuItem(root, 'spoiler').click();
    expect(composer.getValue()).toBe('fim do filme');
  });

  it('dentro de um trecho de outro tipo, troca o tipo do trecho inteiro', () => {
    const { composer, editor, root } = mount();
    composer.setValue(`${RICH_PREFIX}a ${SPAN('spoiler', 'segredo')}`);
    const text = editor.querySelector('[data-spoiler]')?.firstChild as Text;
    selectText(text, 2, 4);
    menuItem(root, '18plus').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}a ${SPAN('18plus', 'segredo')}`);
  });

  it('sem seleção, insere o rótulo do tipo já oculto e selecionado', () => {
    const { composer, editor, root } = mount();
    composer.setValue('Veja: ');
    caretAtEnd(editor);
    menuItem(root, 'spoiler').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}Veja: ${SPAN('spoiler', 'Spoiler')}`);
    expect(document.getSelection()?.toString()).toBe('Spoiler');

    composer.setValue('');
    caretAtEnd(editor);
    menuItem(root, 'sensivel').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}${SPAN('sensivel', 'Conteúdo sensível')}`);
    composer.setValue('');
    caretAtEnd(editor);
    menuItem(root, '18plus').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}${SPAN('18plus', 'Conteúdo +18')}`);
  });

  it('trechos ocultos dentro da seleção não ficam um dentro do outro', () => {
    const { composer, editor, root } = mount();
    composer.setValue(`${RICH_PREFIX}um ${SPAN('sensivel', 'dois')} três`);
    const range = document.createRange();
    range.selectNodeContents(editor);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    menuItem(root, 'spoiler').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}${SPAN('spoiler', 'um dois três')}`);
    expect(editor.querySelectorAll('[data-spoiler] [data-spoiler]')).toHaveLength(0);
  });

  it('o trecho com o cursor dentro fica revelado, sem ir para o texto gravado nem para o histórico', () => {
    const { composer, editor } = mount();
    composer.setValue(`${RICH_PREFIX}a ${SPAN('spoiler', 'b')} c`);
    const spoiler = editor.querySelector<HTMLElement>('[data-spoiler]');
    if (!spoiler) throw new Error('sem spoiler');
    caretAtEnd(spoiler);
    selectionChange();
    expect(spoiler.classList.contains('is-revealed')).toBe(true);
    expect(composer.getValue()).toBe(`${RICH_PREFIX}a ${SPAN('spoiler', 'b')} c`);
    expect(composer.getValue()).not.toContain('is-revealed');

    // Uma mudança qualquer: a classe sobrevive à limpeza do editor, mas não entra no histórico.
    caretAtEnd(editor);
    selectionChange();
    expect(spoiler.classList.contains('is-revealed')).toBe(false);
    caretAtEnd(spoiler);
    selectionChange();
    editor.append(' d');
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'd' }));
    expect(spoiler.classList.contains('is-revealed')).toBe(true);
    key(editor, 'z', { ctrlKey: true });
    expect(editor.innerHTML).not.toContain('is-revealed');
    expect(composer.getValue()).toBe(`${RICH_PREFIX}a ${SPAN('spoiler', 'b')} c`);
  });

  it('Remover texto oculto continua desfazendo a marcação', () => {
    const { composer, editor, root } = mount();
    composer.setValue(`${RICH_PREFIX}${SPAN('sensivel', 'oculto')}`);
    selectText(editor.querySelector('[data-spoiler]')?.firstChild as Text, 0, 6);
    buttonByLabel(root, 'Remover texto oculto').click();
    expect(composer.getValue()).toBe('oculto');
  });
});

describe('ocultar cada anexo (olho no cartão)', () => {
  it('o olho abre o menu; cada anexo tem o seu tipo; Remover ocultar tira', () => {
    let items: ComposerAttachment[] = [image(), image({ id: 'a2', name: 'doc.pdf', previewUrl: undefined, kind: 'file' })];
    const onAttachmentSpoilerChange = vi.fn((id: string, type: string | null) => {
      items = items.map(item => item.id === id ? { ...item, spoiler: type as ComposerAttachment['spoiler'] } : item);
      composer.setAttachments(items);
    });
    const { composer, root } = mount({ onAttachmentSpoilerChange, onRemoveAttachment: vi.fn() });
    composer.setAttachments(items);
    expect(root.querySelector('.chat-composer__attachment-veil')).toBeNull();

    const eye = buttonByLabel(root, 'Ocultar foto.png');
    expect(eye.getAttribute('aria-pressed')).toBe('false');
    eye.click();
    const menu = root.querySelector<HTMLElement>('.chat-composer__attachment-menu');
    expect(menu?.hidden).toBe(false);
    expect(eye.getAttribute('aria-expanded')).toBe('true');
    expect([...(menu?.querySelectorAll('button') ?? [])].map(node => node.textContent)).toEqual(['Spoiler', 'Sensível', '18+']);
    expect(document.activeElement).toBe(menu?.querySelector('button'));
    buttonByLabel(root, 'Sensível').click();
    expect(onAttachmentSpoilerChange).toHaveBeenLastCalledWith('a1', 'sensivel');

    const cards = root.querySelectorAll('.chat-composer__attachment');
    expect(cards[0]?.classList.contains('chat-composer__attachment--spoiler')).toBe(true);
    expect(cards[0]?.querySelector('.chat-composer__spoiler-label')?.textContent).toBe('Sensível');
    expect(cards[1]?.classList.contains('chat-composer__attachment--spoiler')).toBe(false);
    // O foco volta ao olho do mesmo anexo, que agora diz o tipo.
    const pressed = buttonByLabel(root, 'Ocultar foto.png: Sensível');
    expect(pressed.getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(pressed);
    expect(composer.getValue()).toBe('');

    // O arquivo também pode ser ocultado, com outro tipo.
    buttonByLabel(root, 'Ocultar doc.pdf').click();
    buttonByLabel(root, '18+').click();
    expect(onAttachmentSpoilerChange).toHaveBeenLastCalledWith('a2', '18plus');
    expect([...root.querySelectorAll('.chat-composer__spoiler-label')].map(node => node.textContent)).toEqual(['Sensível', '18+']);

    buttonByLabel(root, 'Ocultar foto.png: Sensível').click();
    buttonByLabel(root, 'Remover ocultar').click();
    expect(onAttachmentSpoilerChange).toHaveBeenLastCalledWith('a1', null);
    expect(root.querySelectorAll('.chat-composer__attachment--spoiler')).toHaveLength(1);
  });

  it('Esc e o clique fora fecham o menu; sem a função do app, não há olho', () => {
    const { composer, root } = mount({ onAttachmentSpoilerChange: vi.fn() });
    composer.setAttachments([image()]);
    const eye = buttonByLabel(root, 'Ocultar foto.png');
    eye.click();
    const menu = root.querySelector<HTMLElement>('.chat-composer__attachment-menu');
    menu?.querySelector('button')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(menu?.hidden).toBe(true);
    expect(document.activeElement).toBe(eye);
    eye.click();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu?.hidden).toBe(true);

    const plain = mount();
    plain.composer.setAttachments([image()]);
    expect(plain.root.querySelector('.chat-composer__attachment-tool--spoiler')).toBeNull();
  });
});

describe('o botão da barra só oculta o que é inline', () => {
  it('com um bloco de código na seleção, o bloco não entra no trecho oculto', () => {
    const { composer, editor, root } = mount();
    composer.setValue(`${RICH_PREFIX}antes<pre data-language="ts"><code>x</code></pre>depois`);
    const range = document.createRange();
    range.selectNodeContents(editor);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    menuItem(root, 'spoiler').click();
    expect(editor.querySelector('[data-spoiler] [data-code-card], [data-spoiler] pre')).toBeNull();
    expect(composer.getValue()).toContain('<pre data-language="ts"><code>x</code></pre>');
    expect(composer.getValue()).toContain(SPAN('spoiler', 'antes'));
  });
});

describe('formato gravado do conteúdo oculto', () => {
  it('ida e volta devolve exatamente o mesmo texto, também pelo compositor', () => {
    const value = `${RICH_PREFIX}a ${SPAN('spoiler', 'b')} ${SPAN('sensivel', 'c')} ${SPAN('18plus', 'd')}`;
    const { composer } = mount();
    composer.setValue(value);
    expect(composer.getValue()).toBe(value);
    const parsed = parseMessage('::tottem-attachment-spoiler:18plus::Oi');
    expect(parsed.attachmentSpoiler).toBe('18plus');
  });

  it('tipo inválido vira spoiler', () => {
    const { composer } = mount();
    composer.setValue(`${RICH_PREFIX}<span data-spoiler="true" data-spoiler-type="xyz">b</span>`);
    expect(composer.getValue()).toBe(`${RICH_PREFIX}${SPAN('spoiler', 'b')}`);
    const holder = document.createElement('div');
    holder.innerHTML = '<span data-spoiler="true" data-spoiler-type="">b</span>';
    expect(serializeMessage(holder)).toBe(`${RICH_PREFIX}${SPAN('spoiler', 'b')}`);
  });
});

describe('partículas', () => {
  it('sem canvas (jsdom), nada é criado e o compositor funciona', () => {
    const { composer, root, editor } = mount();
    composer.setValue(`${RICH_PREFIX}${SPAN('spoiler', 'b')}`);
    expect(root.querySelector('canvas')).toBeNull();
    selectText(editor.querySelector('[data-spoiler]')?.firstChild as Text, 0, 1);
    menuItem(root, 'spoiler').click();
    expect(composer.getValue()).toBe('b');
  });

  it('com canvas, cria um por área, fora do editor, e remove ao destruir', () => {
    const context = { setTransform: vi.fn(), clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), fillRect: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(7);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const { composer, root, editor } = mount();
    const canvases = root.querySelectorAll('canvas');
    expect(canvases).toHaveLength(2); // texto e miniaturas
    expect(editor.querySelector('canvas')).toBeNull();
    expect(root.querySelector('.chat-composer__row > canvas.chat-composer__dust')?.getAttribute('aria-hidden')).toBe('true');
    composer.setValue(`${RICH_PREFIX}${SPAN('spoiler', 'b')}`);
    expect(composer.getValue()).toBe(`${RICH_PREFIX}${SPAN('spoiler', 'b')}`);
    expect(frame).toHaveBeenCalled();
    composer.destroy();
    expect(cancel).toHaveBeenCalledWith(7);
    expect(document.querySelector('canvas')).toBeNull();
  });
});
