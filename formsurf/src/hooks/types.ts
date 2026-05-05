/**
 * Shared type definitions for AI-interactive form fields.
 * These types are used by the hooks and field components for M-005.
 */

// Re-export types from schema (single source of truth)
export type {
  EditSuggestion,
  FieldState,
  FieldValue,
} from "@/lib/schemas/field-state";

import type { EditSuggestion, FieldValue } from "@/lib/schemas/field-state";

/**
 * Internal hook state returned by getMetadata.
 * Represents the AI-related state for a single field.
 */
export type FieldMetadata = {
  isHighlighted: boolean;
  editSuggestion: EditSuggestion | null;
};

/**
 * Handler registered by each field for AI tool interactions.
 */
export type FieldHandler = {
  /** Suggest a new value for this field */
  suggestEdit: (value: FieldValue, reasoning?: string) => void;
  /** Highlight this field to draw user attention */
  highlight: () => void;
  /** Clear the highlight from this field */
  clearHighlight: () => void;
  /** Accept the current pending suggestion */
  confirmSuggestion: () => void;
  /** Reject the current pending suggestion and restore original value */
  rejectSuggestion: () => void;
  /** Get the current AI metadata for this field */
  getMetadata: () => FieldMetadata;
};

/**
 * Context value for the FieldHandlersProvider.
 */
export type FieldHandlersContextValue = {
  /** Register a field handler (called on mount) */
  registerHandler: (fieldId: string, handler: FieldHandler) => void;
  /** Unregister a field handler (called on unmount) */
  unregisterHandler: (fieldId: string) => void;
  /** Get a handler by field ID */
  getHandler: (fieldId: string) => FieldHandler | undefined;
  /** Get all registered field IDs */
  getAllFieldIds: () => string[];
  /** Collect AI metadata for all fields (for context building) */
  getAllMetadata: () => Record<string, FieldMetadata>;
  /** Check if any field has a pending (unconfirmed) AI suggestion */
  hasPendingSuggestions: () => boolean;
};
