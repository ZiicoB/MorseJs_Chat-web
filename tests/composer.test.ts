import { afterEach, describe, expect, it, vi } from 'vitest';
import { RICH_PREFIX } from '../src/format/message';
import type { ComposerAttachment } from '../src/types';
import { buttonByLabel, caretAtEnd, flush, key, mount, selectText, type } from './helpers';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

const attachment = (changes: Partial<ComposerAttachment> = {}): ComposerAttachment => ({
  id: 'a1', name: 'foto.png', size: 2048, phase: 'ready', canSpoil: true, ...changes,
});

describe('teclas', () => {
  it('Enter envia o valor gravado e limpa a caixa depois de aceito', async () => {
    const onChange = vi.fn();
    const { composer, editor, onSubmit } = mount({ onChange });
    composer.setValue('Olá @[Ana](user:7)');
    caretAtEnd(editor);
    const event = key(editor, 'Enter');
    expect(event.defaultPrevented).toBe(true);
    await flush();
    expect(onSubmit).toHaveBeenCalledWith({ value: 'Olá @[Ana](user:7)', text: 'Olá @Ana', mentions: ['7'] });
    expect(composer.getValue()).toBe('');
    expect(editor.innerHTML).toBe('');
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('Shift+Enter quebra a linha sem enviar', () => {
    const { composer, editor, onSubmit } = mount();
    composer.setValue('abc');
    caretAtEnd(editor);
    key(editor, 'Enter', { shiftKey: true });
    type(editor, 'd');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(composer.getValue()).toBe('abc\nd');
  });

  it('dois Shift+Enter seguidos saem da citação', () => {
    const { composer, editor } = mount();
    composer.setValue(`${RICH_PREFIX}<blockquote>linha</blockquote>`);
    const text = editor.querySelector('blockquote')?.firstChild;
    if (!text) throw new Error('sem citação');
    caretAtEnd(text);
    key(editor, 'Enter', { shiftKey: true });
    key(editor, 'Enter', { shiftKey: true });
    type(editor, 'fora');
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<blockquote>linha</blockquote>fora`);
  });

  it('Shift+Enter uma vez continua dentro da citação', () => {
    const { composer, editor } = mount();
    composer.setValue(`${RICH_PREFIX}<blockquote>um</blockquote>`);
    const text = editor.querySelector('blockquote')?.firstChild;
    if (!text) throw new Error('sem citação');
    caretAtEnd(text);
    key(editor, 'Enter', { shiftKey: true });
    type(editor, 'dois');
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<blockquote>um<br>dois</blockquote>`);
  });

  it('Backspace numa linha citada vazia tira só essa linha da citação', () => {
    const { composer, editor } = mount();
    composer.setValue(`${RICH_PREFIX}<blockquote>um</blockquote>`);
    const text = editor.querySelector('blockquote')?.firstChild;
    if (!text) throw new Error('sem citação');
    caretAtEnd(text);
    key(editor, 'Enter', { shiftKey: true });
    const event = key(editor, 'Backspace');
    expect(event.defaultPrevented).toBe(true);
    type(editor, 'livre');
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<blockquote>um</blockquote>livre`);
  });

  it('com IME em composição, Enter não envia', async () => {
    const { composer, editor, onSubmit } = mount();
    composer.setValue('かな');
    caretAtEnd(editor);
    key(editor, 'Enter', { isComposing: true });
    key(editor, 'Process');
    await flush();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(composer.getValue()).toBe('かな');
  });
});

describe('envio', () => {
  it('envio rejeitado mantém o texto', async () => {
    const onSubmit = vi.fn(() => Promise.reject(new Error('falhou')));
    const { composer, editor } = mount({ onSubmit });
    composer.setValue(`${RICH_PREFIX}<strong>importante</strong>`);
    caretAtEnd(editor);
    key(editor, 'Enter');
    await flush();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<strong>importante</strong>`);
    expect(editor.getAttribute('contenteditable')).toBe('true');
  });

  it('envio aceito limpa sem herdar formatação', async () => {
    const { composer, editor } = mount();
    composer.setValue(`${RICH_PREFIX}<strong><span data-color="#e06464">x</span></strong>`);
    caretAtEnd(editor);
    key(editor, 'Enter');
    await flush();
    expect(editor.childNodes).toHaveLength(0);
    type(editor, 'nova');
    expect(composer.getValue()).toBe('nova');
  });

  it('bloqueia os controles durante o envio', async () => {
    let finish: () => void = () => undefined;
    const onSubmit = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const { composer, editor, root } = mount({ onSubmit });
    composer.setValue('oi');
    caretAtEnd(editor);
    key(editor, 'Enter');
    expect(root.getAttribute('aria-busy')).toBe('true');
    expect(editor.getAttribute('contenteditable')).toBe('false');
    expect(buttonByLabel(root, 'Negrito').disabled).toBe(true);
    key(editor, 'Enter');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    finish();
    await flush();
    expect(root.getAttribute('aria-busy')).toBe('false');
    expect(buttonByLabel(root, 'Negrito').disabled).toBe(false);
  });

  it.each(['analyzing', 'error'] as const)('bloqueia o envio com anexo em %s', async phase => {
    const { composer, editor, root, onSubmit } = mount();
    composer.setValue('legenda');
    composer.setAttachments([attachment({ phase, error: phase === 'error' ? 'Arquivo recusado.' : undefined })]);
    const send = buttonByLabel(root, 'Enviar mensagem');
    expect(send.disabled).toBe(true);
    caretAtEnd(editor);
    key(editor, 'Enter');
    await flush();
    expect(onSubmit).not.toHaveBeenCalled();
    composer.setAttachments([attachment()]);
    expect(send.disabled).toBe(false);
  });

  it('envia só anexos, com valor vazio', async () => {
    const { composer, root, onSubmit } = mount();
    composer.setAttachments([attachment()]);
    buttonByLabel(root, 'Enviar mensagem').click();
    await flush();
    expect(onSubmit).toHaveBeenCalledWith({ value: '', text: '', mentions: [] });
  });

  it('acima do limite mostra o erro e não envia', async () => {
    const { composer, editor, root, onSubmit } = mount({ maxLength: 10 });
    composer.setValue('👩‍👩‍👧 1234567');
    expect(composer.getLength()).toBe(9);
    const counter = root.querySelector('.chat-composer__counter');
    expect(counter?.hasAttribute('hidden')).toBe(false);
    composer.setValue('12345678901');
    caretAtEnd(editor);
    key(editor, 'Enter');
    await flush();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Mensagem maior do que o permitido (10 caracteres).');
    expect(counter?.classList.contains('chat-composer__counter--over')).toBe(true);
  });
});

describe('onTyping', () => {
  it('é chamado no máximo a cada 2,5 s', () => {
    vi.useFakeTimers();
    const onTyping = vi.fn();
    const { editor } = mount({ onTyping });
    caretAtEnd(editor);
    type(editor, 'abc');
    expect(onTyping).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    type(editor, 'd');
    expect(onTyping).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    type(editor, 'e');
    expect(onTyping).toHaveBeenCalledTimes(2);
  });
});

describe('formatação', () => {
  it('cor e "Restaurar cor padrão" (que remove o span)', () => {
    const { composer, editor, root } = mount();
    composer.setValue('vermelho');
    const text = editor.firstChild as Text;
    selectText(text, 0, 8);
    buttonByLabel(root, 'Vermelho').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<span data-color="#e06464">vermelho</span>`);
    const colored = editor.querySelector('[data-color]')?.firstChild as Text;
    selectText(colored, 0, 4);
    buttonByLabel(root, 'Restaurar cor padrão').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}verm<span data-color="#e06464">elho</span>`);
  });

  it('spoiler de texto com tipo', () => {
    const { composer, editor, root } = mount();
    composer.setValue('fim do filme');
    selectText(editor.firstChild as Text, 7, 12);
    buttonByLabel(root, 'Sensível').click();
    expect(composer.getValue()).toBe(`${RICH_PREFIX}fim do <span data-spoiler="true" data-spoiler-type="sensivel">filme</span>`);
  });

  it('código: com onRequestCode o app recebe a seleção e devolve por insertCode', () => {
    const onRequestCode = vi.fn();
    const { composer, editor, root } = mount({ onRequestCode });
    composer.setValue('x');
    selectText(editor.firstChild as Text, 0, 1);
    buttonByLabel(root, 'Inserir código').click();
    expect(onRequestCode).toHaveBeenCalledWith('x', null);
    composer.insertCode('```ts:vitesse-dark\nconst a = 1;\n```');
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<pre data-language="ts" data-theme="vitesse-dark"><code>const a = 1;</code></pre>`);
  });

  it('links digitados viram <a href> ao digitar espaço', () => {
    const { composer, editor } = mount();
    caretAtEnd(editor);
    type(editor, 'veja https://exemplo.com ');
    expect(editor.querySelector('a')?.getAttribute('href')).toBe('https://exemplo.com');
    type(editor, 'agora');
    expect(composer.getValue()).toBe('veja https://exemplo.com agora');
  });

  it('insertEmoji grava o texto de data-emoji', () => {
    const { composer, editor } = mount();
    composer.setValue('oi ');
    caretAtEnd(editor);
    composer.insertEmoji({ text: ':tottem:', imageUrl: 'https://cdn.exemplo/e.png', label: 'Tottem' });
    composer.insertEmoji({ text: '🎉' });
    expect(composer.getValue()).toBe('oi :tottem:🎉');
    expect(editor.querySelector('img')?.getAttribute('data-emoji')).toBe(':tottem:');
  });

  it('insertEmoji aceita imagem do próprio site e recusa protocolos perigosos', () => {
    const { composer, editor } = mount();
    caretAtEnd(editor);
    composer.insertEmoji({ text: ':local:', imageUrl: '/emojis/local.png' });
    composer.insertEmoji({ text: ':mau:', imageUrl: 'javascript:alert(1)' });
    expect(composer.getValue()).toBe(':local::mau:');
    expect([...editor.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual(['/emojis/local.png']);
  });

  it('colar só leva HTML limpo e ignora arquivos', () => {
    const { composer, editor } = mount();
    caretAtEnd(editor);
    // O jsdom não tem DataTransfer: um substituto com o que o compositor lê.
    const clipboard = (items: Record<string, string>, files: File[] = []): Pick<DataTransfer, 'files' | 'getData'> => ({
      files: files as unknown as FileList,
      getData: format => items[format] ?? '',
    });
    const paste = (data: Pick<DataTransfer, 'files' | 'getData'>): void => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: data });
      editor.dispatchEvent(event);
    };
    paste(clipboard({
      'text/html': '<p style="color:red" onclick="x()"><b>forte</b><script>alert(1)</script><img src=x></p>',
      'text/plain': 'forte',
    }));
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<strong>forte</strong>`);
    expect(editor.querySelector('script, img, [style], [onclick]')).toBeNull();

    paste(clipboard({}, [new File(['x'], 'a.txt', { type: 'text/plain' })]));
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<strong>forte</strong>`);
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });
});

describe('menções', () => {
  const options = [
    { id: 'r1', name: 'Moderação', kind: 'role' as const, color: '#e06464' },
    { id: 'u1', name: 'Ana Souza', username: 'ana', kind: 'user' as const },
    { id: 'u2', name: 'Bruno', username: 'bru', kind: 'user' as const },
  ];

  it('abre ao digitar "@" no começo, filtra e insere o selo com Enter', async () => {
    const { editor, root, onSubmit } = mount({ mentionOptions: options });
    caretAtEnd(editor);
    type(editor, '@an');
    const panel = root.querySelector<HTMLElement>('.chat-composer__mention-panel');
    expect(panel?.hidden).toBe(false);
    const names = [...root.querySelectorAll('.chat-composer__mention-name')].map(node => node.textContent);
    expect(names).toEqual(['Ana Souza']);
    key(editor, 'Enter');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(panel?.hidden).toBe(true);
    const selo = editor.querySelector('[data-mention-token]');
    expect(selo?.getAttribute('contenteditable')).toBe('false');
    expect(selo?.getAttribute('data-mention-token')).toBe('@[Ana Souza](user:u1)');
    caretAtEnd(editor);
    key(editor, 'Enter');
    await flush();
    expect(onSubmit).toHaveBeenCalledWith({ value: '@[Ana Souza](user:u1) ', text: '@Ana Souza ', mentions: ['u1'] });
  });

  it('pessoas antes de cargos; setas e Escape são do menu', () => {
    const { editor, root } = mount({ mentionOptions: options });
    caretAtEnd(editor);
    type(editor, '@');
    const names = [...root.querySelectorAll('.chat-composer__mention-name')].map(node => node.textContent);
    expect(names).toEqual(['Ana Souza', 'Bruno', 'Moderação']);
    key(editor, 'ArrowDown');
    expect(root.querySelectorAll('[role="option"]')[1]?.getAttribute('aria-selected')).toBe('true');
    const escape = key(editor, 'Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(root.querySelector<HTMLElement>('.chat-composer__mention-panel')?.hidden).toBe(true);
  });

  it('não abre em "email@site"', () => {
    const { editor, root } = mount({ mentionOptions: options });
    caretAtEnd(editor);
    type(editor, 'email@site');
    expect(root.querySelector<HTMLElement>('.chat-composer__mention-panel')?.hidden).toBe(true);
  });

  it('o botão @ abre com busca por usuário', () => {
    const { root } = mount({ mentionOptions: options });
    buttonByLabel(root, 'Mencionar alguém').click();
    const search = root.querySelector<HTMLInputElement>('.chat-composer__mention-panel input');
    if (!search) throw new Error('sem busca');
    search.value = 'bru';
    search.dispatchEvent(new Event('input'));
    expect([...root.querySelectorAll('.chat-composer__mention-name')].map(node => node.textContent)).toEqual(['Bruno']);
  });
});

describe('anexos, resposta e avisos', () => {
  it('desenha os cartões a partir do estado e repassa as ações, sem Visualizar', () => {
    const onRemoveAttachment = vi.fn();
    const onAttachmentSpoilerChange = vi.fn();
    const { composer, root } = mount({ onRemoveAttachment, onAttachmentSpoilerChange, onEditedImage: vi.fn() });
    composer.setAttachments([attachment({ phase: 'analyzing' }), attachment({ id: 'a2', name: 'doc.pdf', phase: 'error', error: 'Arquivo recusado.', canSpoil: false })]);
    expect(root.textContent).toContain('Analisando…');
    expect(root.textContent).toContain('Arquivo recusado.');
    expect(root.textContent).toContain('PDF');
    buttonByLabel(root, 'Remover doc.pdf').click();
    expect(onRemoveAttachment).toHaveBeenCalledWith('a2');
    buttonByLabel(root, 'Ocultar foto.png').click();
    buttonByLabel(root, '18+').click();
    expect(onAttachmentSpoilerChange).toHaveBeenCalledWith('a1', '18plus');
    // Não existe mais o grupo de aviso para todos os anexos.
    expect(root.querySelector('.chat-composer__attachment-spoiler')).toBeNull();
    expect(root.textContent).not.toContain('Aviso nos anexos');
    // Imagem, vídeo ou arquivo: nunca há botão Visualizar nem bloco para adicionar arquivos.
    composer.setAttachments([
      attachment({ previewUrl: 'blob:foto' }),
      attachment({ id: 'a3', name: 'video.mp4', previewUrl: 'blob:video' }),
      attachment({ id: 'a4', name: 'doc.pdf', canSpoil: false }),
    ]);
    expect(root.querySelector('[aria-label^="Visualizar"], [title="Visualizar"]')).toBeNull();
    expect(root.textContent).not.toContain('Adicionar arquivos');
    expect([...root.querySelectorAll('.chat-composer__attachment-tool')].map(node => node.getAttribute('title'))).toEqual(['Ocultar', 'Marcar imagem', 'Remover', 'Ocultar', 'Remover', 'Remover']);
  });

  it('faixas de resposta e edição com Cancelar', () => {
    const onCancelReply = vi.fn();
    const onCancelEditing = vi.fn();
    const { composer, root } = mount({ onCancelReply, onCancelEditing });
    composer.setReply({ authorName: 'Ana', content: 'texto original' });
    const bar = root.querySelector<HTMLElement>('.chat-composer__context');
    expect(bar?.textContent).toContain('Respondendo a @Ana: texto original');
    buttonByLabel(root, 'Cancelar resposta').click();
    expect(onCancelReply).toHaveBeenCalled();
    composer.setEditing('Editando mensagem');
    buttonByLabel(root, 'Cancelar edição').click();
    expect(onCancelEditing).toHaveBeenCalled();
    composer.setEditing(null);
    composer.setReply(null);
    expect(bar?.hidden).toBe(true);
  });

  it('erro e aviso neutro', () => {
    const { composer, root } = mount();
    composer.setFeedback('Você foi silenciado.');
    composer.setNotice('Modo lento: 5 s');
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Você foi silenciado.');
    expect(root.querySelector('[role="status"]')?.textContent).toBe('Modo lento: 5 s');
  });

  it('botões do app só aparecem com as funções; não existe botão de GIF', () => {
    const plain = mount();
    expect(plain.root.querySelector('[aria-label="Emojis e figurinhas"], [aria-label="Criar enquete"], [aria-label="Bloco retrátil"]')).toBeNull();
    const onRequestEmoji = vi.fn();
    const full = mount({ onRequestEmoji, onCreatePoll: vi.fn(), folds: true });
    expect(full.root.querySelector('[aria-label*="GIF"], [title*="GIF"]')).toBeNull();
    // O botão de emojis e figurinhas fica à direita do "Mencionar alguém" e só chama o app.
    const emoji = buttonByLabel(full.root, 'Emojis e figurinhas');
    expect(emoji.closest('.chat-composer__toolbar')).toBeNull();
    expect(emoji.previousElementSibling?.getAttribute('aria-label')).toBe('Mencionar alguém');
    expect(emoji.closest('.chat-composer__actions')).not.toBeNull();
    emoji.click();
    expect(onRequestEmoji).toHaveBeenCalledWith(emoji);
    expect(buttonByLabel(full.root, 'Bloco retrátil')).toBeTruthy();
  });

  it('o clipe só aceita links: abre "Anexar por link" e insere o link no texto', () => {
    const { composer, editor, root } = mount();
    caretAtEnd(editor);
    const clip = buttonByLabel(root, 'Anexar por link');
    expect(clip.closest('.chat-composer__row')).not.toBeNull();
    expect(root.querySelectorAll('.chat-composer__toolbar [aria-label="Anexar por link"]')).toHaveLength(0);
    expect(root.querySelector('input[type="file"]')).toBeNull();
    clip.click();
    const dialog = [...root.querySelectorAll('dialog')].find(node => node.open);
    const [url, label] = [...(dialog?.querySelectorAll('input') ?? [])];
    if (!dialog || !url || !label) throw new Error('janela de link não abriu');
    url.value = 'ftp://arquivo.zip';
    dialog.querySelector('form')?.requestSubmit();
    expect(dialog.textContent).toContain('Por enquanto só aceitamos links HTTP/HTTPS.');
    url.value = 'https://exemplo.com/video.mp4';
    label.value = 'vídeo';
    dialog.querySelector('form')?.requestSubmit();
    expect(dialog.open).toBe(false);
    // O espaço depois do link deixa o cursor pronto para continuar digitando.
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<a href="https://exemplo.com/video.mp4">vídeo</a> `);
  });

  it('soltar arquivos na caixa não anexa nada', () => {
    const { composer, editor } = mount();
    composer.setValue('oi');
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [new File(['x'], 'a.png')], getData: () => '' } });
    editor.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(composer.getValue()).toBe('oi');
  });
});

describe('instâncias', () => {
  it('duas instâncias na mesma página não interferem', async () => {
    const a = mount();
    const b = mount();
    const ids = [...document.querySelectorAll('[id]')].map(node => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    a.composer.setValue('canal');
    b.composer.setValue('membros');
    caretAtEnd(a.editor);
    key(a.editor, 'Enter');
    await flush();
    expect(a.onSubmit).toHaveBeenCalledTimes(1);
    expect(b.onSubmit).not.toHaveBeenCalled();
    expect(b.composer.getValue()).toBe('membros');
    buttonByLabel(b.root, 'Listas').click();
    expect(b.root.querySelector<HTMLElement>('.chat-composer__panel--lists')?.hidden).toBe(false);
    expect(a.root.querySelector<HTMLElement>('.chat-composer__panel--lists')?.hidden).toBe(true);
    expect(a.root.contains(document.getElementById(a.editor.id))).toBe(true);
  });

  it('painéis e diálogos ficam dentro da raiz', () => {
    const { host, root } = mount();
    expect([...document.body.children]).toEqual([host]);
    expect(root.querySelectorAll('dialog').length).toBeGreaterThan(0);
    expect(root.querySelector('.chat-composer__picker')).not.toBeNull();
  });
});

describe('destroy()', () => {
  it('remove ouvintes, painéis e a raiz', () => {
    const calls: { target: EventTarget; signal: AbortSignal | undefined }[] = [];
    // eslint-disable-next-line @typescript-eslint/unbound-method -- chamado com .call(this) logo abaixo
    const original = EventTarget.prototype.addEventListener;
    const spy = vi.spyOn(EventTarget.prototype, 'addEventListener').mockImplementation(function (this: EventTarget, type, listener, options) {
      calls.push({ target: this, signal: typeof options === 'object' ? options.signal : undefined });
      original.call(this, type, listener, options);
    });
    const { composer, host } = mount({ onRequestEmoji: vi.fn(), folds: true, mentionOptions: [] });
    spy.mockRestore();
    expect(calls.length).toBeGreaterThan(20);
    const withoutSignal = calls.filter(call => !call.signal);
    expect(withoutSignal).toEqual([]);
    expect(calls.some(call => call.target === document)).toBe(true);
    composer.destroy();
    expect(calls.every(call => call.signal?.aborted)).toBe(true);
    expect(host.childNodes).toHaveLength(0);
    expect(document.querySelector('.chat-composer, .chat-composer__picker, dialog')).toBeNull();
    expect(() => { document.dispatchEvent(new Event('selectionchange')); }).not.toThrow();
  });
});

describe('editor de imagens', () => {
  it('salva o PNG marcado por onEditedImage e destroy() revoga os object URLs pendentes', async () => {
    // O jsdom não carrega imagens nem desenha em canvas: substitutos mínimos.
    let decodeResolve: () => void = () => undefined;
    class FakeImage {
      naturalWidth = 40;
      naturalHeight = 30;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private value = '';
      get src(): string { return this.value; }
      set src(value: string) { this.value = value; queueMicrotask(() => { this.onload?.(); }); }
      decode(): Promise<void> { return new Promise(resolve => { decodeResolve = resolve; }); }
    }
    vi.stubGlobal('Image', FakeImage);
    const created: string[] = [];
    const revoked: string[] = [];
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: () => { const url = `blob:teste-${created.length}`; created.push(url); return url; },
      revokeObjectURL: (url: string) => { revoked.push(url); },
    }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => undefined } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => { callback(new Blob(['png'], { type: 'image/png' })); });

    const onEditedImage = vi.fn();
    const { composer, root } = mount({ onEditedImage });
    composer.setAttachments([attachment({ previewUrl: 'blob:previa' })]);
    buttonByLabel(root, 'Marcar imagem foto.png').click();
    await flush();
    const dialog = root.querySelector('.chat-composer__viewer');
    expect(dialog).not.toBeNull();
    buttonByLabel(root, 'Desenho livre').click();
    const viewport = root.querySelector<HTMLElement>('.chat-composer__viewer-viewport');
    viewport?.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }));
    viewport?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    buttonByLabel(root, 'Salvar').click();
    await flush();
    expect(created).toHaveLength(1);
    decodeResolve();
    await flush();
    await flush();
    expect(onEditedImage).toHaveBeenCalledTimes(1);
    expect(onEditedImage.mock.calls[0]?.[0]).toBe('a1');
    expect(revoked).toEqual(created);

    // Um segundo salvamento interrompido por destroy(): o URL pendente é revogado.
    composer.setAttachments([attachment({ previewUrl: 'blob:previa' })]);
    buttonByLabel(root, 'Marcar imagem foto.png').click();
    await flush();
    buttonByLabel(root, 'Desenho livre').click();
    viewport?.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }));
    viewport?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    buttonByLabel(root, 'Salvar').click();
    await flush();
    expect(created).toHaveLength(2);
    composer.destroy();
    expect(revoked).toContain(created[1]);
    vi.unstubAllGlobals();
  });
});
