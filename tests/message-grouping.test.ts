import { describe, expect, it } from 'vitest';
import { MessageList, startsMessageGroup, type ListMessage } from '../demo/message-list';

const options = { timeZone: 'America/Sao_Paulo' };
const first: ListMessage = { id: 'first', author: { id: 'ana', name: 'Ana' }, contextId: 'canal:geral', createdAt: '2026-11-06T12:00:00Z' };
const next = (changes: Partial<ListMessage> = {}): ListMessage => ({ ...first, id: 'next', createdAt: '2026-11-06T12:01:00Z', ...changes });

describe('agrupamento do histórico (demonstração)', () => {
  it('o primeiro item começa um grupo sem depender da posição no DOM', () => {
    expect(startsMessageGroup(first, null, options)).toBe(true);
    expect(startsMessageGroup(next(), first, options)).toBe(false);
  });

  it('dez minutos ainda juntam; intervalos maiores e ordem invertida começam grupo', () => {
    expect(startsMessageGroup(next({ createdAt: '2026-11-06T12:10:00Z' }), first, options)).toBe(false);
    expect(startsMessageGroup(next({ createdAt: '2026-11-06T12:10:00.001Z' }), first, options)).toBe(true);
    expect(startsMessageGroup(next({ createdAt: '2026-11-06T11:59:59Z' }), first, options)).toBe(true);
  });

  it('usa o fuso exibido, inclusive a meia-noite local e a virada do dia em UTC', () => {
    const beforeMidnight = next({ createdAt: '2026-11-07T02:59:00Z' });
    expect(startsMessageGroup(next({ createdAt: '2026-11-07T03:01:00Z' }), beforeMidnight, options)).toBe(true);
    const beforeUtcMidnight = next({ createdAt: '2026-11-06T23:59:00Z' });
    expect(startsMessageGroup(next({ createdAt: '2026-11-07T00:01:00Z' }), beforeUtcMidnight, options)).toBe(false);
  });

  it('autores e contextos diferentes nunca se juntam', () => {
    expect(startsMessageGroup(next({ author: { id: 'bruno' } }), first, options)).toBe(true);
    for (const contextId of ['voz:lobby', 'direta:ana-bruno', 'grupo:amigos']) {
      expect(startsMessageGroup(next({ contextId }), first, options)).toBe(true);
      expect(startsMessageGroup(next({ contextId }), { ...first, contextId }, options)).toBe(false);
    }
  });

  it('respostas e citações sempre começam grupo', () => {
    expect(startsMessageGroup(next({ replyTo: { id: 'other' } }), first, options)).toBe(true);
    expect(startsMessageGroup(next({ isQuotedReply: true }), first, options)).toBe(true);
    expect(startsMessageGroup(next(), next({ replyTo: { id: 'other' }, createdAt: first.createdAt }), options)).toBe(false);
  });

  it('sem identidade ou com data inválida, nunca junta por acidente', () => {
    expect(startsMessageGroup(next({ author: {} }), first, options)).toBe(true);
    expect(startsMessageGroup(next({ createdAt: 'invalid' }), first, options)).toBe(true);
    expect(startsMessageGroup(next(), { ...first, createdAt: 'invalid' }, options)).toBe(true);
  });

  it('aceita o item anterior de fora da janela visível', () => {
    expect(startsMessageGroup(next(), first, options)).toBe(false);
    expect(startsMessageGroup(next({ author: { id: 'other' } }), first, options)).toBe(true);
  });

  it('a lista marca o começo dos grupos, trata citação no valor e atualiza a mensagem editada', () => {
    const root = document.createElement('section');
    const list = new MessageList(root, options);
    list.replace([
      first,
      next(),
      next({ id: 'quote', createdAt: '2026-11-06T12:02:00Z', value: '::tottem-rich::<blockquote>a</blockquote>b' }),
    ]);
    const starts = [...root.querySelectorAll<HTMLElement>('.message')].map(row => row.dataset.groupStart);
    expect(starts).toEqual(['true', 'false', 'true']);
    list.update(next({ value: 'corrigido', edited: true }));
    const edited = root.querySelector<HTMLElement>('[data-message-id="next"]');
    expect(edited?.dataset.groupStart).toBe('false');
    expect(edited?.querySelector('.message-content')?.textContent).toBe('corrigido (editada)');
  });
});
