import { afterEach, describe, expect, it, vi } from 'vitest';
import { MessageList, type ListMessage } from '../demo/message-list';
import { RICH_PREFIX } from '../src/format/message';
import type { MentionOption } from '../src/types';
import { mount } from './helpers';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const at = (minutes: number): string => new Date(Date.UTC(2026, 11, 5, 12, minutes)).toISOString();

function listWith(messages: ListMessage[]): MessageList {
  const root = document.createElement('div');
  document.body.append(root);
  const list = new MessageList(root);
  list.replace(messages);
  return list;
}

describe('resposta na conversa (demonstração)', () => {
  const original: ListMessage = { id: 'm1', author: { id: 'ana', name: 'Ana' }, createdAt: at(0), value: 'Hoje tem reunião às 15h.' };
  const answer: ListMessage = { id: 'm2', author: { id: 'bia', name: 'Bia' }, createdAt: at(5), value: 'Posso ir?', replyTo: { id: 'm1', authorName: 'Ana', text: 'Hoje tem reunião às 15h.' } };

  it('mostra a seta (no lugar da barrinha) e o trecho da original num botão', () => {
    const list = listWith([original, answer]);
    const reply = list.root.querySelector<HTMLButtonElement>('[data-message-id="m2"] .message-reply');
    expect(reply?.tagName).toBe('BUTTON');
    expect(reply?.querySelector('svg.message-reply-arrow')).not.toBeNull();
    expect(reply?.dataset.replyTo).toBe('m1');
    expect(reply?.getAttribute('aria-label')).toBe('Ir para a mensagem de Ana: Hoje tem reunião às 15h.');
  });

  it('o clique leva até a mensagem original e a destaca por um instante', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const list = listWith([original, answer]);
    list.root.querySelector<HTMLButtonElement>('.message-reply')?.click();
    const row = list.root.querySelector<HTMLElement>('[data-message-id="m1"]');
    expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    expect(row?.classList.contains('message--highlight')).toBe(true);
    expect(document.activeElement).toBe(row);
    vi.advanceTimersByTime(2000);
    expect(row?.classList.contains('message--highlight')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('sem o id da original, o trecho aparece, mas não é botão', () => {
    const list = listWith([{ ...answer, replyTo: { authorName: 'Ana', text: 'oi' } }]);
    expect(list.root.querySelector('.message-reply')?.tagName).toBe('DIV');
    expect(list.scrollToMessage('nao-existe')).toBe(false);
  });
});

describe('reações na conversa (demonstração)', () => {
  it('são botões: a sua fica marcada, e há o botão de adicionar outra', () => {
    const list = listWith([{
      id: 'm1', author: { id: 'ana', name: 'Ana' }, createdAt: at(0), value: 'Oi',
      reactions: [{ emoji: '👍', count: 3, label: 'Joinha', mine: true }, { emoji: '🎉', count: 1, label: 'Festa' }, { emoji: '😢', count: 0 }],
    }]);
    const buttons = [...list.root.querySelectorAll<HTMLButtonElement>('.message-reaction[data-action="react"]')];
    expect(buttons.map(button => [button.dataset.emoji, button.getAttribute('aria-pressed')])).toEqual([['👍', 'true'], ['🎉', 'false']]);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Joinha: 3 reações, inclusive a sua');
    expect(buttons[0]?.title).toBe('Tirar sua reação (Joinha)');
    expect(buttons[1]?.title).toBe('Reagir com Festa');
    expect(list.root.querySelector('.message-reaction--add')?.getAttribute('data-action')).toBe('react-menu');
  });
});

describe('menção de cargo com a cor do cargo (caixa)', () => {
  const options: MentionOption[] = [
    { id: 'moderacao', name: 'Moderação', kind: 'role', color: '#e06464' },
    { id: 'ana', name: 'Ana', kind: 'user', color: '#123456' },
  ];
  const text = `${RICH_PREFIX}Chamem @[Moderação](role:moderacao) e @[Ana](user:ana).`;

  it('o texto aberto (rascunho, edição) já vem com a cor do cargo; pessoa não tem cor', () => {
    const { composer, editor } = mount({ mentionOptions: options });
    composer.setValue(text);
    const role = editor.querySelector<HTMLElement>('[data-mention-kind="role"]');
    const user = editor.querySelector<HTMLElement>('[data-mention-kind="user"]');
    expect(role?.style.getPropertyValue('--chat-composer-role-color')).toBe('#e06464');
    expect(user?.style.getPropertyValue('--chat-composer-role-color')).toBe('');
    // A cor não entra no texto gravado.
    expect(composer.getValue()).toBe('Chamem @[Moderação](role:moderacao) e @[Ana](user:ana).');
  });

  it('a cor muda quando o app troca os cargos', () => {
    const { composer, editor } = mount({ mentionOptions: options });
    composer.setValue(text);
    composer.setMentionOptions([{ id: 'moderacao', name: 'Moderação', kind: 'role', color: '#00aa55' }]);
    expect(editor.querySelector<HTMLElement>('[data-mention-kind="role"]')?.style.getPropertyValue('--chat-composer-role-color')).toBe('#00aa55');
    composer.setMentionOptions([]);
    expect(editor.querySelector<HTMLElement>('[data-mention-kind="role"]')?.hasAttribute('style')).toBe(false);
  });
});
