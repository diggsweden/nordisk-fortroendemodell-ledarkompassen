import type { UIMessage } from "ai";
import type { FormSurfTools } from "../effect/services/ToolRegistry";

/**
 * Custom data part types for FormSurf streaming.
 *
 * These are sent via transient data parts through the stream,
 * not persisted in message history.
 */
export type FormSurfDataParts = {
  /** State update sent after persistence completes */
  "state-update": {
    conversationId: string;
    stateHash: string;
  };
};

export type FormSurfUIMessage = UIMessage<
  never,
  FormSurfDataParts,
  FormSurfTools
>;
