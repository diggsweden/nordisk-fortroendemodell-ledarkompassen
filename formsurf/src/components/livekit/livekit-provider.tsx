"use client";

/**
 * LiveKitProvider - Manages LiveKit room connection and provides session context.
 *
 * This provider fetches a token via Server Action and establishes
 * a LiveKit room connection for voice interactions.
 */

import { useState, useMemo, useEffect, type ReactNode } from "react";
import { useSession } from "@livekit/components-react";
import { TokenSource, ConnectionState } from "livekit-client";
import { AgentSessionProvider } from "@/components/agents-ui/agent-session-provider";
import {
    generateLiveKitToken,
    type ParticipantMetadata,
} from "@/lib/livekit/actions";

type LiveKitProviderProps = {
    /** Name of the room to join (typically formId) */
    roomName: string;
    /** Identity of the participant */
    participantName: string;
    /** Form ID for metadata */
    formId: string;
    /** User locale for metadata */
    locale: string;
    /** Available field names for metadata */
    availableFields: string[];
    /** Optional system prompt extension */
    systemPromptExtension?: string;
    /** Children components that need LiveKit context */
    children: ReactNode;
};

/**
 * Provider component that manages LiveKit connection lifecycle.
 *
 * Uses the Server Action to generate tokens and establishes a room connection.
 * Children components can use LiveKit hooks like useVoiceAssistant, useRoomContext, etc.
 */
export function LiveKitProvider({
    roomName,
    participantName,
    formId,
    locale,
    availableFields,
    systemPromptExtension,
    children,
}: LiveKitProviderProps) {
    const [error, setError] = useState<string | null>(null);

    // Build metadata for the agent
    const metadata: ParticipantMetadata = useMemo(
        () => ({
            formId,
            locale,
            availableFields,
            systemPromptExtension,
        }),
        [formId, locale, availableFields, systemPromptExtension]
    );

    // Create a token source that fetches tokens via our Server Action
    // TokenSource.custom returns a TokenSourceConfigurable which useSession accepts
    const tokenSource = useMemo(() => {
        return TokenSource.custom(async () => {
            try {
                const result = await generateLiveKitToken({
                    roomName,
                    participantName,
                    metadata,
                });
                // Response format expected by LiveKit SDK
                return {
                    participantToken: result.token,
                    serverUrl: result.url,
                };
            } catch (err) {
                console.error("Failed to get LiveKit token:", err);
                setError(
                    err instanceof Error ? err.message : "Failed to connect",
                );
                throw err;
            }
        });
    }, [roomName, participantName, metadata]);

    // Create session using the token source
    // useSession handles connection, reconnection, and provides session context
    const session = useSession(tokenSource);

    // Start the session connection when component mounts
    useEffect(() => {
        if (session.connectionState === ConnectionState.Disconnected) {
            session.start().catch((err: unknown) => {
                console.error("Failed to start session:", err);
                setError(
                    err instanceof Error
                        ? err.message
                        : "Failed to start session",
                );
            });
        }
    }, [session]);

    // Show error state
    if (error) {
        return (
            <div className="flex items-center justify-center p-4 text-destructive">
                {error}
            </div>
        );
    }

    // Wrap children in AgentSessionProvider for session context
    // This enables AgentControlBar, useVoiceAssistant, and other agent hooks
    // The session may still be connecting - child components handle that state
    return (
        <AgentSessionProvider session={session}>
            {children}
        </AgentSessionProvider>
    );
}

export type { LiveKitProviderProps };
