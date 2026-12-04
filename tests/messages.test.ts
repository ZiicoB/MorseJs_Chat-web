import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../src/messages';
import type { Translate } from '../src/types';
import { buttonByLabel, flush, mount } from './helpers';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const catalog = new Set<string>(MESSAGES);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('MESSAGES', () => {
  it('não tem frases repetidas', () => {
    expect(catalog.size).toBe(MESSAGES.length);
  });

  it('cada frase do catálogo é usada nas fontes, e cada t(…) usa uma frase do catálogo', () => {
    const code = sources(join(__dirname, '..', 'src')).filter(path => !path.endsWith('messages.ts')).map(path => readFileSync(path, 'utf8')).join('\n');
    const unused = MESSAGES.filter(message => !code.includes(`'${message}'`));
    expect(unused).toEqual([]);
    const called = [...code.matchAll(/\bt\(\s*'((?:[^'\\\n]|\\.)+)'/g)].map(match => match[1] ?? '');
    expect(called.length).toBeGreaterThan(50);
    expect(called.filter(text => !catalog.has(text))).toEqual([]);
  });

  it('todo texto visível da interface passa por translate', async () => {
    const seen: string[] = [];
    const translate: Translate = (text, params) => {
      seen.push(text);
      const filled = params ? text.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key] ?? '')) : text;
      return `«${filled}»`;
    };
    // O editor de imagens precisa de uma imagem carregada: substitutos mínimos do jsdom.
    class FakeImage {
      naturalWidth = 40;
      naturalHeight = 30;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private value = '';
      get src(): string { return this.value; }
      set src(value: string) { this.value = value; queueMicrotask(() => { this.onload?.(); }); }
      decode(): Promise<void> { return Promise.resolve(); }
    }
    vi.stubGlobal('Image', FakeImage);

    const { composer, root } = mount({
      translate, maxLength: 10, folds: true, mentionOptions: [{ id: 'u1', name: 'Ana', kind: 'user' }],
      onAddFiles: vi.fn(), onRequestEmoji: vi.fn(), onRequestGif: vi.fn(), onCreatePoll: vi.fn(), onEditedImage: vi.fn(),
      onAttachmentSpoilerChange: vi.fn(), onPreviewAttachment: vi.fn(), onRemoveAttachment: vi.fn(),
    });
    composer.setValue('123456789');
    composer.setReply({ authorName: 'Bruno', content: 'oi' });
    composer.setAttachments([
      { id: 'a', name: 'foto.png', size: 10, phase: 'ready', previewUrl: 'blob:x', canSpoil: true },
      { id: 'b', name: 'doc.pdf', size: 10, phase: 'analyzing', canSpoil: true },
    ]);
    buttonByLabel(root, '«Bloco retrátil»').click();
    buttonByLabel(root, '«Marcar imagem foto.png»').click();
    await flush();

    const dynamic = new Set(['Ana', 'foto.png', 'doc.pdf', '123456789', 'PNG', 'PDF', 'https://']);
    const untranslated: string[] = [];
    const check = (value: string | null, where: string): void => {
      const text = value?.trim();
      if (!text || dynamic.has(text) || /^«[\s\S]*»$/.test(text) || /^[\d\s/.,%+×-]+$/.test(text) || /^\d+(?:[.,]\d+)? (?:B|KB|MB|GB)$/.test(text)) return;
      untranslated.push(`${where}: ${text}`);
    };
    const editor = composer.editor;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.nodeType === Node.TEXT_NODE) {
        const parent = node.parentElement;
        if (parent && (editor.contains(parent) && !parent.closest('.chat-composer__fold-toggle, .chat-composer__fold-delete') || parent.closest('style, option, .chat-composer__context-text'))) continue;
        // O nome acessível (aria-label) substitui o texto de dentro; aria-hidden é decorativo.
        if (parent?.closest('[aria-hidden="true"], [aria-label]')) continue;
        check(node.textContent, 'texto');
        continue;
      }
      const element = node as Element;
      for (const name of ['aria-label', 'title', 'placeholder', 'data-placeholder', 'aria-roledescription']) {
        if (element === editor && name !== 'aria-roledescription') continue;
        if (element.hasAttribute(name)) check(element.getAttribute(name), `${element.tagName.toLowerCase()}[${name}]`);
      }
    }
    expect(untranslated).toEqual([]);
    expect(root.querySelector('.chat-composer__context-text')?.textContent).toBe('«Respondendo a @Bruno»: oi');
    expect(seen.filter(text => !catalog.has(text))).toEqual([]);
  });
});
