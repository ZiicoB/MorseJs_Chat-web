/**
 * Camada React do compositor (importada à parte: `tottem-chat-composer/react`).
 *
 * O compositor é criado uma única vez num useEffect e destruído ao desmontar. As funções
 * mais recentes chegam por useRef, sem recriar o compositor a cada render. O estado que o
 * app controla (anexos, resposta, edição, avisos…) é repassado pelos métodos `set…`.
 *
 * Opções de estrutura (id, folds, maxLength, accept, textColors, translate e a presença
 * dos botões opcionais) valem na montagem; para trocá-las, mude a `key` do componente.
 */

import { useEffect, useRef, type Ref } from 'react';
import { createChatComposer } from '../composer';
import type { SpoilerType } from '../format/message';
import type { ChatComposerController, ChatComposerOptions, ComposerAttachment, MentionOption } from '../types';

export interface ChatComposerProps extends ChatComposerOptions {
  className?: string | undefined;
  attachments?: readonly ComposerAttachment[] | undefined;
  attachmentSpoiler?: { active: boolean; type: SpoilerType } | undefined;
  reply?: { authorName: string; content: string } | null | undefined;
  editing?: string | null | undefined;
  feedback?: string | null | undefined;
  notice?: string | null | undefined;
  disabled?: boolean | undefined;
  mentionOptions?: readonly MentionOption[] | undefined;
  ref?: Ref<ChatComposerController | null> | undefined;
}

type CallbackKey = {
  [K in keyof ChatComposerOptions]-?: NonNullable<ChatComposerOptions[K]> extends (...args: never[]) => unknown ? K : never;
}[keyof ChatComposerOptions];

const OPTIONAL_CALLBACKS = [
  'onChange', 'onTyping', 'onAddFiles', 'onRemoveAttachment', 'onPreviewAttachment', 'onEditedImage',
  'onAttachmentSpoilerChange', 'onRequestEmoji', 'onRequestGif', 'onRequestCode', 'onCreatePoll',
  'onCancelReply', 'onCancelEditing',
] as const satisfies readonly Exclude<CallbackKey, 'onSubmit' | 'translate'>[];

function assignRef<T>(ref: Ref<T | null> | undefined, value: T | null): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}

export function ChatComposer(props: ChatComposerProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ChatComposerController | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const initial = latest.current;
    const options: ChatComposerOptions = {
      id: initial.id,
      ariaLabel: initial.ariaLabel,
      placeholder: initial.placeholder,
      lang: initial.lang,
      initialValue: initial.initialValue,
      maxLength: initial.maxLength,
      maxAttachments: initial.maxAttachments,
      accept: initial.accept,
      textColors: initial.textColors,
      mentionOptions: initial.mentionOptions,
      folds: initial.folds,
      translate: initial.translate ? (text, params) => latest.current.translate ? latest.current.translate(text, params) : text : undefined,
      onSubmit: message => latest.current.onSubmit(message),
    };
    const target = options as unknown as Record<string, unknown>;
    for (const key of OPTIONAL_CALLBACKS) {
      if (!initial[key]) continue;
      // Sempre chama a versão mais recente da função.
      target[key] = (...args: unknown[]): unknown => {
        const current = latest.current[key] as ((...values: unknown[]) => unknown) | undefined;
        return current?.(...args);
      };
    }
    const controller = createChatComposer(host, options);
    controllerRef.current = controller;
    assignRef(initial.ref, controller);
    const state = latest.current;
    if (state.attachments) controller.setAttachments(state.attachments);
    if (state.attachmentSpoiler) controller.setAttachmentSpoiler(state.attachmentSpoiler.active, state.attachmentSpoiler.type);
    if (state.reply) controller.setReply(state.reply);
    if (state.editing) controller.setEditing(state.editing);
    if (state.feedback) controller.setFeedback(state.feedback);
    if (state.notice) controller.setNotice(state.notice);
    if (state.disabled) controller.setDisabled(true);
    return () => {
      assignRef(latest.current.ref, null);
      controllerRef.current = null;
      controller.destroy();
    };
  }, []);

  const { attachments, attachmentSpoiler, reply, editing, feedback, notice, disabled, mentionOptions, ariaLabel, placeholder } = props;

  useEffect(() => { if (attachments) controllerRef.current?.setAttachments(attachments); }, [attachments]);
  useEffect(() => {
    if (attachmentSpoiler) controllerRef.current?.setAttachmentSpoiler(attachmentSpoiler.active, attachmentSpoiler.type);
  }, [attachmentSpoiler?.active, attachmentSpoiler?.type]);
  useEffect(() => { controllerRef.current?.setReply(reply ?? null); }, [reply]);
  useEffect(() => { controllerRef.current?.setEditing(editing ?? null); }, [editing]);
  useEffect(() => { controllerRef.current?.setFeedback(feedback ?? null); }, [feedback]);
  useEffect(() => { controllerRef.current?.setNotice(notice ?? null); }, [notice]);
  useEffect(() => { controllerRef.current?.setDisabled(disabled === true); }, [disabled]);
  useEffect(() => { if (mentionOptions) controllerRef.current?.setMentionOptions(mentionOptions); }, [mentionOptions]);
  useEffect(() => {
    const editor = controllerRef.current?.editor;
    if (!editor) return;
    editor.setAttribute('aria-label', ariaLabel);
    editor.setAttribute('data-placeholder', placeholder);
  }, [ariaLabel, placeholder]);

  return <div ref={hostRef} className={props.className} />;
}

export default ChatComposer;
export type { ChatComposerController, ChatComposerOptions, ComposerAttachment, MentionOption, SpoilerType };
