# tottem-chat-composer

Caixa de digitação (compositor) do chat do TottemCamp, em TypeScript, com uma camada React opcional.

- O campo de mensagem fica em cima e a formatação embaixo.
- Formatação: negrito, itálico, sublinhado, tachado, listas, citação, código, link, texto oculto (spoiler) e cor.
- Bloco de código igual ao do MorseJs_Forum: janela "Inserir Bloco de Código", cartão com Editar, Copiar e Remover, e realce pelo Shiki.
- Menções com `@`, anexos desenhados a partir do estado do app e editor de imagens.
- Uma dependência em tempo de execução: o [Shiki](https://shiki.style) (`^4.6`), só para o realce do bloco de código (veja [Bloco de código](#bloco-de-código)). React é opcional e só é usado por `tottem-chat-composer/react`.

O histórico de mensagens **não** faz parte da biblioteca: ele ficou na página de demonstração (veja [O que foi para a demonstração](#o-que-foi-para-a-demonstração)).

## Instalação

O pacote é instalado direto do GitHub, por uma tag. Durante a instalação, o script `prepare` gera o `dist/`:

```sh
npm install github:ZiicoB/MorseJs_Chat-web#<tag>
```

Requisitos:
- Node.js 20.19 ou mais novo;
- um bundler que entenda `import()` dinâmico (o Vite entende), por causa do Shiki;
- React 19, só para usar a camada React.

## Uso da biblioteca

```ts
import { createChatComposer } from 'tottem-chat-composer';
import 'tottem-chat-composer/styles.css';

const composer = createChatComposer(document.querySelector('#caixa')!, {
  id: 'mensagem-geral',
  ariaLabel: 'Mensagem em #geral',
  placeholder: 'Conversar em #geral',
  initialValue: rascunhoDoCanal,
  maxLength: 1500,
  mentionOptions: membros,
  async onSubmit({ value, text, mentions }) {
    await enviar(value);       // se a promessa for rejeitada, o texto continua na caixa
  },
  onChange: value => salvarRascunho(value),
  onTyping: () => avisarQueEstaDigitando(),   // no máximo a cada 2,5 s
  onAttachLink: ({ url, name }) => anexarPorLink(url, name),   // o app mostra com setAttachments
  onRemoveAttachment: id => removerAnexo(id),
  onEditedImage: (id, png) => trocarEAnalisarDeNovo(id, png),
  onAttachmentSpoilerChange: (id, type) => ocultarAnexo(id, type),  // type null = mostrar; o app devolve com setAttachments
  onRequestEmoji: anchor => abrirJanelaDeEmojisEFigurinhas(anchor),  // devolve com composer.insertEmoji(...)
  onCancelReply: () => composer.setReply(null),
  onCancelEditing: () => pararDeEditar(),
});

composer.setAttachments([{ id: 'a1', name: 'foto.png', size: 120_000, previewUrl, phase: 'analyzing', canSpoil: true, spoiler: null }]);
composer.setFeedback('Você está silenciado neste canal.');
composer.setNotice('Modo lento: aguarde 5 s');
// ao sair da tela:
composer.destroy();
```

- **Opções e métodos:** os tipos completos estão em `src/types.ts` (`ChatComposerOptions` e `ChatComposerController`).
- **Botões opcionais:** emojis e figurinhas, enquete, cancelar resposta e cancelar edição só aparecem quando a função correspondente é passada. Não há botão de GIF.
- **Emojis e figurinhas:** o botão fica à direita de "Mencionar alguém", ao lado da caixa, e não abre nada no compositor: ele só chama `onRequestEmoji(botão)`, e o app abre a janela dele (a do outro projeto) e devolve com `insertEmoji`.
- **Enviar:** o botão só aparece no celular (tela de toque, `pointer: coarse`, ou o compositor com até 520 px de largura). No computador, envia-se com Enter.
- **Código:** veja [Bloco de código](#bloco-de-código).
- **Várias instâncias:** funcionam na mesma página. O compositor não cria variáveis em `window`, IDs fixos, CSS global nem eventos em `document`.
- **`destroy()`:** remove os ouvintes, os painéis e os diálogos, e revoga os object URLs que o próprio compositor criou.
- **`getLength()`:** conta grafemas do valor gravado, então um emoji composto vale 1.

### Anexos

O compositor só aceita links. Ele não recebe arquivos: não há seletor de arquivos, e colar ou soltar arquivos na caixa não anexa nada (o texto colado continua entrando).

- **O clipe** (ao lado da caixa) abre a janela "Anexar por link". Ela aceita só `http:` e `https:`, e tem um campo de nome opcional.
- **Com `onAttachLink({ url, name })`**, o link vira um anexo, não entra no texto. O app mostra o cartão acima da caixa com `setAttachments`, e o anexo vai junto com a mensagem. Sem nome, `name` é o fim do caminho (ou o domínio).
- **Para descobrir o tipo**, a biblioteca exporta `inspectLink(url)`. Link do YouTube é vídeo; extensão que não é de mídia (PDF, TXT…) é arquivo na hora; o resto é testado como imagem e como vídeo ao mesmo tempo, e o que não abrir vira arquivo. O cartão fica em `analyzing` até a resposta. Também exporta `kindFromName`, `linkName`, `linkHost`, `youtubeId` e `youtubeThumbnail`.
- **Sem `onAttachLink`**, o link entra no texto como `<a href>`, como antes.
- **Cartões de anexo:** o app mostra os anexos com `setAttachments`, com `kind` (`image`, `video` ou `file`) e, no anexo por link, `url`.
  - Imagem: a miniatura. Vídeo: o primeiro quadro, sem som, com o selo de play; do YouTube, a miniatura do vídeo com o play.
  - Arquivo: PDF mostra a primeira página e texto (`.txt`, `.md`, `.csv`, `.json`…) mostra as primeiras linhas. Os outros, ou quando o site não deixa ler (CORS), ficam com o ícone da extensão.
  - No anexo por link, o cartão mostra o domínio no lugar do tamanho.
  - O compositor só desenha os cartões e repassa as ações: Ocultar (o olho), Marcar imagem e Remover. Não há botão Visualizar.
- **Ocultar cada anexo:** o olho do cartão (com `onAttachmentSpoilerChange` e `canSpoil`) abre o menu Spoiler, Sensível, 18+ e, se já estiver oculto, "Remover ocultar". O compositor chama `onAttachmentSpoilerChange(id, tipo)` (ou `null` para mostrar) e o app devolve o anexo com `spoiler` em `setAttachments`. Oculto, o cartão fica como no MorseJs_Forum: borrado, mais escuro, com partículas brancas que andam e piscam, e o tipo numa caixa no centro. Com o mouse em cima, o borrão diminui um pouco para dar uma ideia do que é. Ao ligar e ao desligar, o borrão entra e sai aos poucos.
- **Marcar imagem** (o lápis, com `onEditedImage`): vale para toda imagem pronta, também a de link.
  - O navegador mostra a imagem de qualquer site, mas só deixa salvar a cópia marcada se o site permitir (CORS). Muitos sites não permitem (o Google, por exemplo).
  - Por isso o compositor primeiro baixa a imagem com CORS. Se o site recusar, baixa pelo **buscador de imagens do app**: a opção `imageProxy: url => '/api/imagem?url=' + encodeURIComponent(url)`, um endereço no servidor do app que busca a imagem e a devolve. Sem `imageProxy`, essas imagens não abrem e aparece "Este site não permite editar a imagem.".
  - **O TottemCamp precisa criar esse endereço** para marcar imagens desses sites. Ele deve aceitar só `http(s)`, só imagens e com limite de tamanho, e recusar endereços da rede interna (para não virar uma porta de entrada para ela). A demonstração tem um exemplo em `vite.demo.config.ts`.
  - `editableImage(src, window, imageProxy)` faz esse passo e também é exportado.
- **PDF:** o pdf.js (`pdfjs-dist`) fica em `dependencies`, mas fora do `dist`, como o Shiki: só é baixado quando o primeiro PDF aparece. Se o app já configurou `GlobalWorkerOptions.workerSrc`, ele é usado; senão, o worker roda na página. A prévia de texto lê só os primeiros 4 KB com `fetch`. Exportados: `filePreview` e `previewKind`.
- **Depois do envio**, quem mostra a imagem, o vídeo ou o arquivo na mensagem é o app. A demonstração mostra a imagem, o vídeo com controles, o YouTube (a miniatura, e o vídeo ao clicar) e o arquivo num cartão que abre o endereço.
- **Abrir a imagem enviada:** `openImageViewer(src, { name, translate, imageProxy, onSave })` abre a imagem no mesmo editor do "Marcar imagem": a pessoa amplia, move e marca. Ao salvar, a imagem marcada (PNG) é **baixada no computador da pessoa**, com o nome da imagem; a mensagem não muda. Com `onSave(imagem, nomeDoArquivo)`, o app decide o que fazer. Imagem de site sem permissão e sem `imageProxy` abre do mesmo jeito para ampliar e mover, e o salvar avisa "Este site não permite salvar esta imagem.". A janela é criada no `document.body` (ou no `container`) e removida ao fechar.
- **Ampliar o vídeo da mensagem:** `createVideoExpand(moldura, { translate, signal })` põe o botão "Ampliar vídeo" no canto, que aparece com o mouse em cima do vídeo (na tela de toque, fica sempre à vista). O clique leva o vídeo para o centro da tela, bem maior, com o fundo escurecido, sem tela cheia. Só se sai pelo X, que fica fora do vídeo, no canto superior direito da tela, ou com Esc; clicar no fundo não fecha. A moldura sobe para a camada de cima pela Popover API, sem sair do lugar no DOM: o vídeo continua tocando, e o player do YouTube (`<iframe>`) não recarrega. Com `createMediaSpoiler` na mesma moldura, o botão só aparece depois de mostrar o vídeo.
- **Mídia oculta na mensagem:** `createMediaSpoiler(moldura, tipo, { translate, signal })` borra a mídia, mostra o tipo numa caixa arredondada e põe um botão de olho: o primeiro clique mostra, o segundo oculta de novo. Enquanto oculto, o vídeo não toca. Com o mouse em cima, clareia um pouco, como na bandeja. Para as partículas, ligue `setupSpoilerDust({ host, area, signal, selector: MEDIA_SPOILER_SELECTOR, card: MEDIA_SPOILER_SELECTOR, veil: MEDIA_SPOILER_VEIL, media: true })` na lista.
- O envio fica bloqueado enquanto algum anexo está em `analyzing` ou `error`.
- Não há mais o grupo "Aviso nos anexos" nem `setAttachmentSpoiler`: cada anexo tem o próprio olho e o próprio `spoiler`.

### Bloco de código

O bloco tem a mesma aparência, o mesmo comportamento e o mesmo formato gravado do bloco do MorseJs_Forum.

**Janela "Inserir Bloco de Código":** aberta pelo botão "Inserir código" quando o app não passa `onRequestCode`.
- Linguagem (Texto Puro, JavaScript, TypeScript, HTML, CSS, JSON, Python, SQL, C#, Java, C++, Rust, Go, Markdown, Bash / Shell) e tema (Vitesse Dark, o padrão, ou One Dark Pro).
- "Inserir Código" fica desligado enquanto o código está vazio.
- Tab escreve dois espaços, Ctrl+Enter (⌘+Enter) insere e Esc fecha.
- Um bloco novo abre com a linguagem e o tema da última vez (na primeira vez, JavaScript e Vitesse Dark). O texto selecionado já vem no campo.

**Cartão:** barra "Linguagem: X" com Editar, Copiar e Remover, e o código realçado embaixo.
- O cartão não é editável por dentro: o código só muda pela janela.
- Copiar copia o código puro e mostra "Copiado!" por 2 segundos. Se o navegador bloquear a área de transferência, usa um campo escondido com o comando antigo de copiar.
- Remover e Editar entram no desfazer/refazer.

**Janela do app:** com `onRequestCode(seed, existing)`, o app abre a janela dele. `existing` traz `{ language, theme }` do bloco em edição, ou `null` num bloco novo. O app responde com `insertCode('```ts:one-dark-pro\n…\n```')`, que troca o bloco em edição ou insere um novo, ou com `cancelCode()`.

**Shiki:** fica em `dependencies`, mas fora do `dist`.
- O `dist` só tem as chamadas `import('shiki/…')`, e o bundler do app resolve cada uma num arquivo separado.
- Nada do Shiki é baixado antes do primeiro bloco aparecer. Cada linguagem só é baixada quando aparece o primeiro bloco dela.
- Usa o motor JavaScript do Shiki, não o WASM.
- O HTML realçado fica em cache por tema, linguagem e código.
- Texto puro, linguagem fora da lista ou falha do Shiki mostram o código sem cores. Se o download falhar, a próxima tentativa baixa de novo.
- O fundo do tema do Shiki fica de fora: o fundo é o do cartão.

### Texto oculto (spoiler)

O efeito é o mesmo do editor MorseJs_Forum: as letras somem e, no lugar delas, aparecem pontinhos na cor do texto, que se mexem e piscam (como no Telegram).

**Menu "Texto oculto (spoiler)":** Spoiler, Sensível, 18+ e "Remover texto oculto". Cada tipo segue as regras do fórum:
- com texto selecionado, oculta o texto; trechos ocultos dentro da seleção são desfeitos antes, para não ficar um dentro do outro;
- com a seleção dentro de um trecho do mesmo tipo, desfaz o trecho inteiro; dentro de um trecho de outro tipo, troca o tipo;
- sem seleção, insere "Spoiler", "Conteúdo sensível" ou "Conteúdo +18" já oculto e selecionado.

**O botão "Texto oculto (spoiler)" da barra** só oculta o que está na caixa (texto, menções, emojis). Blocos de código e anexos ficam de fora; os anexos têm o próprio olho.

**Quem escreve vê o texto** ao passar o mouse ou com o cursor dentro do trecho (classe `is-revealed`). As letras aparecem num fundo leve, e as partículas somem aos poucos. Em várias linhas, as partículas cobrem só o texto de cada linha.

**Mídia oculta:** igual à imagem oculta do fórum. Borrão de 22 px (`--chat-composer-spoiler-blur`), brilho 0,75 (o 0,85 do fórum junto com o véu escuro de 12%) e partículas brancas pequenas e espaçadas. Com o mouse em cima, o borrão cai para 15 px (`--chat-composer-spoiler-blur-hover`), o brilho sobe para 0,84 e ficam 65% das partículas, tudo aos poucos. Só a classe `is-revealed` revela de vez.

**Partículas:**
- Um `canvas` por área (o texto e as miniaturas), fora do texto editável. Nunca é gravado nem entra no desfazer.
- Só anima enquanto há conteúdo oculto, e para ao destruir o compositor.
- Com "reduzir movimento", os pontos ficam parados.
- Sem `canvas` (por exemplo, nos testes com jsdom), nada é criado.

**No modo leitura:** `setupSpoilerDust({ host, area, signal, hover: false })` liga as mesmas partículas na lista de mensagens do app. O `host` precisa de `position: relative` e conter `area`. Para revelar, o app põe a classe `is-revealed` no trecho, por exemplo ao tocar ou clicar, como faz a demonstração. O CSS do texto fica com o app: veja `demo/messages.css`.

### Visual

- Todo o CSS fica sob `.chat-composer`.
- Cores e sombras vêm só das variáveis `--tc-*` do TottemCamp (`--tc-text`, `--tc-accent`, `--tc-menu-bg`, `--tc-success-text`…), e os valores ficam no app.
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
- O estado (`attachments`, `reply`, `editing`, `feedback`, `notice`, `disabled`, `mentionOptions`) é repassado pelos métodos `set…`.
- Opções de estrutura (`id`, `folds`, `maxLength`, `textColors`, `translate` e quais botões opcionais existem) valem na montagem. Para trocá-las, mude a `key` do componente.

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
- `<pre data-language="ts" data-theme="vitesse-dark"><code>…</code></pre>`, com linguagem e tema em `/^[a-z0-9_+-]{1,64}$/i` (outros valores são descartados ao gravar e ao abrir) e o código escapado. A barra e o realce do cartão nunca são gravados;
- `<span data-color="#rrggbb">` (hex de 6 dígitos, minúsculo);
- `<span data-spoiler="true" data-spoiler-type="spoiler|sensivel|18plus">`.

Regras do HTML gravado:
- As linhas são separadas por `<br>`, nunca por `<p>` ou `<div>`. O `<br>` final é removido.
- Não há `style`, classes nem outros atributos.
- Não há `<h1>`, `<table>`, `<img>`, `<iframe>` nem `<p>`. `<details>` só aparece com a extensão `folds` ligada (veja abaixo).

**Menções:** na caixa, cada menção é um selo `<span contenteditable="false" data-mention-token="@[Nome](user:id)">@Nome</span>`. O campo `mentions` de `onSubmit` traz os ids dos selos que ainda estão no texto.

**Menção de cargo:** usa a cor do cargo (`color` em `mentionOptions`), tanto ao escolher pelo @ quanto no texto aberto de um rascunho ou de uma edição; `setMentionOptions` pinta de novo as menções da caixa. A cor não entra no texto gravado. Para a lista de mensagens do app, `createMentionElement(document, menção, token, cor)` cria o mesmo selo (passe-o em `parseMessage(valor, { createMention })`).

**Marcadores do app:** o compositor nunca gera estes marcadores.
- `::tottem-card:<uuid>::` (prévia de link) é ignorado ao abrir um texto.
- `::tottem-attachment-spoiler:<tipo>::` (marcador antigo) ainda é lido por `parseMessage`, mas o compositor não o aplica mais: o spoiler agora fica em cada anexo.

**Segurança:**
- `setValue`, colar e soltar passam pela mesma lista de permissões.
- O compositor só busca algo de fora para as prévias dos anexos por link: a miniatura do YouTube, a primeira página do PDF e o começo dos arquivos de texto. Falhas (rede, CORS) só deixam o ícone.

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

- o histórico de mensagens (`demo/message-list.ts` e `demo/messages.css`), com agrupamento, respostas e reações. A resposta mostra uma seta roxa virada para a mensagem e o trecho da original; o clique leva até a original e a destaca por um instante. As reações são botões: o clique põe ou tira a sua (a sua fica destacada), e "Reagir" (ao passar o mouse) ou o botão ao lado das reações abrem a escolha do emoji. As menções de cargo usam a cor do cargo. Os blocos de código do histórico usam o mesmo cartão da caixa, só para leitura ("Linguagem: X", Copiar e o realce do Shiki);
- o spoiler no histórico, com as mesmas partículas da caixa: tocar ou clicar revela;
- o envio local de exemplo;
- o rascunho no `localStorage`, por canal;
- os membros de exemplo (Ana, Bruno e Camila);
- a troca de tema claro e escuro (que define os valores das variáveis `--tc-*`);
- o cabeçalho do canal e o logotipo;
- o aviso "Prévia do compositor";
- o servidor local, que agora é o Vite (`npm run dev`).

A demonstração também tem:
- anexos simulados ("Analisando…", depois pronto, e um com erro);
- respostas e edição;
- recusa simulada do envio;
- modo lento;
- ocultar cada anexo pelo olho, e na mensagem enviada o olho que mostra e oculta de novo;
- vídeos maiores na conversa (até 480 × 360 px), com o botão de ampliar;
- clicar numa imagem enviada abre o editor (ampliar, mover, marcar e salvar no computador);
- o buscador de imagens no servidor do Vite (`/__image-proxy`), para marcar imagens de sites sem CORS.

A prévia de links do histórico antigo (cartões do GitHub e do microlink) foi removida. A página só carrega algo de terceiros quando alguém anexa um link (a mídia, a miniatura do YouTube e, ao clicar, o vídeo pelo youtube-nocookie).

## Desenvolvimento

```sh
npm install
npm run dev        # demonstração em http://127.0.0.1:3001
npm run check      # tsc, eslint, stylelint, testes e build
```

- `npm run typecheck`: TypeScript sem gerar arquivos.
- `npm run lint`: ESLint, com regras estritas e checagem de tipos.
- `npm run lint:css`: Stylelint. No CSS da biblioteca, cores fixas são proibidas.
- `npm test`: Vitest com jsdom, cobrindo o formato, o compositor, o bloco de código (com o Shiki de verdade), `MESSAGES`, o React e o agrupamento do histórico.
- `npm run build`: gera em `dist/` os arquivos ESM, os `.d.ts` e o `styles.css`.

O `dist/` é só saída do build e não vai para o git.
