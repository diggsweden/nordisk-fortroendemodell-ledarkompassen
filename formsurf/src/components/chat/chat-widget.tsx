"use client";

import type { FileUIPart } from "ai";
import { CopyIcon, MicIcon, RefreshCcwIcon, WrenchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  ConversationEmptyState,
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
  PromptInputActionAddAttachments,
  PromptInputActionMenu,
  PromptInputActionMenuContent,
  PromptInputActionMenuTrigger,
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
import { useOptionalFieldHandlers } from "@/hooks/use-field-handlers";
import { UPLOAD_ACCEPT } from "@/lib/uploads/config";
import { Suggestion, Suggestions } from "../ai-elements/suggestion";
import { ToolStatusBadge } from "../ai-elements/tool";
import { LiveKitProvider } from "../livekit/livekit-provider";
import { VoiceSession } from "../livekit/voice-session";
import { type ChatContextValue, useChatContext } from "./chat-context";
import { MessageSources } from "./message-sources";
import { ThinkingMessage } from "./thinking-message";

/**
 * Upload a file to the server.
 * Fetches the blob URL to get the file data, then uploads to /api/upload.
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

  const res = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Upload failed: ${res.statusText}`);
  }

  const data = (await res.json()) as { url: string };
  return data.url;
}

const PromptInputAttachmentsDisplay = ({
  uploading,
}: {
  uploading: Set<string>;
}) => {
  const attachments = usePromptInputAttachments();
  if (attachments.files.length === 0) {
    return null;
  }
  return (
    <Attachments variant="inline">
      {attachments.files.map((attachment) => {
        const isImage = attachment.mediaType?.startsWith("image/");
        const content = (
          <Attachment
            data={attachment}
            key={attachment.id}
            onRemove={() => {
              attachments.remove(attachment.id);
            }}
          >
            <AttachmentPreview />
            <AttachmentInfo />
            <AttachmentRemove />
            {uploading.has(attachment.id) && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/50 rounded">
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
                {/* biome-ignore lint/performance/noImgElement: hover preview */}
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
  voiceMode,
  setVoiceMode,
  tVoiceMode,
  hasFieldHandlers,
}: {
  conversationId: string;
  onSubmit: (
    message: PromptInputMessage,
    uploadedUrls: Map<string, string>,
  ) => void;
  input: string;
  setInput: (value: string) => void;
  status: ChatContextValue["status"];
  stop: ChatContextValue["stop"];
  voiceMode: boolean;
  setVoiceMode: (value: boolean) => void;
  tVoiceMode: ReturnType<typeof useTranslations>;
  hasFieldHandlers: boolean;
}) => {
  const t = useTranslations("chat");

  const attachments = usePromptInputAttachments();
  // Map from fileKey (filename:mediaType) to server URL
  const uploadedUrls = useRef(new Map<string, string>());
  // Set of file IDs currently being uploaded (for UI indicator)
  const [uploading, setUploading] = useState(new Set<string>());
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
          // Remove from processed so user can retry
          processedIds.current.delete(file.id);
          setUploading((prev) => {
            const next = new Set(prev);
            next.delete(file.id);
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

    // Clean up uploadedUrls
    for (const key of uploadedUrls.current.keys()) {
      if (!currentKeys.has(key)) {
        uploadedUrls.current.delete(key);
      }
    }
  }, [attachments.files]);

  const handleSubmit = (message: PromptInputMessage) => {
    // Block submission while uploads are in progress
    if (uploading.size > 0) {
      return;
    }
    onSubmit(message, uploadedUrls.current);
  };

  return (
    <>
      <PromptInput
        onSubmit={handleSubmit}
        globalDrop
        multiple
        accept={UPLOAD_ACCEPT}
      >
        <PromptInputHeader>
          <PromptInputAttachmentsDisplay uploading={uploading} />
        </PromptInputHeader>
        <PromptInputBody>
          <PromptInputTextarea
            onChange={(e) => {
              setInput(e.target.value);
            }}
            value={input}
          />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputTools>
            <PromptInputActionMenu>
              <PromptInputActionMenuTrigger />
              <PromptInputActionMenuContent>
                <PromptInputActionAddAttachments />
              </PromptInputActionMenuContent>
            </PromptInputActionMenu>
            {hasFieldHandlers && (
              <PromptInputButton
                onClick={() => setVoiceMode(!voiceMode)}
                variant={voiceMode ? "default" : "ghost"}
                title={tVoiceMode("title")}
              >
                <MicIcon size={16} />
                <span className="sr-only">{tVoiceMode("ariaLabel")}</span>
              </PromptInputButton>
            )}
          </PromptInputTools>
          <PromptInputSubmit
            onStop={() => void stop()}
            disabled={(!input && !status) || uploading.size > 0}
            status={status}
          />
        </PromptInputFooter>
      </PromptInput>
      <p className="mt-2 text-center text-xs text-muted-foreground">
        {t("aiDisclaimerText")}
      </p>
      <p className="mt-1 text-center text-[12px] leading-4 text-muted-foreground/70">
        {t("aiModelAttribution")}
      </p>
    </>
  );
};

type ChatWidgetProps = {
  /** Override the empty state description text (defaults to form-page text from translations) */
  emptyStateDescription?: string;
};

const ChatWidget = ({ emptyStateDescription }: ChatWidgetProps = {}) => {
  const [input, setInput] = useState("");
  const tTools = useTranslations("chat.tools");
  const tVoiceMode = useTranslations("chat.voiceMode");
  const [voiceMode, setVoiceMode] = useState(false);
  const {
    messages,
    sendMessage,
    setMessages,
    stop,
    status,
    regenerate,
    suggestions,
    conversationId,
  } = useChatContext();
  const fieldHandlers = useOptionalFieldHandlers();

  const t = useTranslations("chat");

  // TODO: This will be a stable ref forever, so i dunno how we handle changes.
  const availableFields = useMemo(
    () => fieldHandlers?.getAllFieldIds() ?? [],
    [fieldHandlers],
  );

  const lastAssistantMsg = messages.at(-1);
  const hasVisibleText =
    lastAssistantMsg?.role === "assistant" &&
    lastAssistantMsg.parts.some(
      (part) => part.type === "text" && part.text.trim().length > 0,
    );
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

  const handleVoiceDisconnect = useCallback(() => {
    setVoiceMode(false);
    // TODO: Notify in a toast that the voice session was ended due to inactivity.
    // If using sonner, we could use:
    // toast.info(t("voiceMode.status.idleDisconnected"));
  }, []);

  return (
    <div className="relative flex size-full flex-col divide-y overflow-hidden">
      <Conversation>
        <ConversationContent>
          {messages.length === 0 && (
            <>
              <ConversationEmptyState>
                {emptyStateDescription ? (
                  <div className="space-y-1">
                    <h3 className="font-medium text-sm">
                      {t("conversation.noMessagesTitle")}
                    </h3>
                    <p className="text-muted-foreground text-sm">
                      {emptyStateDescription}
                    </p>
                  </div>
                ) : undefined}
              </ConversationEmptyState>
              <div>
                {suggestions && suggestions.length > 0 && (
                  <Suggestions>
                    <p className="text-center text-xs text-muted-foreground">
                      {t("suggestedTitle")}
                    </p>
                    {suggestions.map((suggestion) => (
                      <Suggestion
                        key={suggestion}
                        onClick={() => {
                          void sendMessage({ text: suggestion });
                        }}
                        suggestion={suggestion}
                      />
                    ))}
                  </Suggestions>
                )}
              </div>
            </>
          )}

          {messages.map((message) => {
            // Collect file parts to render above the message
            const fileParts = message.parts.filter(
              (part): part is FileUIPart => part.type === "file",
            );

            return (
              <div key={message.id} data-role={message.role}>
                {message.role === "assistant" && (
                  <MessageSources parts={message.parts} />
                )}
                {/* Render file attachments above user message */}
                {message.role === "user" && fileParts.length > 0 && (
                  <div className="mb-2 flex justify-end">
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
              </div>
            );
          })}
          {isThinking && <ThinkingMessage />}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="grid shrink-0 gap-4 pt-4">
        {voiceMode && fieldHandlers ? (
          <div className="w-full px-4 pb-4">
            <LiveKitProvider availableFields={availableFields}>
              <VoiceSession
                messages={messages}
                setMessages={setMessages}
                onDisconnect={handleVoiceDisconnect}
                showTranscript={false}
                visualizerSize="sm"
              />
            </LiveKitProvider>
          </div>
        ) : (
          <div className="w-full px-4 pb-4">
            {/* TODO: Extend file support beyond images/PDFs using document text extraction
                (e.g., officeparser for .docx/.xlsx) or RAG indexing for user uploads.
                See: https://sdk.vercel.ai/docs/guides/multi-modal-chatbot */}
            <PromptInputProvider>
              <ChatInputWithUpload
                conversationId={conversationId}
                onSubmit={handleSubmit}
                input={input}
                setInput={setInput}
                status={status}
                stop={stop}
                voiceMode={voiceMode}
                setVoiceMode={setVoiceMode}
                tVoiceMode={tVoiceMode}
                hasFieldHandlers={fieldHandlers !== null}
              />
            </PromptInputProvider>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChatWidget;
