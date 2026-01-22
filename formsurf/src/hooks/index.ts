/**
 * Form field hooks for AI-interactive forms.
 *
 * These hooks provide the infrastructure for M-005 AI-wrapped inputs:
 * - FieldHandlersProvider: Registry for AI tool -> field communication
 * - useFieldState: Per-field RHF + AI state (TODO)
 * - useClientTools: Ref-based callbacks for AI tool execution
 */

// Provider and context
export { FieldHandlersProvider, useFieldHandlers } from './use-field-handlers';

// Per-field state hook (skeleton for M-005)
export { useFieldState, type UseFieldStateOptions, type UseFieldStateReturn } from './use-field-state';

// Client-side tool execution
export { useClientTools, type ClientToolRefs } from './use-client-tools';

// Shared types
export type {
  FieldValue,
  EditSuggestion,
  FieldMetadata,
  FieldState,
  FieldHandler,
  FieldHandlersContextValue,
} from './types';
