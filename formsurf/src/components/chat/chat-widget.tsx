"use client";

import { CopyIcon, MicIcon, RefreshCcwIcon, WrenchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import {
  Attachment,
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
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import { Suggestion, Suggestions } from "../ai-elements/suggestion";
import { ToolStatusBadge } from "../ai-elements/tool";
import { LiveKitProvider } from "../livekit/livekit-provider";
import { VoiceSession } from "../livekit/voice-session";
import { useFormChat } from "./chat-provider";
import { MessageSources } from "./message-sources";
import { ThinkingMessage } from "./thinking-message";

const PromptInputAttachmentsDisplay = () => {
  const attachments = usePromptInputAttachments();
  if (attachments.files.length === 0) {
    return null;
  }
  return (
    <Attachments variant="inline">
      {attachments.files.map((attachment) => (
        <Attachment
          data={attachment}
          key={attachment.id}
          onRemove={() => {
            attachments.remove(attachment.id);
          }}
        >
          <AttachmentPreview />
          <AttachmentRemove />
        </Attachment>
      ))}
    </Attachments>
  );
};

const ChatWidget = () => {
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
  } = useFormChat();
  const { getAllFieldIds } = useFieldHandlers();

  const t = useTranslations("chat");

  // TODO: This will be a stable ref forever, so i dunno how we handle changes.
  const availableFields = useMemo(() => getAllFieldIds(), [getAllFieldIds]);

  const handleSubmit = (message: PromptInputMessage) => {
    const hasText = Boolean(message.text);
    const hasAttachments = Boolean(message.files.length);
    if (!(hasText || hasAttachments)) {
      return;
    }
    void sendMessage({
      text: message.text || "Sent with attachments",
      files: message.files,
    });
    setInput("");
  };

  const handleVoiceDisconnect = useCallback(() => {
    setVoiceMode(false);
  }, []);

  return (
    <div className="relative flex size-full flex-col divide-y overflow-hidden">
      <Conversation>
        <ConversationContent>
          {messages.length === 0 && (
            <>
              <ConversationEmptyState />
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

          {messages.map((message) => (
            <div key={message.id}>
              {message.role === "assistant" && (
                <MessageSources parts={message.parts} />
              )}
              {message.parts.map((part, i) => {
                switch (part.type) {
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
                      <Message
                        key={`${message.id}-${i.toString()}`}
                        from={message.role}
                      >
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
                                  void navigator.clipboard.writeText(part.text)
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
          ))}
          {status === "submitted" && <ThinkingMessage />}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="grid shrink-0 gap-4 pt-4">
        {voiceMode ? (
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
            <PromptInput
              onSubmit={handleSubmit}
              globalDrop
              multiple
              accept="image/*,application/pdf"
            >
              <PromptInputHeader>
                <PromptInputAttachmentsDisplay />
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
                  <PromptInputButton
                    onClick={() => setVoiceMode(!voiceMode)}
                    variant={voiceMode ? "default" : "ghost"}
                    title={tVoiceMode("title")}
                  >
                    <MicIcon size={16} />
                    <span className="sr-only">{tVoiceMode("ariaLabel")}</span>
                  </PromptInputButton>
                </PromptInputTools>
                <PromptInputSubmit
                  onStop={() => void stop()}
                  disabled={!input && !status}
                  status={status}
                />
              </PromptInputFooter>
            </PromptInput>
            <p className="text-[14px] text-center text-muted-foreground mt-2">
              {t("aiDisclaimerText")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChatWidget;
