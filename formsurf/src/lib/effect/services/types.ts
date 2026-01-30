/**
 * Shared types for Effect services.
 *
 * These types are used across FormService and AIService.
 */

import type { ModelMessage, SystemModelMessage } from "ai";
import type { AIConfiguration, AIToolConfiguration, Form } from "@/forms/types";
import type { FieldState } from "@/hooks/types";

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
  locale?: string;
};

// =============================================================================
// AI Service Types
// =============================================================================

/**
 * Parameters for streaming AI chat responses.
 */
export type StreamTextParams = {
  /** Message ID for the request */
  messageId?: string;
  /** Conversation messages */
  messages: ModelMessage[];
  /** System prompt messages with form context */
  systemPrompt: SystemModelMessage[];
  /** AI configuration from form */
  aiConfig: AIConfiguration;
  /** Optional model ID override (defaults to gpt-4o-mini) */
  modelId?: string;
  /** Context for the AI service */
  context?: Record<string, string>;
};

// Re-export types that are commonly used with services
export type { Form, AIConfiguration, AIToolConfiguration };
