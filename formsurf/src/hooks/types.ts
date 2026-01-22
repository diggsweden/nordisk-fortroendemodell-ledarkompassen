/**
 * Shared type definitions for AI-interactive form fields.
 * These types are used by the hooks and field components for M-005.
 */

/**
 * Shared value type for all form fields.
 */
export type FieldValue = string | string[] | boolean | number;

/**
 * AI suggestion state for a field.
 */
export type EditSuggestion = {
  status: 'pending' | 'confirmed' | 'rejected';
  originalValue: FieldValue;
  suggestedValue: FieldValue;
  /** Optional reasoning from the AI for the suggestion */
  reasoning?: string;
};

/**
 * Internal hook state returned by getMetadata.
 * Represents the AI-related state for a single field.
 */
export type FieldMetadata = {
  isHighlighted: boolean;
  editSuggestion: EditSuggestion | null;
};

/**
 * API payload structure for field state (sent to /api/chat).
 */
export type FieldState = {
  value: FieldValue;
  isHighlighted?: boolean;
  editSuggestion?: string;
  fieldError?: string;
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
};
