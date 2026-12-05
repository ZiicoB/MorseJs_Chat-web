# Prompt: correções do conteúdo oculto, dos anexos e da caixa de mensagem

Projeto: `MorseJs_Chat-web` (biblioteca do compositor do TottemCamp + demonstração em `demo/`).

## Regras de trabalho

- Responda em português do Brasil, com acentos.
- Não crie branch e não faça commit. Faça as alterações no `main` e deixe-as sem commit.
- Sem push e sem pull request.
- Antes de mexer, responda às **decisões em aberto** (no fim deste arquivo). Onde o pedido conflitar com algo já feito, o pedido novo vale.
- No fim: rode `npm run check` (se o processador estiver ocupado, rode os testes com `npx vitest run --no-file-parallelism`), teste na demonstração (`npm run dev`, porta 3001) e diga o que mudou, em quais arquivos e o que não foi testado.

---

## 1. Aparência do conteúdo oculto, como no vídeo de referência

**Referência:** `C:\Users\Adria\Videos\Gravações de Tela\Gravação de Tela 2026-12-04 171629.mp4`, com 12,7 s e 340×396 px. É uma mensagem de vídeo do Telegram marcada como spoiler. O que aparece:

- **Borrão muito forte:** sobram só manchas de cor, e não se reconhece nada.
- **Escurecimento:** a imagem fica só levemente mais escura, sem véu cinza nem faixa de texto por cima.
- **Partículas brancas** cobrem a mídia inteira:
  - muitas e densas, mais visíveis que as de hoje;
  - de tamanhos variados (cerca de 1 a 2,5 px), algumas um pouco alongadas;
  - andam devagar e piscam, cada uma no seu ritmo.
- **Selos por cima:** a duração do vídeo (canto de cima) e a hora (canto de baixo) continuam visíveis.
- **Mouse em cima:** nada muda. No vídeo, o cursor fica parado sobre a mídia e ela continua igual: não clareia.

**O que fazer:**
- Vale para Spoiler, Sensível e 18+. Os três têm o mesmo efeito; muda só o rótulo (item 4).
- Mídia oculta, tanto na bandeja da caixa quanto no histórico:
  - borrão mais forte que o `blur(22px)` atual;
  - partículas brancas mais densas e maiores;
  - sem o "clarear com o mouse" que existe hoje (alvo de cobertura 0,65 e `blur(15px)` no hover). Isso substitui os números que vieram do MorseJs_Forum só para a mídia.
- **Onde mexer:**
  - `src/spoilerDust.ts`: densidade e tamanho das partículas da imagem, e o alvo de cobertura no hover;
  - `src/styles/composer.css`: as seções "Miniatura com aviso" e `.chat-composer__attachment-veil`;
  - `demo/messages.css`: a mídia oculta no histórico.
- O efeito do **texto** oculto fica como está, a menos que a decisão A diga outra coisa.

## 2. O lápis para marcar a imagem não aparece

**Causa:** em `src/attachments.ts`, no `card()`, o botão "Marcar imagem" é escondido quando `previewUrl` começa com `http`. Isso foi feito porque o navegador não deixa salvar o desenho feito sobre uma imagem de outro site (o canvas fica "contaminado"). Como agora só se anexa por link, toda imagem é remota e o lápis nunca aparece.

**O que fazer:**
- Mostrar o lápis em toda imagem pronta (`phase: 'ready'`).
- Em `src/imageEditor.ts`, no `open()`, carregar a imagem com `crossOrigin = 'anonymous'`.
  - Se o site permitir (CORS), editar e salvar normalmente, chamando `onEditedImage(id, png)`. O app troca o anexo por link pelo PNG enviado.
  - Se o site não permitir, mostrar um aviso claro ("Este site não permite editar a imagem."), em vez de falhar só no salvar.
- Ver a decisão B.

## 3. Botão de olho em cada imagem e vídeo da bandeja

**O que fazer:**
- **O botão:** cada cartão de imagem ou vídeo ganha um botão de olho (ícone `eyeOff`) na barrinha do cartão, ao lado do lápis e da lixeira.
- **O menu:** ao clicar, abre um menu pequeno com Spoiler, Sensível e 18+. Quando o anexo já está oculto, o menu traz também "Remover ocultar".
  - A pessoa escolhe o tipo para **aquele** anexo; cada anexo tem o seu.
  - O menu fecha com Esc e com clique fora, e o foco volta ao botão.
- **O botão ligado:** fica destacado, com `aria-pressed="true"`, e o rótulo diz o tipo (por exemplo, "Ocultar foto.png: Sensível").
- **O cartão oculto:** usa o efeito do item 1.
- **Arquivos (PDF, texto):** ver a decisão C.

## 4. Mídia oculta no histórico: rótulo numa caixa arredondada e olho para mostrar e esconder

**Hoje** (`demo/demo.ts`, `renderAttachments`): uma capa (`.message-file-spoiler`) cobre a mídia inteira com o nome do tipo, e o clique tira a capa de vez.

**O que fazer:**
- **Mídia oculta no histórico:** recebe o efeito do item 1 e, no centro, o tipo ("Spoiler", "Sensível" ou "18+") dentro de uma caixa com bordas arredondadas.
- **Botão de olho** num canto da mídia:
  - o primeiro clique mostra a mídia (sem borrão, sem partículas, sem a caixa do rótulo);
  - o segundo clique oculta de novo;
  - o botão tem `aria-pressed` e os rótulos "Mostrar conteúdo" e "Ocultar conteúdo".
- **O vídeo oculto não toca:** os controles ficam desligados até mostrar.
- **Reaproveitar:** a lógica deve ficar reaproveitável pelo TottemCamp. Ver a decisão H.

## 5. O botão de olho da barra de baixo é só para o que está na área de digitação

O botão "Texto oculto (spoiler)" (`.chat-composer__icon-button.chat-composer__tool`, na barra de formatação) continua servindo para ocultar o que está **dentro** da área de digitação. Ele não tem mais nenhuma relação com os anexos, que passam a ter o olho próprio (item 3).

- O menu continua: Spoiler, Sensível, 18+ e "Remover texto oculto", com as regras do fórum.
- Ver a decisão E: o que dentro da área de digitação pode ser oculto.

## 6. Sair o grupo "Aviso nos anexos"

Remover o grupo `.chat-composer__attachment-spoiler`, com o rótulo "Aviso nos anexos" e os botões Nenhum, Spoiler, Sensível e 18+. Isso inclui o elemento, o CSS e as frases em `src/messages.ts` que deixarem de ser usadas.

**Consequências na API** (ver a decisão D):
- `ComposerAttachment` ganha `spoiler?: SpoilerType | null`.
- `onAttachmentSpoilerChange(active, type)` vira `onAttachmentSpoilerChange(id, type | null)`.
- `setAttachmentSpoiler()` sai do controlador e do componente React.
- O marcador `::tottem-attachment-spoiler:<tipo>::`, que vale para todos os anexos de uma vez, deixa de ser usado.

## 7. O botão de emojis volta para o lado do "Mencionar alguém"

**Hoje** ele está na barra de formatação, depois de "Cor do texto" (`src/composer.ts`, `emojiButton`).

**O que fazer:**
- Voltar o botão para a fileira de ações, à direita do botão "Mencionar alguém", com o mesmo estilo (`chat-composer__icon-button chat-composer__action`).
- Clicar continua só chamando `onRequestEmoji(botão)`, sem abrir nada na biblioteca.
- Atualizar o teste que procura o botão na barra e o README.

## 8. O botão "Enviar mensagem" só no modo celular

**Hoje** ele aparece sempre (`sendButton`, `.chat-composer__send`).

**O que fazer:**
- Mostrar o botão só no modo celular.
- No computador, enviar continua com Enter.
- Esconder o botão também da leitura de tela no computador (`display: none`), sem quebrar o atalho Enter.
- Ver a decisão F: o que é o "modo celular".

## 9. Prévia do vídeo, do PDF e do texto na bandeja

**Hoje:**
- **Vídeo por link:**
  - a prévia aparece quando o endereço abre como vídeo (testado com `https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4`);
  - quando o anexo cai como arquivo, aparece só o ícone.

  Causas prováveis:
  - o link é de uma página (YouTube, Google Drive) e não do arquivo de vídeo;
  - o servidor demora mais que os 10 s do `inspectLink`;
  - o endereço não tem extensão, e a tentativa como imagem vem antes.

  **Peça ao usuário o link que falhou** antes de corrigir.
- **PDF e texto:** só o ícone com a extensão.

**O que fazer:**
- **Vídeo:**
  - reproduzir o erro com o link do usuário e corrigir a causa;
  - se for um link de página do YouTube, mostrar a miniatura do vídeo (ver a decisão G).
- **PDF:** mostrar a primeira página como miniatura.
- **Texto** (`.txt`, `.md`, `.csv`, `.json`…): mostrar as primeiras linhas do arquivo na miniatura, em fonte monoespaçada.
- Se o site não permitir ler o arquivo (CORS), a miniatura volta para o ícone, sem erro.
- Ver a decisão G.

## 10. Sair o painel de membros da demonstração

Remover a `aside.members-panel` da direita, com a segunda instância do compositor e a conversa direta de exemplo:
- `demo/index.html`;
- `demo/demo.ts`: `side-composer`, `sideList`, `sidePending` e `SIDE_DRAFT_KEY`;
- `demo/demo.css`: o layout de duas colunas vira uma coluna;
- o README: o item "uma segunda instância do compositor num painel estreito".

O teste do layout estreito (cerca de 320 px) passa a ser feito redimensionando a janela.

---

## Decisões em aberto (responda antes de começar)

- **A. Alcance do item 1.** O efeito do vídeo vale só para a mídia (imagem e vídeo, na bandeja e no histórico)? Ou o texto oculto também muda (partículas brancas e maiores, em vez da cor do texto)?
  - Recomendo: **só a mídia**. O texto fica como o do fórum.
- **B. Editar imagem de outro site.** Aceita que a edição funcione só quando o site permite (CORS), com um aviso nos outros casos? A outra saída é o app passar por um servidor próprio (proxy) que baixa a imagem.
  - Recomendo: **CORS, com aviso**. O proxy fica para o TottemCamp, se for preciso.
- **C. Olho nos arquivos.** O item 3 fala de imagem e vídeo; o item 6 fala de "arquivo, vídeo ou imagem". PDF e texto também ganham o olho? Se sim, o efeito seria borrar a miniatura da primeira página ou das primeiras linhas.
  - Recomendo: **sim, em todos**, para cada anexo poder ser marcado.
- **D. Formato do ocultar por anexo.** Pode mudar a API?
  - `spoiler` em cada anexo;
  - `onAttachmentSpoilerChange(id, tipo | null)`;
  - sai `setAttachmentSpoiler`;
  - o compositor para de usar o marcador `::tottem-attachment-spoiler:…::`, mas `parseMessage` continua lendo o marcador nas mensagens antigas.

  Isso quebra o código atual do TottemCamp nesses pontos.
  - Recomendo: **sim**, com a leitura das mensagens antigas mantida.
- **E. O que o botão da barra oculta.** Texto, menções, emojis e links já entram no trecho oculto. O bloco de código e o bloco retrátil também devem poder ser ocultos?
  - Recomendo: **só o que é inline** (texto, menções, emojis e links). Bloco de código e bloco retrátil não.
- **F. O que é "modo celular" (item 8).** Aparelho de toque (`pointer: coarse`), largura de tela pequena, ou os dois?
  - Recomendo: **os dois**. O botão aparece em aparelho de toque **ou** com a caixa estreita (até 520 px, a mesma quebra que o layout já usa).
- **G. Prévia do PDF e do texto (item 9).**
  - A primeira página do PDF precisa da biblioteca pdf.js. Ela seria carregada só quando o primeiro PDF aparecer, como o Shiki, e ficaria fora do `dist`. Pode adicionar?
  - O texto é lido com `fetch` e depende de CORS.
  - Link de página do YouTube: mostrar a miniatura pública do vídeo (`img.youtube.com`)? Isso carrega uma imagem de terceiros.
  - Recomendo: **pdf.js com carregamento sob demanda**, **texto com `fetch`** e **miniatura do YouTube só quando o link for do YouTube**.
- **H. Onde fica a mídia oculta do histórico (item 4).** O histórico é do app (a demonstração). A biblioteca pode exportar um ajudante (por exemplo, `createMediaSpoiler`) que monta o borrão, as partículas, a caixa do rótulo e o olho, para o TottemCamp usar igual?
  - Recomendo: **sim, exportar o ajudante** e usá-lo na demonstração.

## Testes (padrão do projeto: Vitest + jsdom)

1. O olho de cada cartão abre o menu; escolher um tipo chama `onAttachmentSpoilerChange(id, tipo)`; "Remover ocultar" chama com `null`; Esc fecha o menu.
2. Os tipos são por anexo: dois cartões com tipos diferentes mostram os dois estados.
3. O grupo "Aviso nos anexos" não existe mais.
4. O lápis aparece em imagem pronta, também quando ela vem por link. Se o site bloquear, aparece o aviso.
5. O botão de emojis fica na fileira de ações, logo depois de "Mencionar alguém".
6. O botão Enviar só aparece no modo celular, e Enter continua enviando.
7. A prévia do texto mostra as primeiras linhas. Sem CORS, volta para o ícone.
8. A prévia do PDF chama o pdf.js só quando há PDF. Simular o pdf.js no teste.
9. O ajudante da mídia oculta: o olho alterna `aria-pressed`, tira e põe o borrão e a caixa do rótulo, e o vídeo oculto não toca.
10. Os testes atuais que usam `setAttachmentSpoiler`, o grupo de aviso ou o emoji na barra são atualizados.

## Verificação manual na demonstração

- A mídia oculta, na bandeja e no histórico, está parecida com o vídeo de referência: borrão forte, partículas brancas densas, e nada muda com o mouse.
- O olho de cada anexo funciona, e cada anexo tem o seu tipo.
- O histórico mostra a caixa arredondada com o tipo, e o olho mostra e esconde de novo.
- O lápis aparece numa imagem por link e salva (com uma imagem de site que permite CORS).
- O emoji está ao lado da menção.
- O botão Enviar some no computador e aparece no modo celular (simular 375 px de largura).
- A bandeja mostra a prévia de um vídeo, de um PDF e de um `.txt` por link.
- O painel de membros não aparece mais.
- O console não tem erros.
