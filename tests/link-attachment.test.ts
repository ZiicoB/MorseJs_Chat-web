import { afterEach, describe, expect, it, vi } from 'vitest';
import { inspectLink, kindFromName, linkHost, linkName } from '../src/linkAttachment';
import type { ComposerAttachment } from '../src/types';
import { buttonByLabel, caretAtEnd, mount } from './helpers';

afterEach(() => {
  document.body.replaceChildren();
});

const linked = (changes: Partial<ComposerAttachment> = {}): ComposerAttachment => ({
  id: 'l1', name: 'foto.png', size: 0, phase: 'ready', canSpoil: true,
  kind: 'image', previewUrl: 'https://cdn.exemplo.com/foto.png', url: 'https://cdn.exemplo.com/foto.png', ...changes,
});

function openLinkDialog(root: HTMLElement): { dialog: HTMLDialogElement; url: HTMLInputElement; name: HTMLInputElement; form: HTMLFormElement } {
  buttonByLabel(root, 'Anexar por link').click();
  const dialog = [...root.querySelectorAll('dialog')].find(node => node.textContent.includes('Anexar por link'));
  const url = dialog?.querySelector<HTMLInputElement>('input[type="url"]');
  const name = dialog?.querySelectorAll<HTMLInputElement>('input')[1];
  const form = dialog?.querySelector('form');
  if (!dialog || !url || !name || !form) throw new Error('janela de link não encontrada');
  return { dialog, url, name, form };
}

describe('anexar por link', () => {
  it('com onAttachLink, o link vira anexo e o texto da mensagem não muda', () => {
    const onAttachLink = vi.fn();
    const { composer, editor, root } = mount({ onAttachLink });
    composer.setValue('Olha isso');
    caretAtEnd(editor);
    const { dialog, url, name, form } = openLinkDialog(root);
    expect(dialog.textContent).toContain('Endereço da imagem, vídeo ou arquivo (HTTP ou HTTPS)');
    expect(dialog.textContent).toContain('Nome (opcional)');
    expect(buttonByLabel(root, 'Anexar').type).toBe('submit');

    url.value = 'ftp://exemplo.com/a.png';
    form.requestSubmit();
    expect(onAttachLink).not.toHaveBeenCalled();
    expect(dialog.textContent).toContain('Por enquanto só aceitamos links HTTP/HTTPS.');

    url.value = 'https://cdn.exemplo.com/fotos/praia%20azul.jpg?w=800';
    form.requestSubmit();
    expect(onAttachLink).toHaveBeenCalledWith({ url: 'https://cdn.exemplo.com/fotos/praia%20azul.jpg?w=800', name: 'praia azul.jpg' });
    expect(composer.getValue()).toBe('Olha isso');
    expect(editor.querySelector('a')).toBeNull();

    openLinkDialog(root);
    url.value = 'https://exemplo.com/video';
    name.value = '  Trailer  ';
    form.requestSubmit();
    expect(onAttachLink).toHaveBeenLastCalledWith({ url: 'https://exemplo.com/video', name: 'Trailer' });
  });

  it('a prévia mostra a imagem, o vídeo (com o selo de play) ou o arquivo, com o domínio no lugar do tamanho', () => {
    const { composer, root } = mount({ onAttachLink: vi.fn(), onRemoveAttachment: vi.fn(), onEditedImage: vi.fn() });
    composer.setAttachments([
      linked(),
      linked({ id: 'l2', name: 'trailer', kind: 'video', previewUrl: 'https://videos.exemplo.com/t', url: 'https://videos.exemplo.com/t' }),
      linked({ id: 'l3', name: 'manual.pdf', kind: 'file', previewUrl: undefined, url: 'https://docs.exemplo.com/manual.pdf' }),
    ]);
    const cards = [...root.querySelectorAll('.chat-composer__attachment')];
    expect(cards[0]?.querySelector('img')?.getAttribute('src')).toBe('https://cdn.exemplo.com/foto.png');
    expect(cards[0]?.textContent).toContain('cdn.exemplo.com');
    const video = cards[1]?.querySelector('video');
    expect(video?.getAttribute('src')).toBe('https://videos.exemplo.com/t');
    expect(video?.muted).toBe(true);
    expect(cards[1]?.querySelector('.chat-composer__attachment-play')).not.toBeNull();
    expect(cards[2]?.querySelector('.chat-composer__file-icon')?.textContent).toBe('PDF');
    expect(cards[2]?.textContent).toContain('docs.exemplo.com');
    // A imagem por link também pode ser marcada (o editor pede permissão CORS ao site).
    expect(root.querySelector('[aria-label="Marcar imagem foto.png"]')).not.toBeNull();
    expect(root.querySelector('[aria-label^="Visualizar"]')).toBeNull();
  });

  it('o aviso dos anexos também cobre o vídeo', () => {
    const { composer, root } = mount({ onAttachLink: vi.fn(), onAttachmentSpoilerChange: vi.fn() });
    composer.setAttachments([linked({ kind: 'video', name: 'clipe.mp4', previewUrl: 'https://v.exemplo.com/clipe.mp4', spoiler: 'sensivel' })]);
    expect(root.querySelector('.chat-composer__attachment--spoiler video')).not.toBeNull();
    expect(root.querySelector('.chat-composer__attachment-veil')).not.toBeNull();
  });

  it('sem onAttachLink, o link continua entrando no texto', () => {
    const { composer, editor, root } = mount();
    caretAtEnd(editor);
    const { dialog, url, form } = openLinkDialog(root);
    expect(dialog.textContent).toContain('Texto do link (opcional)');
    url.value = 'https://exemplo.com/sala';
    form.requestSubmit();
    expect(editor.querySelector('a')?.getAttribute('href')).toBe('https://exemplo.com/sala');
    expect(composer.getValue()).toBe('https://exemplo.com/sala ');
  });
});

describe('ajudantes do anexo por link', () => {
  it('nome, domínio e tipo pela extensão', () => {
    expect(linkName('https://exemplo.com/a/b/relatorio%202026.pdf?x=1')).toBe('relatorio 2026.pdf');
    expect(linkName('https://exemplo.com/')).toBe('exemplo.com');
    expect(linkHost('https://www.exemplo.com/x')).toBe('www.exemplo.com');
    expect(kindFromName('foto.JPG')).toBe('image');
    expect(kindFromName('https://x.com/v.webm?t=3')).toBe('video');
    expect(kindFromName('planilha.xlsx')).toBeNull();
  });

  it('inspectLink: abre como imagem, como vídeo ou fica como arquivo', async () => {
    const source = vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement, value: string) {
      setTimeout(() => { if (value.includes('imagem')) this.onload?.(new Event('load')); else this.onerror?.(new Event('error')); }, 0);
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(640);
    const videoSource = vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLMediaElement, value: string) {
      setTimeout(() => { if (value.includes('video')) this.onloadedmetadata?.(new Event('loadedmetadata')); else this.onerror?.(new Event('error')); }, 0);
    });
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280);

    await expect(inspectLink('https://exemplo.com/imagem')).resolves.toBe('image');
    await expect(inspectLink('https://exemplo.com/video')).resolves.toBe('video');
    await expect(inspectLink('https://exemplo.com/site')).resolves.toBe('file');
    expect(source).toHaveBeenCalled();
    expect(videoSource).toHaveBeenCalled();
  });

  it('inspectLink: sem resposta, desiste no tempo limite e fica como arquivo', async () => {
    await expect(inspectLink('https://exemplo.com/lento', { timeout: 5 })).resolves.toBe('file');
  });
});
