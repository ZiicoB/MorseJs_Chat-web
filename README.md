# TottemCamp · Chat Web

Versão independente do compositor do Editor-Web para mensagens de comunidades. Segue o layout da referência, com campo de mensagem na parte superior e formatação abaixo, mantendo o grafite e o roxo `#7A52FF` do projeto. O seletor de cores foi reutilizado do Editor-Web.

## Executar

Com Node.js 20 ou superior, abra um terminal nesta pasta:

```sh
npm start
```

Abra http://localhost:3001. Não é necessário instalar dependências. Para usar outra porta, defina a variável de ambiente `PORT`. `npm run check` verifica a sintaxe dos arquivos JavaScript.

## Recursos

- Negrito, itálico, sublinhado, tachado, listas em um único menu, citação, código e seletor de cores. A formatação ativa destaca apenas o símbolo, e a seleção mista é indicada por uma linha roxa abaixo do botão.
- **Cor do texto** abre a barra compacta com oito amostras do Editor-Web. O pincel abre o seletor completo; o botão **Restaurar cor padrão** faz o texto acompanhar o tema. A seleção é preservada entre os painéis; cancelar não altera o texto.
- O botão de emoji permanece visível e desativado, sem painel nem sistema de emojis. A busca de membros para menção usa Ana, Bruno e Camila como exemplos substituíveis.
- Blocos retráteis com título e conteúdo editáveis, recolher/expandir e excluir, adaptados do Editor-Web. O rascunho preserva os blocos recolhidos e o conteúdo pode ser expandido na mensagem enviada.
- Até cinco anexos de 10 MB cada. Aceita seletor de arquivos, arrastar e soltar e imagens da área de transferência.
- Os anexos aparecem em cartões acima do campo de mensagem, com uma área tracejada para adicionar mais. Cada cartão mostra a miniatura da imagem ou o ícone com a extensão, o nome, o tamanho e os botões **Visualizar** e **Remover**. A prévia abre PDF, vídeo, áudio e arquivos de texto; outros tipos oferecem o download.
- Um clique na miniatura ou em **Visualizar** abre o editor de imagens adaptado do Editor-Web: zoom, movimentação, desenho, texto, formas, cores, seleção, borracha e desfazer/refazer. Ao fechar com alterações pendentes, escolha salvar, descartar ou continuar. **Salvar** gera um PNG com as marcações, atualiza a miniatura e substitui o arquivo enviado. O original e os objetos de marcação permanecem em memória para reedição durante a sessão. GIFs editados se tornam imagens estáticas PNG. O limite de 10 MB também é verificado ao salvar.
- Enter envia; Shift + Enter insere uma quebra. A composição de caracteres por IME é respeitada.
- Após um envio bem-sucedido, a barra de edição fica desabilitada e sem formatações ativas até o início do próximo texto. A próxima mensagem começa sem herdar a formatação anterior; falhas no envio preservam o conteúdo e a edição.
- Dentro de uma citação, duas combinações consecutivas de Shift + Enter saem da citação na próxima linha. Backspace em uma linha citada vazia remove a citação dessa linha, preservando as anteriores e posteriores. Listas e citações vazias ocultam o placeholder e são preservadas no rascunho.
- Rascunho do texto e menções salvo por canal no navegador. Anexos ficam somente em memória, com aviso ao sair.
- Tema claro/escuro, layout responsivo, nomes acessíveis nos botões e navegação dos painéis por teclado.
- Contador informativo abaixo dos botões de envio quando o texto ultrapassa 250 caracteres, incluindo o conteúdo dos blocos recolhidos. Emojis compostos contam como um caractere. Não impõe limite de envio.
- Barras de rolagem roxas no histórico da conversa e no campo da mensagem.

O envio padrão é uma **demonstração local**: mostra a mensagem na página, sem servidor de chat, upload ou comunicação entre pessoas. Mensagens da prévia desaparecem ao recarregar. O rascunho de texto é mantido.

## Conectar ao chat da comunidade

### Histórico e apresentação das mensagens

`dist/message-list.js` é o renderizador compartilhado do histórico; `dist/messages.css` concentra seus estilos. A demonstração e as mensagens recebidas usam a mesma estrutura. O projeto contém uma única tela de canal; ainda não existem telas independentes de voz, conversas particulares, grupos ou um motor de virtualização. O componente pode ser montado em qualquer desses contextos, com `contextId` diferente para cada conversa.

Cada mensagem usa `padding: 2px 20px 2px 64px`. O avatar mede 40 × 40 px e fica a 10 px da esquerda, alinhado ao cabeçalho. Nome e conteúdo começam a 64 px; cabeçalho e texto usam linha de 22 px. A mensagem curta mede 48 px e as continuações de uma linha, 26 px. Apenas o início de grupo recebe a margem externa de 17 px. Não há altura fixa nas mensagens. As variáveis CSS `--message-font-size` e `--message-line-height` permitem ampliar a tipografia além do zoom do navegador.

O agrupamento considera o ID do autor, o contexto, o dia no fuso exibido e o intervalo entre mensagens consecutivas, de até dez minutos inclusive. Respostas com `replyTo`, mensagens com `isQuotedReply` e conteúdos com `blockquote` iniciam grupos. Os estados são classes e atributos explícitos; não dependem de `:first-child` nem do contêiner que envolve cada item.

A API pública aceita mensagens em ordem cronológica:

```js
window.chatComposer.setMessages([
  {
    id: 'mensagem-1', contextId: 'canal:geral',
    author: { id: 'ana', name: 'Ana', initials: 'AN' },
    createdAt: '2026-11-06T12:00:00Z', text: 'Olá, comunidade!',
  },
  {
    id: 'mensagem-2', contextId: 'canal:geral',
    author: { id: 'bruno', name: 'Bruno' },
    createdAt: '2026-11-06T12:01:00Z', text: 'Vamos conversar.',
    replyTo: { id: 'mensagem-1', authorName: 'Ana', text: 'Olá, comunidade!' },
    reactions: [{ emoji: '💜', count: 3 }],
  },
]);
window.chatComposer.appendMessage(novaMensagem);
window.chatComposer.prependMessages(mensagensAnteriores);
```

O conteúdo pode usar `text` ou `html`; o HTML é sanitizado pelo compositor. Os anexos da aplicação continuam no formato `{ file: File, url }`, com os mesmos eventos de prévia e edição. As reações fornecidas nos dados são exibidas como contadores, sem implementar serviço de reações. `author.avatarUrl` pode substituir as iniciais por uma imagem.

`prependMessages` preserva a posição da mensagem visível e recalcula a fronteira de agrupamento. Mensagens novas não deslocam o histórico quando o leitor está longe do final; o envio local continua levando ao final. Para uma janela virtual ou página que omita mensagens anteriores, passe `{ previousMessage: mensagemAnteriorAJanela }` a `setMessages` ou `prependMessages`. Assim, o primeiro item renderizado pode ser uma continuação. IDs repetidos são ignorados.

### Verificações

`npm test` executa os testes de agrupamento. Para conferir as medidas e os cenários de histórico no navegador, execute `node tests/preview-server.mjs` e abra http://localhost:3002. Essa página separada testa mensagem curta, várias linhas, respostas, anexos, reações, nome/link extensos, carregamento de anteriores, contêineres de uma janela virtual e zoom CSS simulado de 200%. Não é uma rota da aplicação publicada.

Após carregar `chat.js`, configure a API pública:

```js
window.chatComposer.setChannel('geral');
window.chatComposer.setMembers([
  { id: 'usuario-123', name: 'Adriana' },
  { id: 'usuario-456', name: 'João' },
]);

window.chatComposer.setSendHandler(async message => {
  const body = new FormData();
  body.append('message', JSON.stringify({
    id: message.id,
    channel: message.channel,
    html: message.html,
    text: message.text,
    mentions: message.mentions,
    createdAt: message.createdAt,
  }));
  message.files.forEach(file => body.append('files', file));
  // Substitua pelo endpoint autenticado da sua aplicação.
  const response = await fetch('/api/messages', { method: 'POST', body });
  if (!response.ok) throw new Error('Falha no envio');
});
```

A função de envio substitui a prévia local e deve resolver somente quando a aplicação aceitar a mensagem. Em caso de rejeição, o compositor mantém texto e anexos para nova tentativa. Durante o envio, os controles ficam bloqueados. O evento `chat:send`, emitido em `document` com o payload em `event.detail`, informa envios concluídos. Use `setSendHandler(null)` para voltar à demonstração.

Menções são inseridas como texto visível; seus IDs são incluídos no payload quando esse texto ainda aparece na mensagem. A aplicação deve validar os destinatários e as permissões. A troca de canal mantém rascunhos separados; conclua o envio ou remova os anexos antes de trocar.

O HTML colado e o rascunho restaurado passam por uma lista de elementos e atributos permitidos. A aplicação receptora também deve validar e sanitizar o conteúdo no servidor, autenticar o autor, verificar acesso ao canal e armazenar anexos. O servidor local incluído serve somente os arquivos estáticos, sem endpoint `/api/messages`.

## Arquivos

- `dist/index.html`: estrutura da página e do compositor.
- `dist/chat.css`: layout e temas, com variáveis de cores na raiz.
- `dist/chat.js`: edição, seleção, anexos, rascunho, prévia e API de integração.
- `dist/message-list.js` e `dist/messages.css`: renderização compartilhada, agrupamento e medidas do histórico.
- `dist/color-picker.js` e `dist/color-picker.css`: seletor reutilizado do Editor-Web.
- `dist/image-viewer.js` e `dist/image-viewer.css`: cópia adaptada da tela de edição de imagens do Editor-Web, com rasterização das marcações para envio.
- `server.mjs`: servidor HTTP local, na porta 3001 por padrão.

Os arquivos de `dist` são fontes editáveis, seguindo a organização do Editor-Web; esta versão não precisa de build. O editor usa `contenteditable` e os comandos de edição nativos (`execCommand`), assim como o projeto original. Confira o comportamento nos navegadores usados pela comunidade antes de integrar em produção.
