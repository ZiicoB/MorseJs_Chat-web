# tottem-chat-composer

Caixa de digitação (compositor) do chat do TottemCamp, em TypeScript, com uma camada React opcional.

- O campo de mensagem fica em cima e a formatação embaixo.
- Formatação: negrito, itálico, sublinhado, tachado, listas, citação, código, link, texto oculto (spoiler) e cor.
- Menções com `@`, anexos desenhados a partir do estado do app e editor de imagens.
- Sem dependências em tempo de execução. React é opcional e só é usado por `tottem-chat-composer/react`.

O histórico de mensagens **não** faz parte da biblioteca: ele ficou na página de demonstração (veja [O que foi para a demonstração](#o-que-foi-para-a-demonstração)).

## Instalação

O pacote é instalado direto do GitHub, por uma tag. Durante a instalação, o script `prepare` gera o `dist/`:

```sh
npm install github:ZiicoB/MorseJs_Chat-web#<tag>
```

Requisitos: Node.js 20.19 ou mais novo. Para usar a camada React, também é preciso React 19.

## Uso da biblioteca

```ts
import { createChatComposer } from 'tottem-chat-composer';
import 'tottem-chat-composer/styles.css';

const composer = createChatComposer(document.querySelector('#caixa')!, {
  id: 'mensagem-geral',
  ariaLabel: 'Mensagem em #geral',
  placeholder: 'Conversar em #geral',
  initialValue: rascunhoDoCanal,
  maxLength: 2000,
  mentionOptions: membros,
  async onSubmit({ value, text, mentions }) {
    await enviar(value);       // se a promessa for rejeitada, o texto continua na caixa
  },
  onChange: value => salvarRascunho(value),
  onTyping: () => avisarQueEstaDigitando(),   // no máximo a cada 2,5 s
  onAddFiles: files => analisarArquivos(files),
  onRemoveAttachment: id => removerAnexo(id),
  onPreviewAttachment: id => abrirPrevia(id),
  onEditedImage: (id, png) => trocarEAnalisarDeNovo(id, png),
  onAttachmentSpoilerChange: (active, type) => composer.setAttachmentSpoiler(active, type),
  onRequestEmoji: anchor => abrirJanelaDeEmojis(anchor),  // devolve com composer.insertEmoji(...)
  onRequestGif: anchor => abrirJanelaDeGifs(anchor),
  onCancelReply: () => composer.setReply(null),
  onCancelEditing: () => pararDeEditar(),
});

composer.setAttachments([{ id: 'a1', name: 'foto.png', size: 120_000, previewUrl, phase: 'analyzing', canSpoil: true }]);
composer.setFeedback('Você está silenciado neste canal.');
composer.setNotice('Modo lento: aguarde 5 s');
// ao sair da tela:
composer.destroy();
```

- **Opções e métodos:** os tipos completos estão em `src/types.ts` (`ChatComposerOptions` e `ChatComposerController`).
- **Botões opcionais:** emoji, GIF, enquete, anexar, cancelar resposta e cancelar edição só aparecem quando a função correspondente é passada.
- **Código:** com `onRequestCode`, o app abre a própria janela e devolve o código com `insertCode('```ts:vitesse-dark\n…\n```')`. Sem essa função, o compositor abre o diálogo de texto simples dele.
- **Várias instâncias:** funcionam na mesma página. O compositor não cria variáveis em `window`, IDs fixos, CSS global nem eventos em `document`.
- **`destroy()`:** remove os ouvintes, os painéis e os diálogos, e revoga os object URLs que o próprio compositor criou.
- **`getLength()`:** conta grafemas do valor gravado, então um emoji composto vale 1.

### Anexos

O app decide e desenha o estado; o compositor só mostra os cartões e repassa as ações.

- Escolher, colar ou soltar arquivos chama `onAddFiles`. O compositor não valida tamanho nem tipo.
- `DEFAULT_ACCEPT` traz a lista que o TottemCamp aceita hoje, usada no seletor de arquivos.
- O envio fica bloqueado enquanto algum anexo está em `analyzing` ou `error`.
- O seletor de spoiler dos anexos só aparece quando algum anexo tem `canSpoil`.
- **"Anexar por link"** é um botão da barra: ele insere `<a href>` no texto, e o app mostra a prévia do link depois.

### Visual

- Todo o CSS fica sob `.chat-composer`.
- Cores e sombras vêm só das variáveis `--tc-*` do TottemCamp (`--tc-text`, `--tc-accent`, `--tc-menu-bg`…), e os valores ficam no app.
- `--chat-composer-max-height` controla a altura máxima da caixa (padrão: 290 px).
- O layout se adapta a cerca de 320 px de largura por consulta de contêiner.

### Tradução

Toda frase visível passa por `translate(texto, parâmetros)`, com o texto em português como chave. `MESSAGES` traz todas as frases para o catálogo de tradução. Um teste garante que nenhuma frase da interface ficou de fora.

## Uso no React

```tsx
import { ChatComposer } from 'tottem-chat-composer/react';
import type { ChatComposerController } from 'tottem-chat-composer';
import 'tottem-chat-composer/styles.css';

const ref = useRef<ChatComposerController>(null);

<ChatComposer
  ref={ref}
  id="mensagem-geral"
  ariaLabel="Mensagem em #geral"
  placeholder="Conversar em #geral"
  onSubmit={enviar}
  attachments={anexos}
  reply={respondendo}
  editing={editando ? 'Editando mensagem' : null}
  feedback={erro}
  notice={aviso}
  disabled={silenciado}
  mentionOptions={membros}
/>
```

- O compositor é criado uma vez e destruído ao desmontar.
- As funções mais recentes são sempre usadas, sem recriar o compositor.
- O estado (`attachments`, `reply`, `editing`, `feedback`, `notice`, `disabled`, `mentionOptions`, `attachmentSpoiler`) é repassado pelos métodos `set…`.
- Opções de estrutura (`id`, `folds`, `maxLength`, `accept`, `textColors`, `translate` e quais botões opcionais existem) valem na montagem. Para trocá-las, mude a `key` do componente.

## Formato gravado

`getValue()` devolve um destes formatos, e `setValue(x)` seguido de `getValue()` devolve exatamente `x` (há testes de ida e volta).

**Texto simples:** quando não há nenhuma formatação.
- As linhas são separadas por `\n`.
- Emojis do app são gravados como o texto de `data-emoji` (por exemplo, `:tottem:`).
- Menções são gravadas como token: `@[Nome](user:<id>)` ou `@[Nome](role:<id>)`.
- Um link cujo texto é a própria URL não força o formato formatado: ele é gravado como texto simples. Numa mensagem que já é formatada, ele continua como `<a href>`.

**Mensagem formatada:** `::tottem-rich::` seguido de HTML com **apenas**:
- `<strong>`, `<em>`, `<u>`, `<s>`, `<br>`;
- `<a href="…">`, só `http:` ou `https:`, sem usuário e senha na URL;
- `<blockquote>`, com as linhas separadas por `<br>`;
- `<ul>`, `<ol>`, `<li>`;
- `<code>` dentro da linha;
- `<pre data-language="ts" data-theme="vitesse-dark"><code>…</code></pre>`, com linguagem e tema em `/^[a-z0-9_+-]{1,64}$/i`;
- `<span data-color="#rrggbb">` (hex de 6 dígitos, minúsculo);
- `<span data-spoiler="true" data-spoiler-type="spoiler|sensivel|18plus">`.

Regras do HTML gravado:
- As linhas são separadas por `<br>`, nunca por `<p>` ou `<div>`. O `<br>` final é removido.
- Não há `style`, classes nem outros atributos.
- Não há `<h1>`, `<table>`, `<img>`, `<iframe>` nem `<p>`. `<details>` só aparece com a extensão `folds` ligada (veja abaixo).

**Menções:** na caixa, cada menção é um selo `<span contenteditable="false" data-mention-token="@[Nome](user:id)">@Nome</span>`. O campo `mentions` de `onSubmit` traz os ids dos selos que ainda estão no texto.

**Marcadores do app:** o compositor nunca gera estes marcadores.
- `::tottem-card:<uuid>::` (prévia de link) é ignorado ao abrir um texto.
- `::tottem-attachment-spoiler:<tipo>::` é lido e marca o spoiler dos anexos.

**Segurança:**
- `setValue`, colar e soltar passam pela mesma lista de permissões.
- O compositor não faz `fetch` nem carrega links externos.

As funções do formato também são exportadas para o app usar ao exibir as mensagens: `parseMessage`, `sanitizeMessageHtml`, `serializeMessage`, `stripAppMarkers`, `mentionToken`, `parseMentionToken` e `countGraphemes`.

## Extensões do formato

Recursos que gravam algo novo ficam desligados até o TottemCamp aceitá-los.

### Bloco retrátil (`folds`)

O chat do TottemCamp ainda não aceita bloco retrátil: hoje ele vira texto comum. Por isso o recurso fica atrás da opção `folds?: boolean`, **desligada por padrão**.

Com a opção ligada, o bloco é gravado no mesmo formato do fórum:

```html
<details data-fold open><summary>Título</summary><div>linha 1<br>linha 2</div></details>
```

- `open` indica que o bloco está aberto. Sem `open`, ele foi gravado recolhido.
- `<summary>` traz só texto e formatação de linha.
- `<div>` segue as mesmas regras do resto da mensagem (linhas separadas por `<br>`).
- Com a opção desligada, um texto que tenha `<details>` é aberto como título e linhas comuns.

**O TottemCamp precisa aceitar `<details data-fold [open]>`, `<summary>` e o `<div>` interno antes de ligar a opção.**

Nenhuma outra extensão foi criada.

## O que foi para a demonstração

Estes itens saíram da biblioteca e ficaram em `demo/`:

- o histórico de mensagens (`demo/message-list.ts` e `demo/messages.css`), com agrupamento, respostas e reações;
- o envio local de exemplo;
- o rascunho no `localStorage`, por canal;
- os membros de exemplo (Ana, Bruno e Camila);
- a troca de tema claro e escuro (que define os valores das variáveis `--tc-*`);
- o cabeçalho do canal e o logotipo;
- o aviso "Prévia do compositor";
- o servidor local, que agora é o Vite (`npm run dev`).

A demonstração também tem:
- anexos simulados ("Analisando…", depois pronto, e um com erro);
- um painel de emoji de exemplo;
- respostas e edição;
- recusa simulada do envio;
- modo lento;
- uma segunda instância do compositor num painel estreito.

A prévia de links do histórico antigo (miniaturas do YouTube, GitHub e microlink) foi removida: a página não carrega nada de terceiros.

## Desenvolvimento

```sh
npm install
npm run dev        # demonstração em http://127.0.0.1:3001
npm run check      # tsc, eslint, stylelint, testes e build
```

- `npm run typecheck`: TypeScript sem gerar arquivos.
- `npm run lint`: ESLint, com regras estritas e checagem de tipos.
- `npm run lint:css`: Stylelint. No CSS da biblioteca, cores fixas são proibidas.
- `npm test`: Vitest com jsdom, cobrindo o formato, o compositor, `MESSAGES`, o React e o agrupamento do histórico.
- `npm run build`: gera em `dist/` os arquivos ESM, os `.d.ts` e o `styles.css`.

O `dist/` é só saída do build e não vai para o git.
