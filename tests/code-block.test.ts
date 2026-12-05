import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCodeMarkdown } from '../src/codeBlock';
import { RICH_PREFIX } from '../src/format/message';
import { buttonByLabel, caretAtEnd, flush, key, mount, selectText } from './helpers';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(document, 'execCommand');
  Reflect.deleteProperty(document, 'queryCommandState');
});

function openDialog(root: HTMLElement): { dialog: HTMLDialogElement; language: HTMLSelectElement; theme: HTMLSelectElement; code: HTMLTextAreaElement; confirm: HTMLButtonElement } {
  buttonByLabel(root, 'Inserir código').click();
  const dialog = root.querySelector<HTMLDialogElement>('.chat-composer__code-dialog');
  const [language, theme] = dialog ? [...dialog.querySelectorAll('select')] : [];
  const code = dialog?.querySelector('textarea');
  const confirm = dialog?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!dialog || !language || !theme || !code || !confirm) throw new Error('janela de código incompleta');
  return { dialog, language, theme, code, confirm };
}

function write(code: HTMLTextAreaElement, text: string): void {
  code.value = text;
  code.dispatchEvent(new Event('input', { bubbles: true }));
}

function press(target: HTMLElement, keyName: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true, ...init }));
}

function card(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('[data-code-card]');
  if (!found) throw new Error('bloco de código não encontrado');
  return found;
}

function action(root: HTMLElement, name: 'edit' | 'copy' | 'delete'): HTMLButtonElement {
  const found = card(root).querySelector<HTMLButtonElement>(`[data-code-action="${name}"]`);
  if (!found) throw new Error(`botão ${name} não encontrado`);
  return found;
}

describe('janela "Inserir Bloco de Código"', () => {
  it('pede linguagem, tema e código, e só insere com código', () => {
    const { composer, editor, root } = mount();
    caretAtEnd(editor);
    const { dialog, language, theme, code, confirm } = openDialog(root);
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2')?.textContent).toBe('Inserir Bloco de Código');
    expect([...language.options].map(option => option.value)).toEqual([
      'text', 'javascript', 'typescript', 'html', 'css', 'json', 'python', 'sql',
      'csharp', 'java', 'cpp', 'rust', 'go', 'markdown', 'bash',
    ]);
    expect([...theme.options].map(option => option.textContent)).toEqual(['Vitesse Dark', 'One Dark Pro']);
    expect(language.value).toBe('javascript');
    expect(theme.value).toBe('vitesse-dark');
    expect(code.placeholder).toBe('Cole ou digite seu código aqui...');
    expect(code.getAttribute('spellcheck')).toBe('false');
    expect(confirm.disabled).toBe(true);

    write(code, '   \n  ');
    expect(confirm.disabled).toBe(true);

    language.value = 'python';
    theme.value = 'one-dark-pro';
    write(code, '\r\n  print(1)\r\n\r\n');
    expect(confirm.disabled).toBe(false);
    press(code, 'Enter', { ctrlKey: true });

    expect(dialog.open).toBe(false);
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<pre data-language="python" data-theme="one-dark-pro"><code>print(1)</code></pre>`);
    expect(card(root).querySelector('.chat-composer__code-language')?.textContent).toBe('Linguagem: Python');
    expect(card(root).getAttribute('aria-label')).toBe('Bloco de código Python');
    expect(card(root).getAttribute('contenteditable')).toBe('false');
  });

  it('o texto selecionado vem no campo de código', () => {
    const { composer, editor, root } = mount();
    composer.setValue('const x = 1;');
    selectText(editor.firstChild as Text, 0, 12);
    const { code, confirm } = openDialog(root);
    expect(code.value).toBe('const x = 1;');
    expect(confirm.disabled).toBe(false);
  });

  it('Tab escreve recuo; Esc e o X fecham sem inserir', () => {
    const { composer, editor, root } = mount();
    caretAtEnd(editor);
    const { dialog, code } = openDialog(root);
    write(code, 'a');
    code.setSelectionRange(1, 1);
    press(code, 'Tab');
    expect(code.value).toBe('a  ');
    press(code, 'Tab', { shiftKey: true });
    expect(code.value).toBe('a  ');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog.open).toBe(false);

    openDialog(root);
    dialog.querySelector<HTMLButtonElement>('.chat-composer__code-close')?.click();
    expect(dialog.open).toBe(false);
    expect(root.querySelector('[data-code-card]')).toBeNull();
    expect(composer.getValue()).toBe('');
  });

  it('Editar reabre com a linguagem e o tema do bloco; o bloco seguinte lembra a última escolha', () => {
    const { composer, editor, root } = mount();
    composer.setValue(`${RICH_PREFIX}<pre data-language="ts" data-theme="one-dark-pro"><code>const a = 1;</code></pre>`);
    action(root, 'edit').click();
    const dialog = root.querySelector<HTMLDialogElement>('.chat-composer__code-dialog');
    const [language, theme] = dialog ? [...dialog.querySelectorAll('select')] : [];
    const code = dialog?.querySelector('textarea');
    if (!dialog || !language || !theme || !code) throw new Error('janela incompleta');
    expect(dialog.open).toBe(true);
    expect(language.value).toBe('typescript');
    expect(theme.value).toBe('one-dark-pro');
    expect(code.value).toBe('const a = 1;');
    write(code, 'const a = 2;');
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(root.querySelectorAll('[data-code-card]')).toHaveLength(1);
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<pre data-language="typescript" data-theme="one-dark-pro"><code>const a = 2;</code></pre>`);

    caretAtEnd(editor);
    const next = openDialog(root);
    expect(next.language.value).toBe('typescript');
    expect(next.theme.value).toBe('one-dark-pro');
  });

  it('linguagem fora da lista entra como opção extra, para não ser trocada', () => {
    const { composer, root } = mount();
    composer.setValue(`${RICH_PREFIX}<pre data-language="kotlin"><code>val a = 1</code></pre>`);
    expect(card(root).querySelector('strong')?.textContent).toBe('KOTLIN');
    action(root, 'edit').click();
    const language = root.querySelector<HTMLSelectElement>('.chat-composer__code-dialog select');
    expect(language?.value).toBe('kotlin');
    expect(language?.selectedOptions[0]?.textContent).toBe('KOTLIN');
  });

  it('com onRequestCode, Editar manda o código, a linguagem e o tema; insertCode troca o bloco', () => {
    const onRequestCode = vi.fn();
    const { composer, root } = mount({ onRequestCode });
    composer.setValue(`${RICH_PREFIX}antes<pre data-language="go"><code>x</code></pre>`);
    action(root, 'edit').click();
    expect(onRequestCode).toHaveBeenCalledWith('x', { language: 'go', theme: 'vitesse-dark' });
    expect(root.querySelector<HTMLDialogElement>('.chat-composer__code-dialog')?.open).toBe(false);
    composer.insertCode('```rust:one-dark-pro\nfn main() {}\n```');
    expect(composer.getValue()).toBe(`${RICH_PREFIX}antes<pre data-language="rust" data-theme="one-dark-pro"><code>fn main() {}</code></pre>`);

    // Depois de cancelCode, o próximo insertCode cria um bloco novo.
    action(root, 'edit').click();
    composer.cancelCode();
    composer.insertCode('```text\ny\n```');
    expect(root.querySelectorAll('[data-code-card]')).toHaveLength(2);
  });
});

describe('bloco de código', () => {
  it('mostra o código realçado pelo Shiki sem mudar o que é gravado', async () => {
    const { composer, root } = mount();
    const stored = `${RICH_PREFIX}<pre data-language="javascript" data-theme="vitesse-dark"><code>const a = 1 &lt; 2 &amp;&amp; b;</code></pre>`;
    composer.setValue(stored);
    const block = card(root);
    const source = block.querySelector<HTMLElement>(':scope > pre');
    const view = block.querySelector<HTMLElement>('.chat-composer__code-view');
    // Antes do realce: o código puro, nunca em branco.
    expect(source?.hidden).toBe(false);
    expect(view?.hidden).toBe(true);
    await vi.waitFor(() => { expect(view?.querySelector('pre.shiki span[style]')).not.toBeNull(); }, { timeout: 10_000 });
    expect(source?.hidden).toBe(true);
    expect(view?.hidden).toBe(false);
    expect(view?.textContent).toBe('const a = 1 < 2 && b;');
    expect(composer.getValue()).toBe(stored);
  });

  it('texto puro e linguagem fora da lista ficam sem cores, com o código escapado', async () => {
    const { composer, root } = mount();
    composer.setValue(`${RICH_PREFIX}<pre data-language="text"><code>&lt;b&gt;oi&lt;/b&gt;</code></pre>`);
    const view = card(root).querySelector<HTMLElement>('.chat-composer__code-view');
    await vi.waitFor(() => { expect(view?.hidden).toBe(false); });
    expect(view?.innerHTML).toBe('<pre class="shiki vitesse-dark"><code>&lt;b&gt;oi&lt;/b&gt;</code></pre>');
    expect(view?.querySelector('b')).toBeNull();
  });

  it('Copiar troca para "Copiado!" por 2 segundos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { composer, root } = mount();
    composer.setValue(`${RICH_PREFIX}<pre data-language="text"><code>a &lt; b</code></pre>`);
    const copy = action(root, 'copy');
    expect(copy.textContent).toBe('Copiar');
    copy.click();
    // Sem vi.waitFor: com relógio falso, ele avança o tempo a cada tentativa.
    await flush();
    expect(copy.textContent).toBe('Copiado!');
    expect(writeText).toHaveBeenCalledWith('a < b');
    expect(copy.classList.contains('chat-composer__code-button--copied')).toBe(true);
    expect(root.querySelector('[aria-live="polite"][role="status"]')?.textContent).toBe('Código copiado.');
    vi.advanceTimersByTime(1999);
    expect(copy.textContent).toBe('Copiado!');
    vi.advanceTimersByTime(1);
    expect(copy.textContent).toBe('Copiar');
    expect(copy.classList.contains('chat-composer__code-button--copied')).toBe(false);
  });

  it('Copiar usa o plano B quando o navegador nega a área de transferência', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('negado')) }, configurable: true });
    let copiedText = '';
    const execCommand = vi.fn((command: string) => {
      const field = document.activeElement;
      if (command === 'copy' && field instanceof HTMLTextAreaElement) copiedText = field.value.slice(field.selectionStart, field.selectionEnd);
      return command === 'copy';
    });
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
    Object.defineProperty(document, 'queryCommandState', { value: () => false, configurable: true });
    const { composer, root } = mount();
    composer.setValue(`${RICH_PREFIX}<pre><code>linha 1\nlinha 2</code></pre>`);
    const copy = action(root, 'copy');
    copy.click();
    await vi.waitFor(() => { expect(copy.textContent).toBe('Copiado!'); });
    expect(execCommand).toHaveBeenCalledWith('copy', false, undefined);
    expect(copiedText).toBe('linha 1\nlinha 2');
    expect(root.querySelector('textarea.chat-composer__visually-hidden')).toBeNull();
  });

  it('se tudo falhar, avisa que a cópia foi bloqueada', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('negado')) }, configurable: true });
    Object.defineProperty(document, 'execCommand', { value: () => false, configurable: true });
    Object.defineProperty(document, 'queryCommandState', { value: () => false, configurable: true });
    const { composer, root } = mount();
    composer.setValue(`${RICH_PREFIX}<pre><code>x</code></pre>`);
    const copy = action(root, 'copy');
    copy.click();
    const announcer = root.querySelector('[aria-live="polite"][role="status"]');
    await vi.waitFor(() => { expect(announcer?.textContent).toBe('A cópia foi bloqueada pelo navegador. Use Ctrl+C ou Ctrl+X.'); });
    expect(copy.textContent).toBe('Copiar');
  });

  it('Remover tira o bloco e entra no desfazer/refazer', () => {
    const { composer, editor, root } = mount();
    const stored = `${RICH_PREFIX}antes<pre data-language="css"><code>a{}</code></pre>depois`;
    composer.setValue(stored);
    action(root, 'delete').click();
    expect(root.querySelector('[data-code-card]')).toBeNull();
    expect(composer.getValue()).toBe('antes\ndepois');
    key(editor, 'z', { ctrlKey: true });
    expect(composer.getValue()).toBe(stored);
    expect(root.querySelectorAll('[data-code-card]')).toHaveLength(1);
    key(editor, 'y', { ctrlKey: true });
    expect(composer.getValue()).toBe('antes\ndepois');
  });

  it('Enter num botão do bloco não envia a mensagem', async () => {
    const { composer, root, onSubmit } = mount();
    composer.setValue(`${RICH_PREFIX}<pre><code>x</code></pre>`);
    press(action(root, 'edit'), 'Enter');
    await flush();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('os textos da barra passam por translate', () => {
    const { composer, root } = mount({ translate: (text, params) => `«${params ? text.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name])) : text}»` });
    composer.setValue(`${RICH_PREFIX}<pre data-language="text"><code>x</code></pre>`);
    const bar = card(root).querySelector('.chat-composer__code-bar');
    expect(card(root).getAttribute('aria-label')).toBe('«Bloco de código «Texto Puro»»');
    expect(bar?.querySelector('.chat-composer__code-language')?.firstChild?.textContent).toBe('«Linguagem:» ');
    expect([...bar?.querySelectorAll('button') ?? []].map(node => node.textContent)).toEqual(['«Editar»', '«Copiar»', '«Remover»']);
    expect(action(root, 'copy').title).toBe('«Copiar código»');
  });

  it('a barra e o realce nunca são gravados, nem ao colar o HTML do editor', async () => {
    const { composer, editor, root } = mount();
    const stored = `${RICH_PREFIX}<pre data-language="typescript" data-theme="vitesse-dark"><code>let a = 1;</code></pre>`;
    composer.setValue(stored);
    await vi.waitFor(() => { expect(card(root).querySelector<HTMLElement>('.chat-composer__code-view')?.hidden).toBe(false); }, { timeout: 10_000 });
    const html = editor.innerHTML;
    expect(html).toContain('Linguagem:');
    const other = mount();
    other.composer.setValue(`${RICH_PREFIX}${html}`);
    expect(other.composer.getValue()).toBe(stored);
  });
});

describe('formato gravado do bloco de código', () => {
  it.each([
    `${RICH_PREFIX}<pre data-language="ts" data-theme="vitesse-dark"><code>const a = 1 &lt; 2 &amp;&amp; "b";\n  return &gt;</code></pre>`,
    `${RICH_PREFIX}texto<pre><code>sem linguagem</code></pre>depois`,
    `${RICH_PREFIX}<pre data-language="bash"><code>echo "a &amp; b"\n\n\tfim</code></pre>`,
    `${RICH_PREFIX}<strong>a</strong><pre data-language="json" data-theme="one-dark-pro"><code>{"a": 1}</code></pre><pre data-language="go"><code>x</code></pre>`,
  ])('ida e volta no compositor: %j', value => {
    const { composer } = mount();
    composer.setValue(value);
    expect(composer.getValue()).toBe(value);
    composer.setValue(composer.getValue());
    expect(composer.getValue()).toBe(value);
  });

  it('descarta data-language e data-theme inválidos ao abrir e ao gravar', () => {
    const { composer, root } = mount();
    composer.setValue(`${RICH_PREFIX}<pre data-language="ts&quot; onload=&quot;x" data-theme="<b>"><code>c</code></pre>`);
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<pre><code>c</code></pre>`);
    expect(card(root).querySelector('strong')?.textContent).toBe('Texto Puro');

    const source = card(root).querySelector('pre');
    source?.setAttribute('data-language', 'a b');
    source?.setAttribute('data-theme', 'x'.repeat(65));
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<pre><code>c</code></pre>`);
  });

  it('insertCode troca linguagem e tema inválidos por text e vitesse-dark', () => {
    expect(parseCodeMarkdown('```ja va:um tema\nx\n```')).toEqual({ language: 'text', theme: 'vitesse-dark', code: 'x' });
    expect(parseCodeMarkdown('```py\nprint(1)\n```')).toEqual({ language: 'py', theme: 'vitesse-dark', code: 'print(1)' });
    expect(parseCodeMarkdown('```\nsem cabeçalho\n```')).toEqual({ language: 'text', theme: 'vitesse-dark', code: 'sem cabeçalho' });
    const { composer } = mount();
    composer.insertCode('```c#"x:<b>\n1 < 2\n```');
    expect(composer.getValue()).toBe(`${RICH_PREFIX}<pre data-language="text" data-theme="vitesse-dark"><code>1 &lt; 2</code></pre>`);
  });
});
