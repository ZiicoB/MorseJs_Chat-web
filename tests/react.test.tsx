import { act, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatComposer } from '../src/react/ChatComposer';
import type { ChatComposerController } from '../src/types';
import { caretAtEnd, flush, key } from './helpers';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => { document.body.replaceChildren(); });

describe('ChatComposer (React)', () => {
  it('cria uma vez, repassa o estado, chama a função mais recente e destrói ao desmontar', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const ref = createRef<ChatComposerController>();
    const first = vi.fn(() => Promise.resolve());
    const second = vi.fn(() => Promise.resolve());
    const props = { id: 'react-editor', ariaLabel: 'Mensagem', placeholder: 'Conversar', ref } as const;

    act(() => { root.render(<ChatComposer {...props} onSubmit={first} feedback="Erro inicial" />); });
    const controller = ref.current;
    if (!controller) throw new Error('ref vazio');
    expect(host.querySelectorAll('.chat-composer')).toHaveLength(1);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Erro inicial');

    act(() => { root.render(<ChatComposer {...props} onSubmit={second} feedback={null} reply={{ authorName: 'Ana', content: 'oi' }} placeholder="Outro texto" />); });
    expect(ref.current).toBe(controller);
    expect(host.querySelectorAll('.chat-composer')).toHaveLength(1);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('');
    expect(host.querySelector('.chat-composer__context-text')?.textContent).toBe('Respondendo a @Ana: oi');
    expect(controller.editor.getAttribute('data-placeholder')).toBe('Outro texto');

    controller.setValue('olá');
    caretAtEnd(controller.editor);
    key(controller.editor, 'Enter');
    await flush();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({ value: 'olá', text: 'olá', mentions: [] });

    act(() => { root.unmount(); });
    expect(ref.current).toBeNull();
    expect(host.querySelector('.chat-composer')).toBeNull();
  });
});
