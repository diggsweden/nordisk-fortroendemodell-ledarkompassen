import type { UIMessage } from "ai";
import type { FormSurfTools } from "../effect/services/ToolRegistry";

/**
 * Custom data part types for FormSurf streaming.
 * Currently unused — no custom data parts are sent.
 */
export type FormSurfDataParts = never;

export type FormSurfUIMessage = UIMessage<
  never,
  FormSurfDataParts,
  FormSurfTools
>;
