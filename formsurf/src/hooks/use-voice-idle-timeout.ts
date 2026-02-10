"use client";

/**
 * useVoiceIdleTimeout - Disconnects the voice session after prolonged mic-muted idle.
 *
 * Starts a countdown when the microphone is muted AND the agent is idle
 * (not speaking or thinking). Resets whenever the mic is unmuted or the
 * agent becomes active. Calls `onTimeout` when the timer expires, which
 * should disconnect the session and switch back to text mode.
 *
 * This prevents unbounded memory growth in the LiveKit agent child process
 * caused by the Silero VAD continuously processing silence frames.
 */

import type { AgentState } from "@livekit/components-react";
import { useTrackToggle } from "@livekit/components-react";
import { Track } from "livekit-client";
import { useEffect, useRef } from "react";

/** Default idle timeout: 5 minutes */
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Agent states where the agent is actively doing work.
 * We should NOT disconnect during these states.
 */
const ACTIVE_AGENT_STATES: ReadonlySet<AgentState> = new Set([
  "speaking",
  "thinking",
]);

/**
 * Agent states where the session is not yet established or has ended.
 * We should NOT start the idle timer during these states.
 */
const PENDING_AGENT_STATES: ReadonlySet<AgentState> = new Set([
  "disconnected",
  "connecting",
  "pre-connect-buffering",
  "initializing",
  "failed",
]);

interface UseVoiceIdleTimeoutOptions {
  /** Current agent state from useVoiceAssistant */
  agentState: AgentState;
  /** Callback invoked when the idle timeout expires */
  onTimeout: () => void;
  /** Timeout duration in milliseconds (default: 5 minutes) */
  timeoutMs?: number;
  /** Whether the hook is active (e.g. only when connected) */
  enabled?: boolean;
}

/**
 * Starts an idle timer when the microphone is muted and the agent is idle.
 * Resets the timer when the mic is unmuted or the agent becomes active.
 *
 * Must be used within a LiveKit room context (calls useTrackToggle internally).
 */
export function useVoiceIdleTimeout({
  agentState,
  onTimeout,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  enabled = true,
}: UseVoiceIdleTimeoutOptions): void {
  // Track the actual mic enabled/muted state.
  // `microphoneTrack` from session context stays defined even when muted —
  // useTrackToggle observes track.isEnabled which reflects the real toggle state.
  const { enabled: isMicEnabled } = useTrackToggle({
    source: Track.Source.Microphone,
  });

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Use a ref to avoid re-creating the effect when onTimeout identity changes
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    // Only consider the session idle when:
    // 1. Mic is muted (!isMicEnabled)
    // 2. Agent is not actively speaking/thinking
    // 3. Session is fully established (not connecting/initializing/etc.)
    const shouldBeIdle =
      !isMicEnabled &&
      !ACTIVE_AGENT_STATES.has(agentState) &&
      !PENDING_AGENT_STATES.has(agentState);

    if (shouldBeIdle) {
      // Start the idle timer if not already running
      if (timerRef.current === null) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          onTimeoutRef.current();
        }, timeoutMs);
      }
    } else {
      // Activity detected — clear the timer
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }

    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isMicEnabled, agentState, timeoutMs, enabled]);
}
