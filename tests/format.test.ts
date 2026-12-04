import { describe, expect, it } from 'vitest';
import {
  RICH_PREFIX,
  MENTION_TOKEN_PATTERN,
  countGraphemes,
  normalizeHexColor,
  parseMessage,
  safeHref,
  sanitizeMessageHtml,
  serializeMessage,
  serializeMessageDetailed,
} from '../src/format/message';

function roundTrip(value: string, folds = false): string {
  const root = document.createElement('div');
  root.append(parseMessage(value, { folds, createFold: collapsed => {
    const fold = document.createElement('section');
    fold.dataset.fold = '';
    if (collapsed) fold.dataset.foldCollapsed = '';
    const title = document.createElement('div'); title.dataset.foldTitle = '';
    const body = document.createElement('div'); body.dataset.foldBody = '';
    fold.append(title, body);
    return { root: fold, title, body };
  } }).fragment);
  return serializeMessage(root, { folds });
}

function fromHtml(html: string): string {
  const root = document.createElement('div');
  root.innerHTML = html;
  return serializeMessage(root);
}

describe('ida e volta do formato', () => {
  const plain = [
    'Olá, mundo!',
    'linha 1\nlinha 2\n\nlinha 4',
    '  espaços   duplos e <tags> & "aspas"',
    'Oi @[Ana Souza](user:123) e @[Moderação](role:9f8e-77)',
    'veja https://exemplo.com/a?b=1&c=2. e (https://outro.dev/x)',
    'emoji composto 👩‍👩‍👧 e 🇧🇷',
  ];
  it.each(plain)('texto simples: %j', value => { expect(roundTrip(value)).toBe(value); });

  const rich = [
    '<strong>negrito</strong> <em>itálico</em> <u>sublinhado</u> <s>tachado</s>',
    '<strong><em>dois</em></strong> e <span data-color="#e06464">vermelho</span>',
    'antes <span data-spoiler="true" data-spoiler-type="18plus">oculto</span> depois',
    '<span data-spoiler="true" data-spoiler-type="sensivel">a</span><span data-spoiler="true" data-spoiler-type="spoiler">b</span>',
    '<pre data-language="ts" data-theme="vitesse-dark"><code>const a = 1 &lt; 2;\nreturn "x";</code></pre>',
    'texto<pre><code>sem linguagem</code></pre>depois',
    '<ul><li>um</li><li>dois</li></ul><ol><li>a</li><li><strong>b</strong></li></ol>',
    '<blockquote>linha 1<br>linha 2</blockquote>depois',
    '<strong>Oi @[Ana](user:1)</strong> <code>x &amp; y</code> <a href="https://a.com/p?q=1&amp;r=2">site</a>',
    'a<br><br>b<br><strong>c</strong>',
    '<span data-color="#4caf78"><strong>@[Equipe](role:42)</strong></span>',
  ];
  it.each(rich)('formatado: %j', html => {
    const value = RICH_PREFIX + html;
    expect(roundTrip(value)).toBe(value);
  });

  it('bloco retrátil só com a extensão ligada', () => {
    const value = `${RICH_PREFIX}<details data-fold open><summary>Título</summary><div>linha<br><strong>dois</strong></div></details>`;
    expect(roundTrip(value, true)).toBe(value);
    const closed = `${RICH_PREFIX}<details data-fold><summary>T</summary><div>x</div></details>`;
    expect(roundTrip(closed, true)).toBe(closed);
    expect(roundTrip(value, false)).toBe(`${RICH_PREFIX}Título<br>linha<br><strong>dois</strong>`);
  });

  it('links digitados que são a própria URL não forçam o formato formatado', () => {
    expect(fromHtml('veja <a href="https://x.com">https://x.com</a>')).toBe('veja https://x.com');
    expect(fromHtml('veja <a href="https://x.com">site</a>')).toBe(`${RICH_PREFIX}veja <a href="https://x.com">site</a>`);
  });

  it('menções viram selo também no formato formatado, mesmo com o padrão exportado já usado', () => {
    MENTION_TOKEN_PATTERN.test('@[Zé](user:9)');
    for (const value of [`${RICH_PREFIX}<strong>x</strong> Oi @[Ana](user:1).`, 'Oi @[Ana](user:1).']) {
      const root = document.createElement('div');
      root.append(parseMessage(value).fragment);
      const selo = root.querySelector('[data-mention-token]');
      expect(selo?.getAttribute('data-mention-token')).toBe('@[Ana](user:1)');
      expect(selo?.textContent).toBe('@Ana');
    }
    MENTION_TOKEN_PATTERN.lastIndex = 0;
  });

  it('ignora os marcadores de prévia de link e lê o spoiler dos anexos', () => {
    const parsed = parseMessage('::tottem-attachment-spoiler:sensivel::Oi::tottem-card:123e4567-e89b-12d3-a456-426614174000::');
    const root = document.createElement('div');
    root.append(parsed.fragment);
    expect(parsed.attachmentSpoiler).toBe('sensivel');
    expect(serializeMessage(root)).toBe('Oi');
  });
});

describe('serialização do DOM do navegador', () => {
  it('divs e parágrafos viram linhas com <br>, sem o <br> final', () => {
    expect(fromHtml('a<div>b</div><div><br></div><div>c</div>')).toBe('a\nb\n\nc');
    expect(fromHtml('<p>um</p><p><strong>dois</strong></p>')).toBe(`${RICH_PREFIX}um<br><strong>dois</strong>`);
    expect(fromHtml('texto<br><br>')).toBe('texto');
  });

  it('converte <b>, <i>, <strike> e <font color> do Chrome', () => {
    expect(fromHtml('<b>a</b><i>b</i><strike>c</strike>')).toBe(`${RICH_PREFIX}<strong>a</strong><em>b</em><s>c</s>`);
    expect(fromHtml('<font color="#E06464">x</font>')).toBe(`${RICH_PREFIX}<span data-color="#e06464">x</span>`);
    expect(fromHtml('<span style="color: rgb(82, 156, 202)">y</span>')).toBe(`${RICH_PREFIX}<span data-color="#529cca">y</span>`);
  });

  it('normaliza lista aninhada dentro de <div> (armadilha do Chrome)', () => {
    expect(fromHtml('a<div><ul><li>x</li></ul></div>b')).toBe(`${RICH_PREFIX}a<ul><li>x</li></ul>b`);
  });

  it('menções saem como token e entram em `mentions`', () => {
    const root = document.createElement('div');
    root.innerHTML = 'oi <span contenteditable="false" data-mention-token="@[Ana](user:7)">@Ana</span> e <span contenteditable="false" data-mention-token="@[Mods](role:3)">@Mods</span>';
    const result = serializeMessageDetailed(root);
    expect(result.value).toBe('oi @[Ana](user:7) e @[Mods](role:3)');
    expect(result.text).toBe('oi @Ana e @Mods');
    expect(result.mentions).toEqual(['7', '3']);
  });

  it('emojis do app gravam o texto de data-emoji', () => {
    expect(fromHtml('a <img data-emoji=":tottem:" src="https://cdn.exemplo/e.png" alt=""> b')).toBe('a :tottem: b');
  });
});

describe('lista de permissões', () => {
  it('descarta atributos, elementos perigosos e URLs inseguras', () => {
    const dirty = [
      '<strong onclick="alert(1)" style="color:red" class="x">a</strong>',
      '<script>alert(1)</script><style>*{}</style><iframe src="https://x"></iframe>',
      '<img src="x" onerror="alert(1)">',
      '<details open><summary>t</summary>corpo</details>',
      '<h1>Título</h1><table><tr><td>c1</td><td>c2</td></tr></table>',
      '<a href="javascript:alert(1)">js</a> <a href="https://user:senha@x.com">cred</a> <a href="mailto:a@b.c">mail</a>',
      '<span data-color="red">cor</span><span data-color="#12345">curta</span><span data-color="#ABCDEF">ok</span>',
      '<pre data-language="ts&quot; onload=&quot;x" data-theme="<b>"><code>c</code></pre>',
    ].join('');
    const clean = sanitizeMessageHtml(dirty);
    expect(clean).not.toMatch(/onclick|onerror|onload|style|class=|<script|<style|<iframe|<img|<details|<summary|<h1|<table|<td|javascript:|mailto:|user:senha|data-color="red"|#12345/i);
    expect(clean).toContain('<strong>a</strong>');
    expect(clean).toContain('<span data-color="#abcdef">ok</span>');
    expect(clean).toContain('<pre><code>c</code></pre>');
    expect(clean).toContain('Título');
    expect(clean).toContain('c1 c2');
    expect(clean).toContain('js');
  });

  it('ao colar, descarta as cores de estilo de outras páginas', () => {
    expect(sanitizeMessageHtml('<span style="color:#ff0000">x</span>', { styleColors: false })).toBe('x');
  });

  it('não grava <p>, style nem classes', () => {
    expect(fromHtml('<p class="a" style="font-weight:bold">x</p><p>y</p>')).toBe('x\ny');
  });
});

describe('utilitários', () => {
  it('safeHref aceita só http e https sem credenciais', () => {
    expect(safeHref('https://exemplo.com/a')).toBe('https://exemplo.com/a');
    expect(safeHref('ftp://x')).toBeNull();
    expect(safeHref('https://a:b@x.com')).toBeNull();
    expect(safeHref('/relativo')).toBeNull();
  });
  it('normalizeHexColor devolve #rrggbb minúsculo', () => {
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc');
    expect(normalizeHexColor('rgb(1, 2, 3)')).toBe('#010203');
    expect(normalizeHexColor('rgba(1, 2, 3, 0.5)')).toBeNull();
    expect(normalizeHexColor('var(--x)')).toBeNull();
  });
  it('conta grafemas', () => {
    expect(countGraphemes('👩‍👩‍👧🇧🇷a')).toBe(3);
  });
});
