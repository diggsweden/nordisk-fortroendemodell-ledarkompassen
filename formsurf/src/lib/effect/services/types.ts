/**
 * Shared types for Effect services.
 *
 * These types are used across FormService and AIService.
 */

import type { SystemModelMessage } from "ai";
import { Data } from "effect";
import type { AIConfiguration, Form } from "@/forms/types";
import type { FieldState } from "@/hooks/types";
import type { SearchKnowledgeContext } from "@/lib/ai/tools/searchKnowledge/shared";
import type { FormSurfUIMessage } from "@/lib/ai/types";

// =============================================================================
// Validated Tagged Types
// =============================================================================

/**
 * Messages that have been validated (by guardrails or storage validation).
 *
 * Produced by:
 * - ConversationService.loadOrCreate (validates on load)
 * - mergeToolOutputs (merges validated sources)
 * - ContextBudgetService.applyBudget (truncation preserves validation)
 *
 * Required by AIService.streamText — prevents unvalidated messages from
 * reaching the AI layer at compile time.
 */
export class ValidatedMessages extends Data.TaggedClass("ValidatedMessages")<{
  readonly messages: FormSurfUIMessage[];
}> {}

/**
 * System prompt that has been built from validated field state.
 *
 * Produced by FormService.buildPromptContext after field state passes
 * guardrails validation. Required by AIService.streamText.
 */
export class ValidatedSystemPrompt extends Data.TaggedClass(
  "ValidatedSystemPrompt",
)<{
  readonly systemPrompt: SystemModelMessage[];
}> {}

// =============================================================================
// Field State Types
// =============================================================================

/**
 * Field state record keyed by field name.
 */
export type FieldStateRecord = Record<string, FieldState>;

// =============================================================================
// Prompt Context Types
// =============================================================================

/**
 * Context for prompt building.
 */
export type PromptContext = {
  form: Form;
  fieldState: FieldStateRecord;
  currentStep?: number;
  locale: string;
};

// =============================================================================
// AI Service Types
// =============================================================================

/**
 * Parameters for streaming AI chat responses.
 *
 * Requires ValidatedMessages and ValidatedSystemPrompt — the caller must
 * run guardrails validation and use validated conversation data to construct these.
 */
export type StreamTextParams = {
  /** Validated conversation messages */
  messages: ValidatedMessages;
  /** Validated system prompt built from guardrail-checked field state */
  systemPrompt: ValidatedSystemPrompt;
  /** AI configuration from form */
  aiConfig: AIConfiguration;
  /**
   * Shared generation state (AI SDK v7 `runtimeContext`) that flows through
   * the whole generation lifecycle — e.g. `conversationId`.
   */
  runtimeContext?: { conversationId?: string };
  /**
   * Per-tool context (AI SDK v7 `toolsContext`), keyed by tool name. Only
   * `searchKnowledge` declares a `contextSchema`; it validates this entry and
   * reads it via `options.context` in its execute function. Matches the SDK's
   * `InferToolSetContext<FormSurfToolSet>`.
   */
  toolsContext: { searchKnowledge: SearchKnowledgeContext };
  abortSignal?: AbortSignal;
};

// Re-export types that are commonly used with services
export type { AIConfiguration, Form };
