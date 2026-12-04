# Tarefa: tornar o MorseJs_Chat-web 100% compatível com o TottemCamp

Responda sempre em português do Brasil, com acentos. Todos os textos de interface também ficam em português do Brasil.

## Contexto

**Este repositório** é o https://github.com/ZiicoB/MorseJs_Chat-web. Hoje ele é uma página HTML independente, em JavaScript puro e sem tipos, sem build:
- `dist/chat.js`: edição, seleção, anexos, rascunho, prévia e a API `window.chatComposer`.
- `dist/message-list.js` e `dist/messages.css`: histórico de mensagens e agrupamento.
- `dist/image-viewer.js` e `dist/image-viewer.css`: editor de imagens com marcações, em `window.chatImageEditor`.
- `dist/color-picker.js` e `dist/color-picker.css`: seletor de cor, em `window.colorPicker`.
- `dist/chat.css` e `dist/index.html`.
- `server.mjs` e `tests/`.

**O destino** é o TottemCamp: React 19, TypeScript no modo mais rigoroso, Vite, testes com Vitest + jsdom, ESLint e Stylelint. No TottemCamp, esta caixa de digitação substitui a atual nas quatro telas que têm chat:
- canal de texto do servidor;
- conversa privada (DM);
- painel de membros;
- tópicos do fórum.

**A janela de emojis, figurinhas e GIFs do TottemCamp continua sendo a do TottemCamp.** O compositor só tem um botão que pede ao app para abri-la.

**Este repositório passa a ser a fonte.** O TottemCamp deve poder importar o compositor direto, sem reescrever nada a cada versão.

Antes de mudar qualquer coisa, leia todo o código atual. Depois apresente o plano e espere a minha aprovação.

## Resultado esperado

Uma biblioteca em TypeScript só do **compositor**, mais uma página de demonstração que continua funcionando sozinha:

```
src/
  index.ts              exporta createChatComposer, os tipos, o formato e MESSAGES
  core.ts               utilitários, seleção, histórico (desfazer/refazer)
  composer.ts           monta a caixa, a barra e os painéis, e liga os módulos
  formatting.ts         negrito, itálico, sublinhado, tachado, listas, citação, código, cor
  mentions.ts           menu de menções (@)
  attachments.ts        cartões de anexo desenhados a partir do estado que o app manda
  colorPicker.ts  imageEditor.ts  icons.ts
  format/message.ts     serializar e ler (lista de permissões)
  react/ChatComposer.tsx   camada React (exportada à parte)
  styles/composer.css
demo/
  index.html  demo.ts   página independente: tema, histórico de exemplo,
                        envio local, rascunho, membros de exemplo
  message-list.ts  messages.css   o histórico atual, só para a demonstração
tests/
package.json  tsconfig.json  eslint.config.js  vitest.config.ts  README.md
```

- **Build:** ESM + arquivos `.d.ts`, com `vite build --lib` ou `tsup`.
- **`exports` no `package.json`:** `"."` (biblioteca, sem React), `"./react"` (componente) e `"./styles.css"`.
- **React:** fica em `peerDependencies` como opcional (`^19`). A biblioteca principal não depende dele.
- **O histórico de mensagens** (`message-list.js`, agrupamento e reações) **não entra na biblioteca.** O TottemCamp já tem a lista dele (virtualizada, com respostas, reações e anexos moderados). O histórico vai para `demo/`, convertido para TypeScript, e os testes de agrupamento continuam lá.

## 1. Linguagem e configuração

Use TypeScript com exatamente estas opções, que são as do TottemCamp:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true
  }
}
```

Regras de código:
- Nada de `any`, `@ts-ignore` ou `@ts-expect-error`.
- Só `import`/`export`. Nenhuma variável em `window` (`window.chatComposer`, `window.chatImageEditor`, `window.colorPicker`).
- **Nenhum ID fixo no documento** (`#editor`, `#composer`, `#send`, `#attachments`, `#color`, `#swatches`, `#mention-panel`, `#file-input`, `#attach-dialog`, `#insert-dialog`, `#preview-dialog`, `#notice`…). Use classes, ou IDs gerados por instância com `crypto.randomUUID()`. **Deve funcionar com vários compositores na mesma página.** O TottemCamp pode ter o do canal e o do painel de membros abertos ao mesmo tempo.
- Todo ouvinte de evento recebe o `signal` de um `AbortController` da instância. Isso inclui os de `document` e `window`, e também os observadores. Em `destroy()`, tudo some: eventos, painéis, diálogos, `URL.createObjectURL` revogados e observadores.
- Painéis, popovers e diálogos ficam dentro do elemento raiz do compositor, não soltos no `body`.
- Nada de CSS que estilize `body`, `html`, `main`, `header`, `button` ou outros elementos globais. Nada de evento customizado em `document` (`chat:send`); use as funções da API.

## 2. API pública (contrato)

```ts
export type SpoilerType = 'spoiler' | 'sensivel' | '18plus';

export interface MentionOption {
  id: string;
  name: string;
  kind: 'user' | 'role';
  username?: string | undefined;
  avatar?: string | null | undefined;   // URL da foto
  color?: string | null | undefined;    // cor do cargo (#rrggbb)
}

/** Anexo como o app o vê: o app analisa, modera e envia; o compositor só desenha. */
export interface ComposerAttachment {
  id: string;
  name: string;
  size: number;
  previewUrl?: string | undefined;      // miniatura local (object URL) feita pelo app
  phase: 'analyzing' | 'uploading' | 'ready' | 'error';
  error?: string | undefined;           // mensagem para o usuário
  canSpoil: boolean;                    // se o arquivo aceita marcar como spoiler
}

export interface ChatComposerOptions {
  id: string;                           // id do elemento editável
  ariaLabel: string;
  placeholder: string;
  lang?: string | undefined;            // padrão 'pt-BR'
  initialValue?: string | undefined;    // texto no formato gravado (seção 3)
  maxLength?: number | undefined;       // limite do plano, em caracteres do texto gravado
  maxAttachments?: number | undefined;  // padrão 10
  accept?: string | undefined;          // extensões aceitas (seção 5)
  textColors?: ReadonlyArray<{ label: string; value: string }> | undefined;
  mentionOptions?: readonly MentionOption[] | undefined;
  translate?: ((text: string, params?: Record<string, string | number>) => string) | undefined;

  /** Enter (sem Shift) ou o botão Enviar. Resolve quando o app aceitou; rejeita para manter o texto. */
  onSubmit(message: { value: string; text: string; mentions: string[] }): Promise<void>;
  onChange?: ((value: string) => void) | undefined;
  /** No máximo a cada 2,5 s enquanto a pessoa digita. */
  onTyping?: (() => void) | undefined;

  /** Arquivos escolhidos, colados ou soltos na caixa. O app valida, analisa e chama setAttachments. */
  onAddFiles?: ((files: File[]) => void) | undefined;
  onRemoveAttachment?: ((id: string) => void) | undefined;
  onPreviewAttachment?: ((id: string) => void) | undefined;
  /** Imagem marcada no editor de imagens: o app troca o arquivo e analisa de novo. */
  onEditedImage?: ((id: string, image: Blob) => void) | undefined;
  /** Spoiler dos anexos da mensagem (marcador próprio, seção 3). */
  onAttachmentSpoilerChange?: ((active: boolean, type: SpoilerType) => void) | undefined;

  /** Sem elas, o botão correspondente não aparece. */
  onRequestEmoji?: ((anchor: HTMLButtonElement) => void) | undefined;   // emojis e figurinhas do app
  onRequestGif?: ((anchor: HTMLButtonElement) => void) | undefined;     // GIF é enviado pelo app
  onRequestCode?: ((seed: string) => void) | undefined;                 // janela de código do app
  onCreatePoll?: (() => void) | undefined;                              // só quando o servidor permite
  onCancelReply?: (() => void) | undefined;
  onCancelEditing?: (() => void) | undefined;
}

export interface ChatComposerController {
  editor: HTMLDivElement;
  getValue(): string;
  setValue(value: string): void;        // lê pela lista de permissões
  clear(): void;                        // depois do envio: vazio e sem formatação herdada
  focus(): void;
  getLength(): number;                  // caracteres do texto gravado (grafemas)
  setDisabled(disabled: boolean): void;
  setAttachments(items: readonly ComposerAttachment[]): void;
  setAttachmentSpoiler(active: boolean, type: SpoilerType): void;
  setReply(reply: { authorName: string; content: string } | null): void;
  setEditing(label: string | null): void;  // faixa "Editando mensagem"
  setFeedback(message: string | null): void;  // erro no topo da caixa (role="alert")
  setNotice(message: string | null): void;    // aviso neutro (modo lento, contagem)
  setMentionOptions(options: readonly MentionOption[]): void;
  insertEmoji(emoji: { text: string; imageUrl?: string; label?: string }): void;
  insertCode(markdown: string): void;   // "```linguagem:tema\ncódigo\n```"
  saved(): Range | null;                // última seleção dentro da caixa
  destroy(): void;
}

export function createChatComposer(host: HTMLElement, options: ChatComposerOptions): ChatComposerController;

export function serializeMessage(root: HTMLElement): string;
export function sanitizeMessageHtml(html: string): string;
export const RICH_PREFIX: '::tottem-rich::';
export const MESSAGES: readonly string[];  // todas as frases da interface (seção 8)
```

O componente React (`./react`) recebe as mesmas opções por props. Ele cria o compositor uma única vez num `useEffect` e chama `destroy()` ao desmontar. As funções mais recentes chegam por `useRef`, para não recriar o compositor a cada render. Props como `attachments`, `reply`, `editing`, `feedback`, `notice`, `disabled` e `mentionOptions` são repassadas pelos métodos `set…`. Ele também expõe o controle por `ref`.

**O compositor não faz** envio, upload, `fetch`, moderação nem armazenamento. Tudo isso é do app.

## 3. Formato gravado (obrigatório e exato)

`getValue()` devolve um destes três formatos.

**Texto simples:** quando não há nenhuma formatação.
- Linhas separadas por `\n`.
- Emojis do app como o texto de `data-emoji`.
- Menções como token (ver abaixo).

**Mensagem formatada:** `::tottem-rich::` seguido de HTML com **apenas**:
- `<strong>`, `<em>`, `<u>`, `<s>`, `<br>`;
- `<a href="…">`, só `http:` ou `https:`, sem usuário e senha na URL;
- `<blockquote>…</blockquote>`, com linhas separadas por `<br>`;
- `<ul>`, `<ol>`, `<li>`;
- `<code>…</code>` dentro da linha;
- bloco de código: `<pre data-language="ts" data-theme="vitesse-dark"><code>texto escapado</code></pre>`, onde `language` e `theme` seguem `/^[a-z0-9_+-]{1,64}$/i`;
- cor: `<span data-color="#rrggbb">` (hex de 6 dígitos, minúsculo). "Restaurar cor padrão" remove o `span`;
- texto oculto: `<span data-spoiler="true" data-spoiler-type="spoiler|sensivel|18plus">`.

Regras do HTML gravado:
- As linhas são separadas por `<br>`, não por `<p>` ou `<div>`. Cada `<div>` ou `<p>` do navegador vira o conteúdo seguido de `<br>`.
- O `<br>` final é removido.
- Sem `style`, classes ou qualquer outro atributo.
- Nada de `<h1>`, `<table>`, `<img>`, `<iframe>`, `<details>` nem `<p>` no texto gravado do chat.

**Menções:** o elemento visível é um "selo" não editável. Ele grava o token:
- `@[Nome](user:<id>)` para pessoa;
- `@[Nome](role:<id>)` para cargo.

O selo é `<span contenteditable="false" data-mention-token="@[Nome](user:id)">@Nome</span>`. Ao abrir um texto com tokens, cada token volta a ser selo. O campo `mentions` de `onSubmit` traz os ids dos selos que ainda estão no texto.

**Marcadores que pertencem ao app:**
- `::tottem-card:<uuid>::`: prévias de link, que o app acrescenta ao enviar;
- `::tottem-attachment-spoiler:<tipo>::`: no começo do texto, para o spoiler dos anexos.

O compositor **nunca gera** esses marcadores e, ao abrir um texto que os tenha, ignora os de prévia de link.

**Ida e volta:** `setValue(x)` seguido de `getValue()` devolve exatamente `x` para qualquer texto válido nesses formatos. Isso precisa ter teste.

**Bloco retrátil:** o chat do TottemCamp **ainda não aceita** bloco retrátil, que hoje vira texto comum.
- Mantenha o recurso atrás de uma opção `folds?: boolean`, **desligada por padrão**.
- Proponha no README, em "Extensões do formato", gravar no mesmo formato do fórum: `<details data-fold open><summary>título</summary><div>linhas com <br></div></details>`.
- O TottemCamp precisa aceitar a extensão antes de a opção ser ligada.

**Extensões do formato:** qualquer outro recurso que precise de algo novo gravado segue a mesma regra. **Não invente em silêncio:** proponha o atributo e liste no README.

## 4. Segurança

- **Ao abrir um texto,** `setValue` passa tudo pela lista da seção 3.
- **Colar:** só texto, ou HTML limpo pela mesma lista. Arquivos colados vão para `onAddFiles`.
- **`innerHTML`:** nunca com texto vindo de fora sem passar pela lista. Para conteúdo, prefira `textContent` e `createElement`. Hoje o `chat.js` usa `innerHTML` em cerca de 22 lugares: revise cada um.
- **Sem `fetch`, `HEAD` ou carregamento de links externos** dentro do compositor.
- **Links digitados viram `<a href>` automaticamente** ao digitar espaço ou Enter, e ao sair da caixa. A prévia do link é feita pelo app depois.
- **Prévia de anexos:** só a miniatura que o app mandou (`previewUrl`). O compositor não lê o arquivo para mostrar PDF, vídeo, áudio ou texto; a prévia completa é do app, por `onPreviewAttachment`.

## 5. Anexos

**O app decide e desenha o estado; o compositor só mostra os cartões e repassa as ações.**

- **Botão de anexar:** abre o seletor de arquivos (com `accept`). Escolher, colar ou soltar arquivos chama `onAddFiles(files)`. O compositor não valida tamanho nem tipo; o app valida.
  - Hoje o TottemCamp aceita: `.jpg,.jpeg,.png,.gif,.webp,.mp3,.ogg,.mp4,.pdf,.pptx,.docx,.xlsx,.txt,.md,.markdown,.csv,.json,.html,.htm`.
  - O limite é de até 10 arquivos, e o tamanho máximo vem do plano.
- **Cartões:** são desenhados a partir de `setAttachments`:
  - miniatura (ou ícone com a extensão), nome e tamanho;
  - estado: "Analisando…", "Enviando…" ou o erro;
  - botões "Visualizar" e "Remover";
  - a área tracejada para adicionar mais, escondida no limite;
  - o seletor de spoiler dos anexos (spoiler, sensível, 18+), só quando algum anexo tem `canSpoil`.
- **Envio:** fica bloqueado enquanto algum anexo está em `analyzing` ou `error`.
- **"Anexar por link":** não cria anexo. Insere o link no texto da mensagem, e o app mostra a prévia do link.
- **Editor de imagens** (zoom, desenho, texto, formas, cores, borracha, desfazer): pode ficar. Ao salvar, chama `onEditedImage(id, png)`, e o app troca o arquivo e **analisa de novo**. A imagem marcada é nova e também passa pela moderação. O editor recebe a imagem original pelo `previewUrl`.

## 6. Recursos: manter, adaptar e mover para a demonstração

**Manter na biblioteca, com o comportamento atual:**
- layout com o campo de mensagem em cima e a formatação embaixo;
- negrito, itálico, sublinhado e tachado (Ctrl+B, Ctrl+I, Ctrl+U), com destaque do botão ativo e linha para seleção mista;
- menu de listas, citação e cor (oito amostras, seletor completo e "Restaurar cor padrão");
- teclas:
  - Enter envia;
  - Shift+Enter quebra a linha;
  - dois Shift+Enter seguidos saem da citação;
  - Backspace numa linha citada vazia tira só essa linha da citação;
  - a escrita com IME é respeitada;
- depois de um envio aceito, a caixa volta vazia e sem formatação herdada. Se o envio falhar, texto e anexos ficam;
- controles bloqueados durante o envio;
- contador de caracteres:
  - com `maxLength`, aparece perto do limite e fica vermelho ao passar;
  - ao enviar acima do limite, aparece o erro "Mensagem maior do que o permitido ({max} caracteres).";
  - emojis compostos contam como um caractere;
- menu de menções:
  - abre com o botão @ ou ao digitar "@";
  - filtra por nome e usuário, com setas, Enter e Escape;
  - pessoas antes de cargos;
  - mostra foto e cor do cargo;
- rolagem roxa e nomes acessíveis nos botões.

**Adaptar:**
- **Emoji:** o botão deixa de ficar desativado. Ele chama `onRequestEmoji(botão)`, e o app abre a janela dele (emojis, figurinhas e GIFs). Emojis voltam por `insertEmoji`.
- **GIF:** um botão próprio, com `onRequestGif`. O GIF é enviado pelo app, sem passar pelo texto.
- **Código:** se houver `onRequestCode`, o app abre a janela dele (com linguagem e tema) e devolve por `insertCode`. Sem ela, fica o diálogo atual de texto simples, gravado como `<pre><code>`.
- **Spoiler de texto:** um botão novo, com os tipos spoiler, sensível e 18+, que grava o `span data-spoiler` da seção 3.
- **Enquete:** o botão só aparece com `onCreatePoll`.
- **Resposta e edição:** a faixa "Respondendo a @Nome: trecho" (com Cancelar) e a faixa "Editando mensagem" (com Cancelar), controladas por `setReply` e `setEditing`.
- **Avisos:** erro no topo da caixa (`setFeedback`) e aviso neutro, como a contagem do modo lento (`setNotice`).
- **Rascunho:** sai da biblioteca. O app guarda por canal, usando `onChange` e `initialValue`/`setValue`.
- **Membros:** vêm de `mentionOptions`. Saem os membros de exemplo (Ana, Bruno, Camila).

**Mover para a demonstração (fora da biblioteca):**
- histórico de mensagens e agrupamento;
- envio local de exemplo;
- rascunho no `localStorage`;
- alternar tema claro e escuro;
- cabeçalho do canal e logotipo;
- "Prévia do compositor";
- servidor local.

## 7. Visual (CSS)

- **Escopo:** todo o CSS fica sob a classe raiz `.chat-composer`, sem seletores globais.
- **Cores e sombras:** **só por variáveis**, nunca valores fixos como `#7A52FF`, `#18181b` ou `rgb(...)`. Use estes nomes, que já existem no TottemCamp:
  - texto: `--tc-text`, `--tc-text-muted`, `--tc-text-on-color`, `--tc-link`, `--tc-danger-text`;
  - bordas: `--tc-border`, `--tc-border-strong`;
  - destaque: `--tc-accent`, `--tc-accent-hover`, `--tc-accent-soft`, `--tc-accent-muted`, `--tc-accent-text`;
  - superfícies: `--tc-input-bg`, `--tc-inset-bg`, `--tc-surface-raised`, `--tc-layer-menu`, `--tc-layer-card`, `--tc-layer-content`, `--tc-hover`;
  - menus: `--tc-menu-bg`, `--tc-menu-border`, `--tc-menu-item-hover`, `--tc-menu-item-selected-bg`;
  - botões e campos: `--tc-button-primary-bg`, `--tc-button-secondary-bg`, `--tc-input-border`, `--tc-input-border-focus`;
  - sombras e fundos: `--tc-shadow-sm`, `--tc-shadow-md`, `--tc-shadow-lg`, `--tc-backdrop`;
  - básicos: `--tc-white`, `--tc-black`.
- **Valores dessas variáveis:** são definidos só em `demo/` (tema escuro e claro), nunca no CSS da biblioteca.
- **Misturas:** `color-mix(in srgb, currentcolor N%, transparent)` é permitido.
- **Cores de texto da mensagem** (as oito amostras) são dados gravados, não tema. Ficam como constantes exportadas e podem ser trocadas por `textColors`.
- **Altura:** a caixa cresce com o texto até uma altura máxima configurável por variável (`--chat-composer-max-height`), com rolagem interna.
- **Telas pequenas:** o layout funciona com cerca de 320 px de largura. O painel de membros do TottemCamp é estreito.

## 8. Textos e tradução

- Toda frase visível passa por `translate(texto, parâmetros)`, com o texto em português como chave. Exemplo: `translate('Até {count} arquivos por mensagem', { count })`.
- O padrão, quando a opção não vem, devolve o próprio texto com os parâmetros trocados.
- Exporte `MESSAGES` com todas as frases usadas, para o app incluí-las no catálogo de tradução. Inclua um teste que confirme que nenhuma frase da interface ficou fora de `MESSAGES`.

## 9. Dependências

- Nenhuma dependência obrigatória em tempo de execução. React é opcional (só para `./react`).
- `dist/` passa a ser só saída do build, ignorada pelo git. As fontes vão para `src/` e `demo/`.
- Para desenvolvimento: `typescript`, `vite` ou `tsup`, `vitest`, `jsdom`, `@testing-library/dom`, `eslint` com `typescript-eslint` (regras `strict`), `stylelint` com uma regra que proíba cores fixas no CSS da biblioteca.

## 10. Armadilhas conhecidas do Chrome

- **`execCommand('insertUnorderedList')`** pode aninhar a lista dentro de `<div>` ou `<p>`. Confira o resultado e normalize.
- **`foreColor`** grava `<font color>` ou `style="color"`. O serializador converte para `span data-color`, mas a cor "padrão do tema" não pode ser gravada.
- **Mover nós derruba a seleção:** guarde o nó de texto e o deslocamento antes de mover, e restaure depois.
- **Menu de menções:** abre só no começo da linha ou depois de um espaço ("email@site" não abre). Com o menu aberto, setas, Enter e Escape são dele, não da caixa.
- **IME:** durante `isComposing`, Enter não envia.
- **Depois de `clear()`,** remova formatação pendente da seleção, para a próxima mensagem não herdar negrito ou cor.

## 11. Testes e verificação

Testes com Vitest + jsdom, no mínimo para:
- ida e volta do formato: texto simples, formatado, menções de pessoa e de cargo, spoiler, cor, código com linguagem e tema, listas e citação;
- lista de permissões: descartar `onclick`, `style`, `script`, `iframe`, `img`, `details`, `h1`, `table`, `javascript:` e cor inválida;
- Enter envia; Shift+Enter quebra; dois Shift+Enter saem da citação; IME não envia;
- envio rejeitado mantém o texto; envio aceito limpa sem herdar formatação;
- bloqueio do envio com anexo em análise ou com erro;
- `onTyping` no máximo a cada 2,5 s;
- duas instâncias na mesma página sem interferência;
- `destroy()` remove ouvintes, painéis e object URLs;
- `MESSAGES` completo;
- os testes de agrupamento do histórico continuam passando em `demo/`.

Antes de dizer que terminou, rode `tsc --noEmit`, `eslint`, `stylelint`, os testes e o build, e diga o resultado de cada um.

Depois abra a demonstração no navegador e teste à mão, no navegador de verdade:
- digitar e enviar;
- formatação e cores;
- citação com Shift+Enter;
- listas;
- menções;
- spoiler;
- código;
- anexos: na demonstração, o `onAddFiles` simula "Analisando…" e depois "pronto", e um arquivo simula erro;
- editor de imagens;
- resposta e edição;
- contador e limite;
- botão de emoji abrindo um painel de exemplo da demonstração.

## 12. Entrega

- Trabalhe numa branch nova, com commits pequenos e mensagens em português.
- **Não faça push nem abra pull request sem eu pedir.**
- Atualize o README com:
  - como instalar;
  - como usar a biblioteca e o componente React;
  - o formato (seção 3);
  - "Extensões do formato" (incluindo a do bloco retrátil);
  - a lista do que foi movido para a demonstração.
- No fim, me dê um resumo com:
  - o que mudou;
  - o que ficou diferente do original e por quê;
  - qualquer extensão do formato que o TottemCamp precise aceitar;
  - o que não foi possível verificar.
