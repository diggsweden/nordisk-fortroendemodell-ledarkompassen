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
} from "@livekit/components-react";
import { ConnectionState } from "livekit-client";
import { AgentAudioVisualizerBar } from "@/components/agents-ui/agent-audio-visualizer-bar";
import { AgentControlBar } from "@/components/agents-ui/agent-control-bar";
import { AgentChatTranscript } from "@/components/agents-ui/agent-chat-transcript";
import { useLiveKitTools } from "@/hooks/use-livekit-tools";
import { cn } from "@/lib/utils";

type VoiceSessionProps = {
    /** Form ID for RPC context */
    formId?: string;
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
    onDisconnect,
    className,
    showTranscript = true,
    visualizerSize = "md",
}: VoiceSessionProps) {
    // Register RPC handlers for voice agent tool execution
    useLiveKitTools(formId);

    // Get session context for connection state
    const session = useSessionContext();

    // Get voice assistant state (only works when connected)
    const { audioTrack, state } = useVoiceAssistant();

    const isConnected = session.connectionState === ConnectionState.Connected;

    // Map connection and agent state to user-friendly status
    const statusText = (() => {
        // Show connection state first
        if (session.connectionState === ConnectionState.Connecting) {
            return "Connecting...";
        }
        if (session.connectionState === ConnectionState.Disconnected) {
            return "Disconnected";
        }
        // Once connected, show agent state
        switch (state) {
            case "connecting":
                return "Connecting to agent...";
            case "initializing":
                return "Initializing...";
            case "listening":
                return "Listening";
            case "thinking":
                return "Thinking...";
            case "speaking":
                return "Speaking";
            default:
                return "Ready";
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
                    chat: true,
                    leave: true,
                }}
            />
        </div>
    );
}

export type { VoiceSessionProps };
