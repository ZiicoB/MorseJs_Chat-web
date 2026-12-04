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
  /** Miniatura local (object URL) feita pelo app. */
  previewUrl?: string | undefined;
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
  /** Padrão 10. */
  maxAttachments?: number | undefined;
  /** Extensões aceitas pelo seletor de arquivos. */
  accept?: string | undefined;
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

  /** Arquivos escolhidos, colados ou soltos na caixa. O app valida, analisa e chama setAttachments. */
  onAddFiles?: ((files: File[]) => void) | undefined;
  onRemoveAttachment?: ((id: string) => void) | undefined;
  onPreviewAttachment?: ((id: string) => void) | undefined;
  /** Imagem marcada no editor de imagens: o app troca o arquivo e analisa de novo. */
  onEditedImage?: ((id: string, image: Blob) => void) | undefined;
  /** Spoiler dos anexos da mensagem. */
  onAttachmentSpoilerChange?: ((active: boolean, type: SpoilerType) => void) | undefined;

  /** Sem elas, o botão correspondente não aparece. */
  onRequestEmoji?: ((anchor: HTMLButtonElement) => void) | undefined;
  onRequestGif?: ((anchor: HTMLButtonElement) => void) | undefined;
  onRequestCode?: ((seed: string) => void) | undefined;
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
  setAttachmentSpoiler(active: boolean, type: SpoilerType): void;
  setReply(reply: { authorName: string; content: string } | null): void;
  /** Faixa "Editando mensagem". */
  setEditing(label: string | null): void;
  /** Erro no topo da caixa (role="alert"). */
  setFeedback(message: string | null): void;
  /** Aviso neutro (modo lento, contagem). */
  setNotice(message: string | null): void;
  setMentionOptions(options: readonly MentionOption[]): void;
  insertEmoji(emoji: EmojiInsert): void;
  /** "```linguagem:tema\ncódigo\n```" */
  insertCode(markdown: string): void;
  /** Última seleção dentro da caixa. */
  saved(): Range | null;
  destroy(): void;
}
