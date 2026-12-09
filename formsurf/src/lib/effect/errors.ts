/**
 * Server-side error types for the AI-Assisted Forms application.
 *
 * All errors are explicitly typed using Effect's TaggedError pattern.
 */
import "server-only";

import { Data } from "effect";

// =============================================================================
// Validation Errors
// =============================================================================

export class InvalidPayloadError extends Data.TaggedError(
  "InvalidPayloadError",
)<{
  readonly message: string;
  readonly payload: unknown;
  readonly cause?: unknown;
}> {}

export class ValidationError extends Data.TaggedError("ValidationError")<{
  readonly field: string;
  readonly message: string;
  readonly value?: unknown;
}> {}

export class SchemaError extends Data.TaggedError("SchemaError")<{
  readonly schema: string;
  readonly message: string;
  readonly issues?: readonly { path: string; message: string }[];
}> {}

// =============================================================================
// AI/LLM Errors
// =============================================================================

export class AIError extends Data.TaggedError("AIError")<{
  readonly cause: unknown;
  readonly message: string;
  readonly provider?: string;
  readonly retryable?: boolean;
}> {}

export class RateLimitError extends Data.TaggedError("RateLimitError")<{
  readonly message: string;
  readonly retryAfter?: number;
}> {}

export class GuardrailError extends Data.TaggedError("GuardrailError")<{
  readonly message: string;
  /** Type of guardrail violation: input (user message), output (AI response), storage (poisoned stored data) */
  readonly type: "input" | "output" | "storage";
  readonly guardrail: string;
  readonly category?: string;
  readonly content?: string;
}> {}

export class MistralModerationError extends Data.TaggedError(
  "MistralModerationError",
)<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

// =============================================================================
// Auth Errors
// =============================================================================

export class AuthError extends Data.TaggedError("AuthError")<{
  readonly message: string;
}> {}

// =============================================================================
// Resource Errors
// =============================================================================

export class NotFoundError extends Data.TaggedError("NotFoundError")<{
  readonly resource: string;
  readonly id: string;
}> {}

export class ConfigurationError extends Data.TaggedError("ConfigurationError")<{
  readonly key: string;
  readonly message: string;
}> {}

/**
 * Printing a report page to PDF failed: fetching the page or one of its
 * assets from the app, or the conversion in Gotenberg.
 */
export class PdfPrintError extends Data.TaggedError("PdfPrintError")<{
  readonly stage: "page" | "asset" | "convert";
  readonly message: string;
  readonly cause?: unknown;
}> {}

// =============================================================================
// Form Errors
// =============================================================================

export class FormSubmissionError extends Data.TaggedError(
  "FormSubmissionError",
)<{
  readonly formId: string;
  readonly message: string;
  readonly fieldErrors?: Record<string, string>;
}> {}

// =============================================================================
// Knowledge/RAG Errors
// =============================================================================

export class ChromaConnectionError extends Data.TaggedError(
  "ChromaConnectionError",
)<{
  readonly url: string;
  readonly cause?: unknown;
}> {}

export class ChromaQueryError extends Data.TaggedError("ChromaQueryError")<{
  readonly collection: string;
  readonly query: string;
  readonly cause?: unknown;
}> {}

export class ChromaIngestError extends Data.TaggedError("ChromaIngestError")<{
  readonly collection: string;
  readonly documentCount: number;
  readonly cause?: unknown;
}> {}

export class IngestionError extends Data.TaggedError("IngestionError")<{
  readonly succeeded: number;
  readonly failed: number;
}> {}

export class CitationValidationError extends Data.TaggedError(
  "CitationValidationError",
)<{
  readonly message: string;
  readonly invalidIndexes: readonly number[];
}> {}

export type KnowledgeError =
  | ChromaConnectionError
  | ChromaQueryError
  | ChromaIngestError
  | IngestionError;

// =============================================================================
// Storage Errors
// =============================================================================

export class StorageError extends Data.TaggedError("StorageError")<{
  readonly operation: "get" | "set" | "delete";
  readonly key: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

// =============================================================================
// Context Management Errors
// =============================================================================

export class ContextBudgetError extends Data.TaggedError("ContextBudgetError")<{
  /** Total tokens required for fixed costs (system prompt, RAG, new message) */
  readonly requiredTokens: number;
  /** Total budget available */
  readonly budgetLimit: number;
  /** Breakdown of what consumed the budget */
  readonly breakdown: {
    systemPromptTokens: number;
    ragTokens: number;
    newMessageTokens: number;
  };
}> {}

export class MessageTamperingError extends Data.TaggedError(
  "MessageTamperingError",
)<{
  /** Message ID that was tampered with */
  readonly messageId: string;
  /** Field that was modified */
  readonly field: string;
  /** Conversation ID */
  readonly conversationId: string;
}> {}

// =============================================================================
// Union Types for Error Handling
// =============================================================================

export type AppError =
  | ValidationError
  | SchemaError
  | AIError
  | RateLimitError
  | GuardrailError
  | MistralModerationError
  | AuthError
  | NotFoundError
  | ConfigurationError
  | FormSubmissionError
  | ChromaConnectionError
  | ChromaQueryError
  | ChromaIngestError
  | CitationValidationError
  | StorageError
  | ContextBudgetError
  | MessageTamperingError;
