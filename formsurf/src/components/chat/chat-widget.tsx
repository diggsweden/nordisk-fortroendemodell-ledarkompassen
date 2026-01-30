"use client";

import {
    Conversation,
    ConversationContent,
    ConversationEmptyState,
    ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
    Message,
    MessageContent,
    MessageResponse,
    MessageActions,
    MessageAction,
} from "@/components/ai-elements/message";
import {
    Attachment,
    AttachmentPreview,
    AttachmentRemove,
    Attachments,
} from "@/components/ai-elements/attachments";
import {
    PromptInput,
    PromptInputActionAddAttachments,
    PromptInputActionMenu,
    PromptInputActionMenuContent,
    PromptInputActionMenuTrigger,
    PromptInputBody,
    PromptInputHeader,
    type PromptInputMessage,
    PromptInputSubmit,
    PromptInputTextarea,
    PromptInputFooter,
    PromptInputTools,
    usePromptInputAttachments,
    PromptInputButton,
} from "@/components/ai-elements/prompt-input";
import { useState, useCallback } from "react";
import { CopyIcon, KeyboardIcon, MicIcon, RefreshCcwIcon } from "lucide-react";
import {
    Reasoning,
    ReasoningContent,
    ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import { useFormChat } from "./chat-provider";
import { MessageSources } from "./message-sources";
import { ThinkingMessage } from "./thinking-message";
import { Suggestion, Suggestions } from "../ai-elements/suggestion";
import { Tool, ToolHeader } from "../ai-elements/tool";
import { useTranslations, useLocale } from "next-intl";
import { VoiceSession } from "@/components/livekit/voice-session";
import { LiveKitProvider } from "@/components/livekit/livekit-provider";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import { nanoid } from "nanoid";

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

type ChatWidgetProps = {
    /** Form ID for voice session context */
    formId?: string;
};

const ChatWidget = ({ formId }: ChatWidgetProps) => {
    const [input, setInput] = useState("");
    const tTools = useTranslations("chat.tools");
    const locale = useLocale();
    const [voiceMode, setVoiceMode] = useState(false);
    const [roomName] = useState(() => `form-${formId ?? nanoid(8)}`);
    const [participantName] = useState(() => `user-${nanoid(8)}`);
    const { getAllFieldIds } = useFieldHandlers();

    const {
        messages,
        sendMessage,
        status,
        regenerate,
        suggestions,
        setMessages,
    } = useFormChat();

    // Get available field IDs for voice agent metadata
    const availableFields = getAllFieldIds();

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
                    {messages.length === 0 && <ConversationEmptyState />}
                    {messages.map((message) => (
                        <div key={message.id}>
                            {message.role === "assistant" && (
                                <MessageSources parts={message.parts} />
                            )}
                            {message.parts.map((part, i) => {
                                switch (part.type) {
                                    case "tool-editField":
                                    case "tool-highlightField":
                                    case "tool-navigateForm":
                                        return (
                                            <Tool
                                                key={`${
                                                    message.id
                                                }-${i.toString()}`}
                                            >
                                                <ToolHeader
                                                    title={tTools(
                                                        part.type.slice(5)
                                                    )}
                                                    type={part.type}
                                                    state={part.state}
                                                />
                                            </Tool>
                                        );
                                    case "text":
                                        return (
                                            <Message
                                                key={`${
                                                    message.id
                                                }-${i.toString()}`}
                                                from={message.role}
                                            >
                                                <MessageContent>
                                                    <MessageResponse>
                                                        {part.text}
                                                    </MessageResponse>
                                                </MessageContent>
                                                {message.role === "assistant" &&
                                                    i ===
                                                        messages.length - 1 && (
                                                        <MessageActions>
                                                            <MessageAction
                                                                onClick={() =>
                                                                    void regenerate()
                                                                }
                                                                label="Retry"
                                                            >
                                                                <RefreshCcwIcon className="size-3" />
                                                            </MessageAction>
                                                            <MessageAction
                                                                onClick={() =>
                                                                    void navigator.clipboard.writeText(
                                                                        part.text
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
                                                key={`${
                                                    message.id
                                                }-${i.toString()}`}
                                                className="w-full"
                                                isStreaming={
                                                    status === "streaming" &&
                                                    i ===
                                                        message.parts.length -
                                                            1 &&
                                                    message.id ===
                                                        messages.at(-1)?.id
                                                }
                                            >
                                                <ReasoningTrigger />
                                                <ReasoningContent>
                                                    {part.text}
                                                </ReasoningContent>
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
                {/* Suggestions - only show in text mode */}
                {!voiceMode && suggestions && suggestions.length > 0 && (
                    <Suggestions className="px-4">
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

                {/* Voice Mode */}
                {voiceMode ? (
                    <div className="w-full px-4 pb-4">
                        <LiveKitProvider
                            roomName={roomName}
                            participantName={participantName}
                            formId={formId ?? "unknown"}
                            locale={locale}
                            availableFields={availableFields}
                        >
                            <VoiceSession
                                formId={formId}
                                messages={messages}
                                setMessages={setMessages}
                                onDisconnect={handleVoiceDisconnect}
                                showTranscript={false}
                                visualizerSize="sm"
                            />
                        </LiveKitProvider>
                    </div>
                ) : (
                    /* Text Mode */
                    <div className="w-full px-4 pb-4">
                        <PromptInput
                            onSubmit={handleSubmit}
                            globalDrop
                            multiple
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
                                        onClick={() => setVoiceMode(true)}
                                        variant="ghost"
                                        title="Switch to voice mode"
                                    >
                                        <MicIcon size={16} />
                                        <span className="sr-only">
                                            Voice mode
                                        </span>
                                    </PromptInputButton>
                                </PromptInputTools>
                                <PromptInputSubmit
                                    disabled={!input && !status}
                                    status={status}
                                />
                            </PromptInputFooter>
                        </PromptInput>
                    </div>
                )}
            </div>
        </div>
    );
};

export default ChatWidget;
