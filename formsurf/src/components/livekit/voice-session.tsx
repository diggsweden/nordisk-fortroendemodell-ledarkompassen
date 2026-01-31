"use client";

/**
 * VoiceSession - Voice assistant UI with visualizer and controls.
 *
 * Displays the voice agent state with an audio visualizer,
 * transcription display, and control bar.
 */

import {
    useVoiceAssistant,
    useSessionContext,
    useSessionMessages,
} from "@livekit/components-react";
import { ConnectionState } from "livekit-client";
import { useTranslations } from "next-intl";
import { AgentAudioVisualizerBar } from "@/components/agents-ui/agent-audio-visualizer-bar";
import { AgentControlBar } from "@/components/agents-ui/agent-control-bar";
import { AgentChatTranscript } from "@/components/agents-ui/agent-chat-transcript";
import { useLiveKitTools } from "@/hooks/use-livekit-tools";
import { useLiveKitMessageSync } from "@/hooks/use-livekit-message-sync";
import { cn } from "@/lib/utils";
import type { FormSurfUIMessage } from "@/lib/ai/types";

type VoiceSessionProps = {
    /** Form ID for RPC context */
    formId?: string;
    /** Locale for RPC context (used by voice API) */
    locale?: string;
    /** AI SDK messages for syncing */
    messages: FormSurfUIMessage[];
    /** AI SDK setMessages for syncing */
    setMessages: (
        messages:
            | FormSurfUIMessage[]
            | ((messages: FormSurfUIMessage[]) => FormSurfUIMessage[])
    ) => void;
    /** Callback when user disconnects */
    onDisconnect?: () => void;
    /** Additional CSS classes */
    className?: string;
    /** Whether to show the transcript */
    showTranscript?: boolean;
    /** Size of the visualizer */
    visualizerSize?: "sm" | "md" | "lg";
};

/**
 * Voice session UI component with visualizer, transcript, and controls.
 *
 * Must be used within a LiveKitProvider context.
 * Automatically registers RPC handlers for form tool execution.
 */
export function VoiceSession({
    formId,
    locale,
    messages,
    setMessages,
    onDisconnect,
    className,
    showTranscript = true,
    visualizerSize = "md",
}: VoiceSessionProps) {
    const t = useTranslations("voiceMode.status");

    // Register RPC handlers for voice agent tool execution
    useLiveKitTools({ formId, locale });

    // Get session context for connection state
    const session = useSessionContext();

    // Get voice assistant state (only works when connected)
    const { audioTrack, state } = useVoiceAssistant();

    // Get LiveKit session messages (voice transcripts + chat)
    const { messages: sessionMessages } = useSessionMessages(session);

    // Sync LiveKit messages to AI SDK state
    useLiveKitMessageSync({
        messages,
        setMessages,
        enabled: session.connectionState === ConnectionState.Connected,
    });

    const isConnected = session.connectionState === ConnectionState.Connected;

    // Map connection and agent state to user-friendly status
    const statusText = (() => {
        // Show connection state first
        if (session.connectionState === ConnectionState.Connecting) {
            return t("connecting");
        }
        if (session.connectionState === ConnectionState.Disconnected) {
            return t("disconnected");
        }
        // Once connected, show agent state
        switch (state) {
            case "connecting":
                return t("connectingToAgent");
            case "initializing":
                return t("initializing");
            case "listening":
                return t("listening");
            case "thinking":
                return t("thinking");
            case "speaking":
                return t("speaking");
            default:
                return t("ready");
        }
    })();

    return (
        <div className={cn("flex flex-col gap-4", className)}>
            {/* Visualizer Section */}
            <div className="flex flex-col items-center gap-2">
                <AgentAudioVisualizerBar
                    size={visualizerSize}
                    state={state}
                    audioTrack={audioTrack}
                    barCount={5}
                    className="text-primary"
                />
                <span className="text-sm text-muted-foreground">
                    {statusText}
                </span>
            </div>
            {/* Transcript Section */}
            {showTranscript && (
                <div className="max-h-48 overflow-y-auto rounded-lg border bg-muted/50 p-3">
                    <AgentChatTranscript className="text-sm" />
                </div>
            )}

            {/* Control Bar */}
            <AgentControlBar
                variant="livekit"
                isConnected={isConnected}
                onDisconnect={onDisconnect}
                controls={{
                    microphone: true,
                    camera: false,
                    screenShare: false,
                    chat: false,
                    leave: true,
                }}
            />
        </div>
    );
}

export type { VoiceSessionProps };
