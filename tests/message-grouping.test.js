import test from 'node:test';
import assert from 'node:assert/strict';
import { startsMessageGroup } from '../dist/message-list.js';

const options = { timeZone: 'America/Sao_Paulo' };
const first = { id: 'first', author: { id: 'ana', name: 'Ana' }, contextId: 'canal:geral', createdAt: '2026-11-06T12:00:00Z' };
const next = (changes = {}) => ({ ...first, id: 'next', createdAt: '2026-11-06T12:01:00Z', ...changes });
test('the first item starts a group without relying on DOM position', () => {
  assert.equal(startsMessageGroup(first, null, options), true);
  assert.equal(startsMessageGroup(next(), first, options), false);
});
test('ten minutes is inclusive; greater gaps and reverse chronology start groups', () => {
  assert.equal(startsMessageGroup(next({ createdAt: '2026-11-06T12:10:00Z' }), first, options), false);
  assert.equal(startsMessageGroup(next({ createdAt: '2026-11-06T12:10:00.001Z' }), first, options), true);
  assert.equal(startsMessageGroup(next({ createdAt: '2026-11-06T11:59:59Z' }), first, options), true);
});
test('uses the displayed timezone, including local midnight and UTC day changes', () => {
  const beforeMidnight = next({ createdAt: '2026-11-07T02:59:00Z' });
  assert.equal(startsMessageGroup(next({ createdAt: '2026-11-07T03:01:00Z' }), beforeMidnight, options), true);
  const beforeUTCMidnight = next({ createdAt: '2026-11-06T23:59:00Z' });
  assert.equal(startsMessageGroup(next({ createdAt: '2026-11-07T00:01:00Z' }), beforeUTCMidnight, options), false);
});
test('different authors and conversation contexts never merge', () => {
  assert.equal(startsMessageGroup(next({ author: { id: 'bruno' } }), first, options), true);
  for (const contextId of ['voz:lobby', 'direta:ana-bruno', 'grupo:amigos']) {
    assert.equal(startsMessageGroup(next({ contextId }), first, options), true);
    const inContext = { ...first, contextId };
    assert.equal(startsMessageGroup(next({ contextId }), inContext, options), false);
  }
});
test('quoted replies always start groups', () => {
  assert.equal(startsMessageGroup(next({ replyTo: { id: 'other' } }), first, options), true);
  assert.equal(startsMessageGroup(next({ isQuotedReply: true }), first, options), true);
  assert.equal(startsMessageGroup(next(), next({ replyTo: { id: 'other' }, createdAt: first.createdAt }), options), false);
});
test('missing identity or invalid dates cannot accidentally merge messages', () => {
  assert.equal(startsMessageGroup(next({ author: {} }), first, options), true);
  assert.equal(startsMessageGroup(next({ createdAt: 'invalid' }), first, options), true);
  assert.equal(startsMessageGroup(next(), { ...first, createdAt: 'invalid' }, options), true);
});
test('accepts the previous item from outside the visible virtual window', () => {
  const outsideWindow = first;
  assert.equal(startsMessageGroup(next(), outsideWindow, options), false);
  assert.equal(startsMessageGroup(next({ author: { id: 'other' } }), outsideWindow, options), true);
});
