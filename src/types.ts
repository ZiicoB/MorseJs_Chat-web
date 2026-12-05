import type { SpoilerType } from './format/message';

export type { SpoilerType };

export interface MentionOption {
  id: string;
  name: string;
  kind: 'user' | 'role';
  username?: string | undefined;
  /** URL da foto. */
  avatar?: string | null | undefined;
  /** Cor do cargo (#rrggbb). */
  color?: string | null | undefined;
}

/** Anexo como o app o vê: o app analisa, modera e envia; o compositor só desenha. */
export interface ComposerAttachment {
  id: string;
  name: string;
  size: number;
  /** Miniatura local (object URL) feita pelo app, ou o próprio endereço do anexo por link. */
  previewUrl?: string | undefined;
  /** Tipo do anexo. Sem ele, imagem é reconhecida pela extensão do nome. */
  kind?: 'image' | 'video' | 'file' | undefined;
  /** Endereço do anexo por link: o cartão mostra o domínio no lugar do tamanho. */
  url?: string | undefined;
  /** Tipo de ocultar deste anexo (null ou ausente: visível). */
  spoiler?: SpoilerType | null | undefined;
  phase: 'analyzing' | 'uploading' | 'ready' | 'error';
  /** Mensagem para o usuário. */
  error?: string | undefined;
  /** Se o arquivo aceita marcar como spoiler. */
  canSpoil: boolean;
}

export interface TextColor { label: string; value: string }

export type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface SubmitMessage { value: string; text: string; mentions: string[] }

export interface EmojiInsert { text: string; imageUrl?: string; label?: string }

export interface ChatComposerOptions {
  /** id do elemento editável. */
  id: string;
  ariaLabel: string;
  placeholder: string;
  /** Padrão 'pt-BR'. */
  lang?: string | undefined;
  /** Texto no formato gravado. */
  initialValue?: string | undefined;
  /** Limite do plano, em caracteres (grafemas) do texto gravado. */
  maxLength?: number | undefined;
  textColors?: ReadonlyArray<TextColor> | undefined;
  mentionOptions?: readonly MentionOption[] | undefined;
  translate?: Translate | undefined;
  /** Bloco retrátil (extensão do formato ainda não aceita pelo TottemCamp). Padrão false. */
  folds?: boolean | undefined;

  /** Enter (sem Shift) ou o botão Enviar. Resolve quando o app aceitou; rejeita para manter o texto. */
  onSubmit(message: SubmitMessage): Promise<void>;
  onChange?: ((value: string) => void) | undefined;
  /** No máximo a cada 2,5 s enquanto a pessoa digita. */
  onTyping?: (() => void) | undefined;

  /**
   * O clipe abre "Anexar por link". Ao confirmar, o app recebe o endereço (só http/https) e o
   * nome, e mostra o anexo com `setAttachments` (use `inspectLink` para descobrir o tipo).
   * Sem esta opção, o link entra no texto da mensagem.
   */
  onAttachLink?: ((link: { url: string; name: string }) => void) | undefined;
  onRemoveAttachment?: ((id: string) => void) | undefined;
  /** Imagem marcada no editor de imagens: o app troca o arquivo e analisa de novo. */
  onEditedImage?: ((id: string, image: Blob) => void) | undefined;
  /**
   * Buscador de imagens do servidor do app. Muitos sites não deixam o navegador salvar uma cópia
   * desenhada da imagem (CORS); para marcar essas imagens, o editor baixa por este endereço.
   * Exemplo: `url => '/api/imagem?url=' + encodeURIComponent(url)`. Sem ele, essas imagens não abrem.
   */
  imageProxy?: ((url: string) => string) | undefined;
  /**
   * O olho de um anexo: a pessoa escolheu Spoiler, Sensível ou 18+ (ou null, para tirar).
   * O app guarda o tipo no anexo e redesenha com `setAttachments`. Sem esta opção, não há olho.
   */
  onAttachmentSpoilerChange?: ((id: string, type: SpoilerType | null) => void) | undefined;

  /** Sem elas, o botão correspondente não aparece. */
  onRequestEmoji?: ((anchor: HTMLButtonElement) => void) | undefined;
  /**
   * Janela de código do app. `seed` é o texto selecionado (bloco novo) ou o código do bloco
   * em edição; `existing` traz a linguagem e o tema do bloco em edição, ou `null` num bloco
   * novo. O app responde com `insertCode(markdown)` ou `cancelCode()`. Sem ela, o compositor
   * abre a janela "Inserir Bloco de Código" dele.
   */
  onRequestCode?: ((seed: string, existing: { language: string; theme: string } | null) => void) | undefined;
  onCreatePoll?: (() => void) | undefined;
  onCancelReply?: (() => void) | undefined;
  onCancelEditing?: (() => void) | undefined;
}

export interface ChatComposerController {
  editor: HTMLDivElement;
  getValue(): string;
  /** Lê pela lista de permissões. */
  setValue(value: string): void;
  /** Depois do envio: vazio e sem formatação herdada. */
  clear(): void;
  focus(): void;
  /** Caracteres (grafemas) do texto gravado. */
  getLength(): number;
  setDisabled(disabled: boolean): void;
  setAttachments(items: readonly ComposerAttachment[]): void;
  setReply(reply: { authorName: string; content: string } | null): void;
  /** Faixa "Editando mensagem". */
  setEditing(label: string | null): void;
  /** Erro no topo da caixa (role="alert"). */
  setFeedback(message: string | null): void;
  /** Aviso neutro (modo lento, contagem). */
  setNotice(message: string | null): void;
  setMentionOptions(options: readonly MentionOption[]): void;
  insertEmoji(emoji: EmojiInsert): void;
  /** "```linguagem:tema\ncódigo\n```". Depois de `onRequestCode` de um bloco em edição, troca esse bloco. */
  insertCode(markdown: string): void;
  /** O app fechou a janela de código sem inserir. */
  cancelCode(): void;
  /** Última seleção dentro da caixa. */
  saved(): Range | null;
  destroy(): void;
}
