import { afterEach, describe, expect, it, vi } from 'vitest';
import { filePreview, previewKind } from '../src/filePreview';
import { inspectLink, youtubeId, youtubeThumbnail } from '../src/linkAttachment';
import { createMediaSpoiler } from '../src/mediaSpoiler';
import type { ComposerAttachment } from '../src/types';
import { flush, mount } from './helpers';

const pdf = vi.hoisted(() => ({ render: vi.fn(), fail: false }));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(() => ({
    promise: pdf.fail ? Promise.reject(new Error('CORS')) : Promise.resolve({
      getPage: () => Promise.resolve({
        getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
        render: (params: unknown) => { pdf.render(params); return { promise: Promise.resolve() }; },
      }),
    }),
    destroy: () => Promise.resolve(),
  })),
}));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs', () => ({ WorkerMessageHandler: {} }));

afterEach(() => {
  document.body.replaceChildren();
  pdf.fail = false;
});

function stream(text: string): Response {
  return new Response(text, { status: 200 });
}

describe('mídia oculta nas mensagens (createMediaSpoiler)', () => {
  it('borra com o tipo numa caixa; o olho mostra e oculta de novo; o vídeo oculto não toca', () => {
    const frame = document.createElement('div');
    const video = document.createElement('video');
    video.controls = true;
    const pause = vi.spyOn(video, 'pause').mockImplementation(() => undefined);
    frame.append(video);
    document.body.append(frame);
    const spoiler = createMediaSpoiler(frame, '18plus');

    expect(frame.classList.contains('chat-composer-spoiler-media')).toBe(true);
    expect(frame.querySelector('.chat-composer__spoiler-label')?.textContent).toBe('18+');
    const eye = frame.querySelector<HTMLButtonElement>('.chat-composer-spoiler-media__eye');
    expect(eye?.getAttribute('aria-pressed')).toBe('false');
    expect(eye?.title).toBe('Mostrar conteúdo');
    expect(video.controls).toBe(false);
    expect(pause).toHaveBeenCalled();

    eye?.click();
    expect(spoiler.revealed).toBe(true);
    expect(frame.classList.contains('is-revealed')).toBe(true);
    expect(eye?.getAttribute('aria-pressed')).toBe('true');
    expect(eye?.title).toBe('Ocultar conteúdo');
    expect(video.controls).toBe(true);

    eye?.click();
    expect(frame.classList.contains('is-revealed')).toBe(false);
    expect(video.controls).toBe(false);
  });

  it('usa a tradução do app', () => {
    const frame = document.createElement('div');
    frame.append(document.createElement('img'));
    createMediaSpoiler(frame, 'sensivel', { translate: text => `[${text}]` });
    expect(frame.querySelector('.chat-composer__spoiler-label')?.textContent).toBe('[Sensível]');
    expect(frame.querySelector('button')?.getAttribute('aria-label')).toBe('[Mostrar conteúdo] ([Sensível])');
  });
});

describe('prévia de PDF e texto', () => {
  it('reconhece o tipo pelo nome ou pelo endereço', () => {
    expect(previewKind('manual.PDF')).toBe('pdf');
    expect(previewKind('arquivo', 'https://x.com/a/notas.md?raw=1')).toBe('text');
    expect(previewKind('planilha.xlsx')).toBeNull();
  });

  it('texto: as primeiras linhas, lidas só do começo do arquivo', async () => {
    const lines = Array.from({ length: 40 }, (_, index) => `linha ${String(index + 1)}`).join('\r\n');
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(stream(lines))));
    const result = await filePreview(document, 'https://x.com/a.txt', 'a.txt');
    expect(result).toEqual({ kind: 'text', text: Array.from({ length: 14 }, (_, index) => `linha ${String(index + 1)}`).join('\n') });
    vi.unstubAllGlobals();
  });

  it('texto binário ou sem permissão (CORS): sem prévia, e a falha não fica guardada', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(stream('abc\u0000def'))));
    expect(await filePreview(document, 'https://x.com/b.txt', 'b.txt')).toBeNull();
    const fetcher = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    vi.stubGlobal('fetch', fetcher);
    expect(await filePreview(document, 'https://x.com/c.txt', 'c.txt')).toBeNull();
    await flush();
    expect(await filePreview(document, 'https://x.com/c.txt', 'c.txt')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('PDF: desenha a primeira página com o pdf.js, carregado só agora', async () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAA');
    const result = await filePreview(document, 'https://x.com/manual.pdf', 'manual.pdf');
    expect(result).toEqual({ kind: 'image', url: 'data:image/png;base64,AAA' });
    expect(getContext).toHaveBeenCalledWith('2d');
    const params = pdf.render.mock.calls[0]?.[0] as { viewport: { width: number } } | undefined;
    expect(params?.viewport.width).toBe(320);
  });

  it('na bandeja, a prévia do texto troca o ícone; sem prévia, o ícone fica', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('ok') ? Promise.resolve(stream('olá\nmundo')) : Promise.reject(new TypeError('CORS'))));
    const { composer, root } = mount();
    const file = (id: string, url: string): ComposerAttachment => ({ id, name: url.split('/').pop() ?? id, size: 0, phase: 'ready', canSpoil: true, kind: 'file', url });
    composer.setAttachments([file('t1', 'https://x.com/ok.txt'), file('t2', 'https://x.com/bloqueado.txt')]);
    for (let i = 0; i < 5; i += 1) await flush();
    await new Promise(resolve => setTimeout(resolve, 0));
    const cards = root.querySelectorAll('.chat-composer__attachment');
    expect(cards[0]?.querySelector('.chat-composer__attachment-text')?.textContent).toBe('olá\nmundo');
    expect(cards[1]?.querySelector('.chat-composer__file-icon')?.textContent).toBe('TXT');
    vi.unstubAllGlobals();
  });
});

describe('YouTube', () => {
  it('reconhece os formatos de link e monta a miniatura', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://m.youtube.com/shorts/abcDEF12345')).toBe('abcDEF12345');
    expect(youtubeId('https://exemplo.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(youtubeThumbnail('abc123')).toBe('https://img.youtube.com/vi/abc123/hqdefault.jpg');
  });

  it('inspectLink: página do YouTube é vídeo; pdf e txt nem tentam abrir como mídia', async () => {
    const image = vi.spyOn(HTMLImageElement.prototype, 'src', 'set');
    await expect(inspectLink('https://youtu.be/dQw4w9WgXcQ')).resolves.toBe('video');
    await expect(inspectLink('https://x.com/manual.pdf')).resolves.toBe('file');
    await expect(inspectLink('https://x.com/notas.txt?dl=1')).resolves.toBe('file');
    expect(image).not.toHaveBeenCalled();
  });

  it('na bandeja, o vídeo do YouTube mostra a miniatura com o play', () => {
    const { composer, root } = mount();
    composer.setAttachments([{ id: 'y1', name: 'Clipe', size: 0, phase: 'ready', canSpoil: true, kind: 'video', url: 'https://youtu.be/dQw4w9WgXcQ', previewUrl: 'https://youtu.be/dQw4w9WgXcQ' }]);
    expect(root.querySelector('.chat-composer__attachment-preview img')?.getAttribute('src')).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(root.querySelector('.chat-composer__attachment-play')).not.toBeNull();
    expect(root.querySelector('.chat-composer__attachment-preview video')).toBeNull();
  });
});

describe('caixa de mensagem', () => {
  it('o botão Enviar existe (o CSS só o mostra no celular) e Enter continua enviando', async () => {
    const { composer, root, editor, onSubmit } = mount();
    expect(root.querySelector('.chat-composer__send')).not.toBeNull();
    composer.setValue('oi');
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await flush();
    expect(onSubmit).toHaveBeenCalled();
  });
});
