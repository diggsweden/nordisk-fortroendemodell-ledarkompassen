"use client";

/**
 * useFieldState - Per-field hook combining RHF registration with AI state.
 *
 * This hook:
 * 1. Provides RHF register function for input binding
 * 2. Manages local AI state (isHighlighted, editSuggestion)
 * 3. Registers handlers with FieldHandlersProvider for AI tool targeting
 *
 * Key principle: Components call register() themselves to bind inputs.
 * AI operations use setValue/getValues for programmatic access.
 *
 * @example
 * ```tsx
 * const {
 *   register,
 *   error,
 *   isHighlighted,
 *   editSuggestion,
 *   confirmEditSuggestion,
 *   rejectEditSuggestion,
 * } = useFieldState<string>('email');
 *
 * return <input {...register('email')} />;
 * ```
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormContext, useFormState } from "react-hook-form";

import type { EditSuggestion, FieldMetadata, FieldValue } from "./types";
import { useFieldHandlers } from "./use-field-handlers";
import { useOptionalSuggestionReview } from "./use-suggestion-review";

export type UseFieldStateReturn = {
  /** RHF register function - spread on input */
  register: ReturnType<typeof useFormContext>["register"];
  /** Field error from RHF */
  error: { message?: string } | undefined;

  // AI state
  isHighlighted: boolean;
  editSuggestion: EditSuggestion | null;

  // AI state actions
  confirmEditSuggestion: () => void;
  rejectEditSuggestion: () => void;
  clearHighlight: () => void;
};

/**
 * Per-field state hook for AI-interactive form fields.
 *
 * Returns RHF's register function for input binding, plus AI state.
 * Components spread register() on their inputs.
 */
export function useFieldState(fieldId: string): UseFieldStateReturn {
  const { setValue, getValues, register } = useFormContext();
  const { registerHandler, unregisterHandler } = useFieldHandlers();
  const suggestionReview = useOptionalSuggestionReview();

  // Scoped RHF subscription: re-renders THIS field when its error changes.
  // Reading useFormContext().formState.errors is not reactive here — with
  // the React Compiler the provider element is memoized on the stable form
  // object, so trigger()-only changes (wizard forward gate) never reach
  // fields through context.
  const { errors } = useFormState({ name: fieldId });
  const fieldError = errors[fieldId];
  const error = fieldError?.message
    ? // TODO: fix this
      { message: fieldError.message as string }
    : undefined;

  // Local AI state - isolated per-field
  const [isHighlighted, setIsHighlighted] = useState(false);
  const [editSuggestion, setEditSuggestion] = useState<EditSuggestion | null>(
    null,
  );

  // Ref to track current metadata without causing re-renders
  const metadataRef = useRef<FieldMetadata>({
    isHighlighted: false,
    editSuggestion: null,
  });

  // Keep metadata ref in sync
  useEffect(() => {
    metadataRef.current = { isHighlighted, editSuggestion };
  }, [isHighlighted, editSuggestion]);

  // Confirm the AI suggestion - apply the suggested value
  const confirmEditSuggestion = useCallback(() => {
    if (editSuggestion && editSuggestion.status === "pending") {
      // The value was written to RHF at suggest time, but setValue without
      // shouldDirty leaves the field clean. getFieldState (chat-provider)
      // sends only dirty fields to the LLM, so re-apply with shouldDirty on
      // accept — otherwise the model sees the field as still empty.
      setValue(fieldId, editSuggestion.suggestedValue, { shouldDirty: true });
      setEditSuggestion({
        ...editSuggestion,
        status: "confirmed",
      });
      setIsHighlighted(false);
      suggestionReview?.removePending(fieldId);
    }
  }, [editSuggestion, fieldId, setValue, suggestionReview]);

  // Reject the AI suggestion - restore original value
  const rejectEditSuggestion = useCallback(() => {
    if (editSuggestion && editSuggestion.status === "pending") {
      // Restore original value
      setValue(fieldId, editSuggestion.originalValue);
      setEditSuggestion({
        ...editSuggestion,
        status: "rejected",
      });
      setIsHighlighted(false);
      suggestionReview?.removePending(fieldId);
    }
  }, [editSuggestion, fieldId, setValue, suggestionReview]);

  // Clear highlight state
  const clearHighlight = useCallback(() => {
    setIsHighlighted(false);
  }, []);

  // Stable refs for confirm/reject so the handler registration doesn't
  // re-run every time editSuggestion changes
  const confirmRef = useRef(confirmEditSuggestion);
  const rejectRef = useRef(rejectEditSuggestion);
  useEffect(() => {
    confirmRef.current = confirmEditSuggestion;
    rejectRef.current = rejectEditSuggestion;
  }, [confirmEditSuggestion, rejectEditSuggestion]);

  // Register handler with FieldHandlersProvider on mount
  useEffect(() => {
    registerHandler(fieldId, {
      suggestEdit: (value: FieldValue, reasoning?: string) => {
        // Store original value before applying suggestion
        const originalValue = getValues(fieldId) as FieldValue;

        // Set the suggested value in RHF
        setValue(fieldId, value);

        // Set suggestion state for UI
        setEditSuggestion({
          status: "pending",
          originalValue,
          suggestedValue: value,
          reasoning,
        });

        // Highlight the field
        setIsHighlighted(true);

        // Notify review provider of new pending suggestion
        suggestionReview?.addPending(fieldId);
      },

      highlight: () => {
        setIsHighlighted(true);
      },

      clearHighlight: () => {
        setIsHighlighted(false);
      },

      confirmSuggestion: () => {
        confirmRef.current();
      },

      rejectSuggestion: () => {
        rejectRef.current();
      },

      getMetadata: () => metadataRef.current,
    });

    return () => {
      unregisterHandler(fieldId);
    };
  }, [
    fieldId,
    registerHandler,
    unregisterHandler,
    getValues,
    setValue,
    suggestionReview,
  ]);

  return {
    register,
    error,
    isHighlighted,
    editSuggestion,
    confirmEditSuggestion,
    rejectEditSuggestion,
    clearHighlight,
  };
}
