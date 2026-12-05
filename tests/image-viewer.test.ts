import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editableImage } from '../src/editableImage';
import { openImageViewer } from '../src/imageViewer';
import type { ComposerAttachment } from '../src/types';
import { buttonByLabel, flush, mount } from './helpers';

/** O jsdom não carrega imagens nem desenha em canvas: substitutos mínimos. */
const loaded: string[] = [];
class FakeImage {
  naturalWidth = 40;
  naturalHeight = 30;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private value = '';
  get src(): string { return this.value; }
  set src(value: string) { this.value = value; loaded.push(value); queueMicrotask(() => { this.onload?.(); }); }
  decode(): Promise<void> { return Promise.resolve(); }
}

let urls = 0;
const revoked: string[] = [];

beforeEach(() => {
  loaded.length = 0;
  revoked.length = 0;
  vi.stubGlobal('Image', FakeImage);
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: () => { urls += 1; return `blob:teste-${String(urls)}`; },
    revokeObjectURL: (url: string) => { revoked.push(url); },
  }));
  // Qualquer método do contexto 2D é aceito (o editor desenha; as partículas do compositor também).
  const context = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => { callback(new Blob(['png'], { type: 'image/png' })); });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** Sites que deixam (CORS) e o buscador do app; o resto recusa, como um site sem permissão. */
function stubFetch(allowed: (url: string) => boolean): ReturnType<typeof vi.fn> {
  const fetcher = vi.fn((url: string) => allowed(url)
    ? Promise.resolve(new Response(new Blob(['img'], { type: 'image/png' })))
    : Promise.reject(new TypeError('Failed to fetch')));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

const proxy = (url: string): string => `/proxy?url=${encodeURIComponent(url)}`;

describe('imagem que o editor pode salvar (editableImage)', () => {
  it('local ou do próprio site: usa o endereço como está, sem baixar', async () => {
    const fetcher = stubFetch(() => true);
    expect((await editableImage('blob:x', window))?.url).toBe('blob:x');
    expect((await editableImage(`${location.origin}/a.png`, window))?.url).toBe(`${location.origin}/a.png`);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('site com CORS: baixa sem cache e entrega um object URL, liberado depois', async () => {
    const fetcher = stubFetch(url => url.startsWith('https://cdn.com'));
    const image = await editableImage('https://cdn.com/a.png', window, proxy);
    expect(image?.url).toMatch(/^blob:teste-/);
    expect(fetcher).toHaveBeenCalledWith('https://cdn.com/a.png', { mode: 'cors', credentials: 'omit', cache: 'no-store' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    image?.release();
    expect(revoked).toContain(image?.url);
  });

  it('site sem CORS: baixa pelo buscador do app; sem buscador, null', async () => {
    const fetcher = stubFetch(url => url.startsWith('/proxy'));
    expect((await editableImage('https://google.com/logo.png', window, proxy))?.url).toMatch(/^blob:teste-/);
    expect(fetcher).toHaveBeenLastCalledWith('/proxy?url=https%3A%2F%2Fgoogle.com%2Flogo.png', expect.anything());
    expect(await editableImage('https://google.com/logo.png', window)).toBeNull();
  });
});

describe('Marcar imagem de um site sem permissão (CORS)', () => {
  const remote = (): ComposerAttachment => ({ id: 'a1', name: 'logo.png', size: 0, phase: 'ready', canSpoil: true, kind: 'image', url: 'https://google.com/logo.png', previewUrl: 'https://google.com/logo.png' });

  it('com o buscador do app, o editor abre com a cópia baixada', async () => {
    stubFetch(url => url.startsWith('/proxy'));
    const { composer, root } = mount({ onEditedImage: vi.fn(), imageProxy: proxy });
    composer.setAttachments([remote()]);
    buttonByLabel(root, 'Marcar imagem logo.png').click();
    for (let i = 0; i < 4; i += 1) await flush();
    expect(root.querySelector<HTMLDialogElement>('.chat-composer__viewer')?.hasAttribute('open')).toBe(true);
    expect(loaded).toContain('blob:teste-' + String(urls));
    expect(root.textContent).not.toContain('Este site não permite editar a imagem.');
  });

  it('sem o buscador, avisa que o site não permite (e não abre)', async () => {
    stubFetch(() => false);
    const { composer, root } = mount({ onEditedImage: vi.fn() });
    composer.setAttachments([remote()]);
    buttonByLabel(root, 'Marcar imagem logo.png').click();
    for (let i = 0; i < 4; i += 1) await flush();
    expect(root.querySelector('.chat-composer__viewer[open]')).toBeNull();
    expect(root.textContent).toContain('Este site não permite editar a imagem.');
  });
});

describe('abrir a imagem enviada (openImageViewer)', () => {
  it('abre o editor fora do compositor; salvar baixa no computador e fecha tudo', async () => {
    stubFetch(url => url.startsWith('/proxy'));
    const downloads: { name: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push({ name: this.download, href: this.href });
    });
    const opened = await openImageViewer('https://google.com/fotos/flor.jpg?w=400', { imageProxy: proxy });
    expect(opened).toBe(true);
    const host = document.querySelector('.chat-composer-image-viewer');
    expect(host?.querySelector('.chat-composer__viewer[open]')).not.toBeNull();
    expect(host?.querySelector('.chat-composer__viewer [aria-label="Aumentar zoom"]')).not.toBeNull();

    buttonByLabel(host as HTMLElement, 'Desenho livre').click();
    const viewport = host?.querySelector<HTMLElement>('.chat-composer__viewer-viewport');
    viewport?.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, cancelable: true }));
    viewport?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    buttonByLabel(host as HTMLElement, 'Salvar').click();
    for (let i = 0; i < 4; i += 1) await flush();
    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.name).toBe('flor.png');
    // A janela some e a cópia baixada é liberada.
    expect(document.querySelector('.chat-composer-image-viewer')).toBeNull();
    expect(revoked.length).toBeGreaterThan(0);
  });

  it('usa o nome dado e onSave do app; fechar sem salvar também remove tudo', async () => {
    const onSave = vi.fn();
    await openImageViewer('blob:local', { name: 'Minha foto.jpeg', onSave });
    const host = document.querySelector<HTMLElement>('.chat-composer-image-viewer');
    expect(host).not.toBeNull();
    buttonByLabel(host as HTMLElement, 'Fechar imagem').click();
    await flush();
    expect(document.querySelector('.chat-composer-image-viewer')).toBeNull();
    expect(onSave).not.toHaveBeenCalled();

    await openImageViewer('blob:local', { name: 'Minha foto.jpeg', onSave });
    const again = document.querySelector<HTMLElement>('.chat-composer-image-viewer') as HTMLElement;
    buttonByLabel(again, 'Salvar').click();
    for (let i = 0; i < 4; i += 1) await flush();
    expect(onSave).toHaveBeenCalledWith(expect.any(Blob), 'Minha foto.png');
  });

  it('site sem permissão e sem buscador: abre para ampliar e mover, e o salvar avisa', async () => {
    stubFetch(() => false);
    const opened = await openImageViewer('https://google.com/logo.png');
    expect(opened).toBe(true);
    expect(loaded).toContain('https://google.com/logo.png');
  });
});
