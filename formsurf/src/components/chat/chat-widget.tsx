"use client";

import type { FileUIPart } from "ai";
import {
  AlertCircleIcon,
  CopyIcon,
  PaperclipIcon,
  RefreshCcwIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteUploadedFile,
  uploadFile as uploadFileAction,
} from "@/app/actions/upload";
import {
  Attachment,
  AttachmentHoverCard,
  AttachmentHoverCardContent,
  AttachmentHoverCardTrigger,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
} from "@/components/ai-elements/attachments";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputHeader,
  type PromptInputMessage,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputAttachments,
} from "@/components/ai-elements/prompt-input";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSuggestionReview } from "@/hooks/use-suggestion-review";
import { UPLOAD_ACCEPT } from "@/lib/uploads/config";
import { Suggestion, Suggestions } from "../ai-elements/suggestion";
import { ToolStatusBadge } from "../ai-elements/tool";
import { AssistantIcon } from "./assistant-icon";
import { useFormChat } from "./chat-provider";
import { MessageSources } from "./message-sources";
import { SuggestionReviewCTA } from "./suggestion-review-cta";
import { ThinkingMessage } from "./thinking-message";

/** Error carrying i18n key and params from a failed upload. */
class UploadError extends Error {
  readonly errorKey: string;
  readonly errorParams?: Record<string, string | number>;

  constructor(key: string, params?: Record<string, string | number>) {
    super(key);
    this.errorKey = key;
    this.errorParams = params;
  }
}

/**
 * Upload a file to the server via server action.
 * Fetches the blob URL to get file data, then calls the upload action.
 */
async function uploadFile(
  file: { id: string; url: string; filename?: string; mediaType?: string },
  conversationId: string,
): Promise<string> {
  // Fetch blob URL to get file data
  const response = await fetch(file.url);
  const blob = await response.blob();

  const formData = new FormData();
  formData.append(
    "file",
    new File([blob], file.filename ?? "file", { type: file.mediaType }),
  );
  formData.append("id", conversationId);

  const result = await uploadFileAction(formData);

  if (!result.success) {
    throw new UploadError(result.errorKey, result.errorParams);
  }

  return result.url;
}

const UPLOAD_ERROR_KEYS = new Set([
  "UPLOAD_FILE_REQUIRED",
  "UPLOAD_READ_FAILED",
  "UPLOAD_DETECTION_FAILED",
  "UPLOAD_TYPE_NOT_ALLOWED",
  "UPLOAD_TOO_LARGE",
  "UPLOAD_INVALID_ID",
  "UPLOAD_EXTRACTION_FAILED",
  "UPLOAD_FAILED",
]);

const KNOWN_ERROR_KEYS = new Set([
  "errors.contextOverflow",
  "errors.streamFailed",
]);

const VISIBLE_SUGGESTIONS = 2;

// The composer shares a fixed-height sheet with the message log on phones, so
// its floors stay small until the `lg` rail has the room to spend on them.
const promptInputClassName =
  "[&_[data-slot=input-group]]:min-h-24 lg:[&_[data-slot=input-group]]:min-h-32 [&_[data-slot=input-group]]:rounded-xl [&_[data-slot=input-group]]:border-digg-pink-50 [&_[data-slot=input-group]]:bg-white [&_[data-slot=input-group]]:shadow-none [&_[data-slot=input-group]]:has-[[data-slot=input-group-control]:focus-visible]:border-digg-pink-50 [&_[data-slot=input-group]]:has-[[data-slot=input-group-control]:focus-visible]:ring-digg-pink-25/40";

const PromptInputAttachmentsDisplay = ({
  uploading,
  failedUploads,
}: {
  uploading: Set<string>;
  failedUploads: Map<
    string,
    { key: string; params?: Record<string, string | number> }
  >;
}) => {
  const attachments = usePromptInputAttachments();
  const tErrors = useTranslations("common.errors");

  if (attachments.files.length === 0) {
    return null;
  }
  return (
    <Attachments variant="inline">
      {attachments.files.map((attachment) => {
        const isImage = attachment.mediaType?.startsWith("image/");
        const errorInfo = failedUploads.get(attachment.id);
        const content = (
          <Attachment
            className={errorInfo ? "ring-1 ring-destructive" : undefined}
            data={attachment}
            key={attachment.id}
            onRemove={() => {
              attachments.remove(attachment.id);
            }}
          >
            <AttachmentPreview />
            <AttachmentInfo />
            {errorInfo && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <AlertCircleIcon className="size-3.5 shrink-0 text-destructive" />
                </TooltipTrigger>
                <TooltipContent side="top">
                  {tErrors(
                    UPLOAD_ERROR_KEYS.has(errorInfo.key)
                      ? errorInfo.key
                      : "UPLOAD_FAILED",
                    errorInfo.params,
                  )}
                </TooltipContent>
              </Tooltip>
            )}
            <AttachmentRemove />
            {uploading.has(attachment.id) && (
              <div className="absolute inset-0 flex items-center justify-center rounded bg-background/50">
                <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            )}
          </Attachment>
        );

        // Wrap images with hover card for preview
        if (isImage && attachment.url) {
          return (
            <AttachmentHoverCard key={attachment.id}>
              <AttachmentHoverCardTrigger asChild>
                {content}
              </AttachmentHoverCardTrigger>
              <AttachmentHoverCardContent>
                {/* biome-ignore lint/performance/noImgElement: not next/image:ing this. */}
                <img
                  alt={attachment.filename || "Preview"}
                  className="max-h-48 max-w-64 rounded object-contain"
                  src={attachment.url}
                />
              </AttachmentHoverCardContent>
            </AttachmentHoverCard>
          );
        }

        return content;
      })}
    </Attachments>
  );
};

/**
 * Create a unique key for a file based on filename and mediaType.
 * Used to match files between attachment state (has id) and onSubmit (no id).
 */
function getFileKey(file: { filename?: string; mediaType?: string }): string {
  return `${file.filename ?? "unknown"}:${file.mediaType ?? "unknown"}`;
}

/**
 * Inner component that handles file uploads via useEffect.
 * Must be inside PromptInputProvider to access attachments.
 */
const ChatInputWithUpload = ({
  conversationId,
  onSubmit,
  input,
  setInput,
  status,
  stop,
  chatError,
  clearChatError,
}: {
  conversationId: string;
  onSubmit: (
    message: PromptInputMessage,
    uploadedUrls: Map<string, string>,
  ) => void;
  input: string;
  setInput: (value: string) => void;
  status: ReturnType<typeof useFormChat>["status"];
  stop: ReturnType<typeof useFormChat>["stop"];
  chatError: string | null;
  clearChatError: () => void;
}) => {
  const t = useTranslations("chat");
  const attachments = usePromptInputAttachments();
  // Map from fileKey (filename:mediaType) to server URL
  const uploadedUrls = useRef(new Map<string, string>());
  // Set of file IDs currently being uploaded (for UI indicator)
  const [uploading, setUploading] = useState(new Set<string>());
  // Map of file IDs that failed upload to their i18n error info
  const [failedUploads, setFailedUploads] = useState(
    new Map<
      string,
      { key: string; params?: Record<string, string | number> }
    >(),
  );
  // Track which file IDs have been processed to avoid re-uploading
  const processedIds = useRef(new Set<string>());

  // Upload files as they are added
  useEffect(() => {
    for (const file of attachments.files) {
      // Skip if already processed
      if (processedIds.current.has(file.id)) {
        continue;
      }

      // Mark as processed and uploading
      processedIds.current.add(file.id);
      setUploading((prev) => new Set(prev).add(file.id));

      const fileKey = getFileKey(file);

      // Upload the file
      uploadFile(file, conversationId)
        .then((serverUrl) => {
          uploadedUrls.current.set(fileKey, serverUrl);
          setUploading((prev) => {
            const next = new Set(prev);
            next.delete(file.id);
            return next;
          });
        })
        .catch((error) => {
          console.error("File upload failed:", error);
          // Remove from processed so user can retry after removing and re-adding
          processedIds.current.delete(file.id);
          setUploading((prev) => {
            const next = new Set(prev);
            next.delete(file.id);
            return next;
          });
          // Track the failure for UI display
          setFailedUploads((prev) => {
            const next = new Map(prev);
            next.set(
              file.id,
              error instanceof UploadError
                ? { key: error.errorKey, params: error.errorParams }
                : { key: "UPLOAD_FAILED" },
            );
            return next;
          });
        });
    }
  }, [attachments.files, conversationId]);

  // Clean up tracking when files are removed
  useEffect(() => {
    const currentIds = new Set(attachments.files.map((f) => f.id));
    const currentKeys = new Set(attachments.files.map((f) => getFileKey(f)));

    // Clean up processedIds
    for (const id of processedIds.current) {
      if (!currentIds.has(id)) {
        processedIds.current.delete(id);
      }
    }

    // Clean up uploadedUrls and delete from server
    for (const [key, serverUrl] of uploadedUrls.current.entries()) {
      if (!currentKeys.has(key)) {
        void deleteUploadedFile(serverUrl, conversationId).catch((err) =>
          console.error("Failed to delete uploaded file:", err),
        );
        uploadedUrls.current.delete(key);
      }
    }

    // Clean up failed uploads
    if (failedUploads.size > 0) {
      setFailedUploads((prev) => {
        let changed = false;
        const next = new Map(prev);
        for (const id of next.keys()) {
          if (!currentIds.has(id)) {
            next.delete(id);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
  }, [attachments.files, conversationId, failedUploads.size]);

  const handleSubmit = (message: PromptInputMessage) => {
    // Block submission while uploads are in progress or have failed
    if (uploading.size > 0 || failedUploads.size > 0) {
      return;
    }
    onSubmit(message, uploadedUrls.current);
    // Hand ownership of submitted files to the conversation: PromptInput's
    // post-submit clear() empties attachments.files, which would otherwise
    // trip the cleanup effect into deleting files the AI hasn't read yet.
    uploadedUrls.current.clear();
    processedIds.current.clear();
  };

  return (
    <>
      {chatError ? (
        <div
          role="alert"
          className="mb-2 flex items-start justify-between gap-2 rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <span>
            {t(
              KNOWN_ERROR_KEYS.has(chatError)
                ? chatError
                : "errors.streamFailed",
            )}
          </span>
          <button
            type="button"
            onClick={clearChatError}
            aria-label={t("errors.dismiss")}
            className="rounded p-1 hover:bg-destructive/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
          >
            <XIcon size={14} />
          </button>
        </div>
      ) : null}
      <PromptInput
        onSubmit={handleSubmit}
        globalDrop
        multiple
        accept={UPLOAD_ACCEPT}
        className={promptInputClassName}
      >
        <PromptInputHeader>
          <PromptInputAttachmentsDisplay
            failedUploads={failedUploads}
            uploading={uploading}
          />
        </PromptInputHeader>
        <PromptInputBody>
          <PromptInputTextarea
            onChange={(e) => {
              setInput(e.target.value);
            }}
            value={input}
            // max-h caps the field-sizing:content growth; without a smaller cap
            // here a long question grows the composer over the whole sheet.
            className="min-h-12 max-h-20 text-sm placeholder:text-digg-brown-100 lg:min-h-24 lg:max-h-48"
          />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputTools>
            <PromptInputButton
              onClick={() => attachments.openFileDialog()}
              title={t("addAttachment")}
              className="text-digg-brown-100 hover:text-brown-800"
            >
              <PaperclipIcon size={16} />
              <span className="sr-only">{t("addAttachment")}</span>
            </PromptInputButton>
          </PromptInputTools>
          <PromptInputSubmit
            onStop={() => void stop()}
            disabled={(!input && !status) || uploading.size > 0}
            status={status}
            className="size-8 rounded-md bg-digg-green-100 text-white hover:bg-digg-green-hover disabled:opacity-50"
          />
        </PromptInputFooter>
      </PromptInput>
      <p className="mt-2 text-center text-xs text-digg-brown-100 lg:mt-3">
        {t("aiDisclaimerText")}
      </p>
      <p className="mt-1 text-center text-[12px] leading-4 text-digg-brown-100">
        {t("aiModelAttribution")}
      </p>
    </>
  );
};

const ChatWidget = () => {
  const [input, setInput] = useState("");
  const [showAllSuggestions, setShowAllSuggestions] = useState(false);
  const tTools = useTranslations("chat.tools");
  const tSuggestion = useTranslations("suggestion");
  const {
    messages,
    sendMessage,
    stop,
    status,
    regenerate,
    suggestions,
    conversationId,
    chatError,
    clearChatError,
    isTurnActive,
  } = useFormChat();

  const t = useTranslations("chat");

  const lastAssistantMsg = messages.at(-1);
  const hasVisibleText =
    lastAssistantMsg?.role === "assistant" &&
    lastAssistantMsg.parts.some(
      (part) => part.type === "text" && part.text.trim().length > 0,
    );
  // aria-busy must stay true for the whole turn. A reply that calls a tool
  // arrives as several requests and `status` dips to ready in the gaps, so a
  // reader honouring aria-busy would speak the half-finished turn — the tool
  // activity and the suggestions notice, before any reply text exists.
  // `isTurnActive` comes from the chat's own finish reason (see
  // ./chat-provider.tsx) and spans the gaps.
  const isStreaming =
    status === "submitted" || status === "streaming" || isTurnActive;

  // The notice that field suggestions are ready. It is rendered at the end of
  // the transcript, inside the log, so aria-busy holds it back with the reply
  // and both are spoken in DOM order — reply first, then what to do about it.
  // Frozen when the batch arrives rather than following pendingCount, so
  // accepting suggestions one by one does not re-announce the whole notice;
  // the review flow narrates those itself.
  const { pendingCount } = useSuggestionReview();
  const [suggestionNotice, setSuggestionNotice] = useState("");
  const previousPendingCount = useRef(0);

  useEffect(() => {
    if (previousPendingCount.current === 0 && pendingCount > 0) {
      setSuggestionNotice(
        tSuggestion("suggestionsReady", { count: pendingCount }),
      );
    } else if (pendingCount === 0) {
      setSuggestionNotice("");
    }

    previousPendingCount.current = pendingCount;
  }, [pendingCount, tSuggestion]);
  const isThinking =
    status === "submitted" || (status === "streaming" && !hasVisibleText);

  const handleSubmit = useCallback(
    (message: PromptInputMessage, uploadedUrls: Map<string, string>) => {
      const hasText = Boolean(message.text);
      const hasAttachments = Boolean(message.files.length);
      if (!(hasText || hasAttachments)) {
        return;
      }

      // Replace blob/data URLs with server URLs using fileKey (filename:mediaType)
      const filesWithServerUrls = message.files.map((file) => {
        const fileKey = getFileKey(file);
        const serverUrl = uploadedUrls.get(fileKey);
        return serverUrl ? { ...file, url: serverUrl } : file;
      });

      void sendMessage({
        text: message.text || "Sent with attachments",
        files: filesWithServerUrls,
      });
      setInput("");
    },
    [sendMessage],
  );

  return (
    <div className="relative flex size-full flex-col overflow-hidden">
      <Conversation
        // The transcript is the live region: assistant text streams into it,
        // and aria-busy holds announcements until the reply is complete so
        // that the whole thing is read as one unit instead of token by token.
        // aria-atomic is explicit — the default, but load-bearing here, since
        // an atomic region would re-read the entire conversation on every
        // update. role="log" comes from ai-elements.
        aria-atomic="false"
        aria-busy={isStreaming}
        aria-label={t("conversation.ariaLabel")}
      >
        <ConversationContent className="gap-6">
          {messages.length === 0 && (
            <div className="flex flex-col items-center px-4 pt-8 pb-2 text-center">
              <AssistantIcon className="mb-5 text-digg-pink-50" />
              <h3 className="mb-3 text-base font-semibold text-brown-900">
                {t("conversation.noMessagesTitle")}
              </h3>
              <p className="max-w-xs text-sm leading-relaxed text-digg-brown-100">
                {t("conversation.noMessagesDescription")}
              </p>

              {suggestions && suggestions.length > 0 && (
                <Suggestions className="mt-8 w-full max-w-sm gap-3">
                  <p className="w-full text-sm font-medium text-brown-800">
                    {t("suggestedTitle")}
                  </p>
                  {(showAllSuggestions
                    ? suggestions
                    : suggestions.slice(0, VISIBLE_SUGGESTIONS)
                  ).map((suggestion) => (
                    <Suggestion
                      key={suggestion}
                      onClick={() => {
                        void sendMessage({ text: suggestion });
                      }}
                      suggestion={suggestion}
                      className="h-auto min-h-12 w-full max-w-full border-digg-brown-100 bg-white px-5 py-3 font-normal text-digg-green-100 hover:border-digg-black-100 hover:bg-white hover:text-digg-green-100"
                    />
                  ))}
                  {suggestions.length > VISIBLE_SUGGESTIONS &&
                    !showAllSuggestions && (
                      <button
                        type="button"
                        onClick={() => setShowAllSuggestions(true)}
                        className="mt-1 text-sm text-digg-green-100 underline underline-offset-2"
                      >
                        {t("showMoreSuggestions")}
                      </button>
                    )}
                </Suggestions>
              )}
            </div>
          )}

          {messages.map((message) => {
            // Collect file parts to render above the message
            const fileParts = message.parts.filter(
              (part): part is FileUIPart => part.type === "file",
            );

            return (
              <article data-role={message.role} key={message.id}>
                {/* Screen readers get no message boundaries otherwise: the
                    transcript is one undifferentiated run of text. A heading
                    per message makes each one reachable with heading
                    navigation, which needs no focus model — unlike role="feed"
                    and its arrow-key contract. Markdown headings inside a
                    reply render below this level (see MessageResponse). */}
                <h3 className="sr-only">
                  {message.role === "user"
                    ? t("conversation.userSaid")
                    : t("conversation.assistantSaidHeading")}
                </h3>
                {message.role === "assistant" && (
                  <MessageSources parts={message.parts} />
                )}
                {/* Render file attachments above user message */}
                {message.role === "user" && fileParts.length > 0 && (
                  <div className="mb-2 flex w-full justify-end">
                    <div className="w-full min-w-0 max-w-[95%]">
                      <Attachments variant="list">
                        {fileParts.map((file, i) => (
                          <Attachment
                            key={`${message.id}-file-${i.toString()}`}
                            data={{
                              ...file,
                              id: `${message.id}-file-${i.toString()}`,
                            }}
                          >
                            <AttachmentPreview />
                            <AttachmentInfo showMediaType />
                          </Attachment>
                        ))}
                      </Attachments>
                    </div>
                  </div>
                )}
                {message.parts.map((part, i) => {
                  switch (part.type) {
                    case "file":
                      // Already rendered above
                      return null;
                    case "tool-editFields":
                    case "tool-highlightFields":
                    case "tool-navigateForm":
                      return (
                        <div
                          key={`${message.id}-${i.toString()}`}
                          className="flex items-center gap-2 py-2 text-sm text-muted-foreground"
                        >
                          <WrenchIcon className="size-4" />
                          <span>{tTools(part.type.slice(5))}</span>
                          <ToolStatusBadge status={part.state} />
                        </div>
                      );
                    case "text":
                      return (
                        <Message key={`${message.id}-${i.toString()}`}>
                          <MessageContent>
                            <MessageResponse>{part.text}</MessageResponse>
                          </MessageContent>
                          {message.role === "assistant" &&
                            i === messages.length - 1 && (
                              <MessageActions>
                                <MessageAction
                                  onClick={() => void regenerate()}
                                  label="Retry"
                                >
                                  <RefreshCcwIcon className="size-3" />
                                </MessageAction>
                                <MessageAction
                                  onClick={() =>
                                    void navigator.clipboard.writeText(
                                      part.text,
                                    )
                                  }
                                  label="Copy"
                                >
                                  <CopyIcon className="size-3" />
                                </MessageAction>
                              </MessageActions>
                            )}
                        </Message>
                      );
                    case "reasoning":
                      return (
                        <Reasoning
                          key={`${message.id}-${i.toString()}`}
                          className="w-full"
                          isStreaming={
                            status === "streaming" &&
                            i === message.parts.length - 1 &&
                            message.id === messages.at(-1)?.id
                          }
                        >
                          <ReasoningTrigger />
                          <ReasoningContent>{part.text}</ReasoningContent>
                        </Reasoning>
                      );
                    default:
                      return null;
                  }
                })}
              </article>
            );
          })}
          {isThinking && <ThinkingMessage />}
          {suggestionNotice && <p className="sr-only">{suggestionNotice}</p>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      {/* The "Tänker …" indicator sits inside the log, so while aria-busy is
          true its arrival is held back with everything else — the wait would
          be silent, and by the time busy clears the indicator is gone. This
          region is outside the log, so it is the one thing that does speak
          between the question and the reply. Always rendered, because a live
          region has to exist before content is put into it. */}
      <p aria-live="polite" className="sr-only">
        {isThinking ? t("reasoning.thinking") : ""}
      </p>
      <SuggestionReviewCTA />
      <div
        // pb clears the iOS home indicator / Android gesture bar, which sit over
        // the sheet's bottom edge; env() resolves to 0px where there is no inset.
        className="grid shrink-0 gap-4 border-t border-brown-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pt-4 lg:pb-4"
        data-testid="chat-composer"
      >
        <div className="w-full">
          <PromptInputProvider>
            <ChatInputWithUpload
              conversationId={conversationId}
              onSubmit={handleSubmit}
              input={input}
              setInput={setInput}
              status={status}
              stop={stop}
              chatError={chatError}
              clearChatError={clearChatError}
            />
          </PromptInputProvider>
        </div>
      </div>
    </div>
  );
};

export default ChatWidget;
