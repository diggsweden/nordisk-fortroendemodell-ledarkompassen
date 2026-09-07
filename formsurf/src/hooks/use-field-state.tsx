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
  const { setValue, getValues, register, subscribe, trigger } =
    useFormContext();
  const { registerHandler, unregisterHandler } = useFieldHandlers();
  // Pull the stable callbacks off the context rather than depending on the
  // whole context object: its identity changes on every review state change,
  // which would otherwise re-run the handler + subscription effects for every
  // field on each suggestion add/remove.
  const suggestionReview = useOptionalSuggestionReview();
  const addPending = suggestionReview?.addPending;
  const removePending = suggestionReview?.removePending;

  // True only while WE write the field (suggest/confirm/reject). Lets the
  // value subscription below tell our own programmatic writes apart from a
  // genuine user edit. RHF fires the subscription synchronously inside
  // setValue, so bracketing the call is enough.
  const programmaticWriteRef = useRef(false);
  const writeFieldValue = useCallback(
    (value: FieldValue | null | undefined, shouldDirty = false) => {
      programmaticWriteRef.current = true;
      try {
        setValue(fieldId, value, { shouldDirty });
      } finally {
        programmaticWriteRef.current = false;
      }
    },
    [fieldId, setValue],
  );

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
      // The value is already in RHF from suggest time; re-apply with
      // shouldDirty so accepting registers as a user-intent change.
      writeFieldValue(editSuggestion.suggestedValue, true);
      setEditSuggestion({
        ...editSuggestion,
        status: "confirmed",
      });
      setIsHighlighted(false);
      removePending?.(fieldId);
    }
  }, [editSuggestion, fieldId, writeFieldValue, removePending]);

  // Reject the AI suggestion - restore original value
  const rejectEditSuggestion = useCallback(() => {
    if (editSuggestion && editSuggestion.status === "pending") {
      // Restore original value
      writeFieldValue(editSuggestion.originalValue);
      setEditSuggestion({
        ...editSuggestion,
        status: "rejected",
      });
      setIsHighlighted(false);
      removePending?.(fieldId);
    }
  }, [editSuggestion, fieldId, writeFieldValue, removePending]);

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

        // Set the suggested value in RHF (for display) without dirtying.
        writeFieldValue(value);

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
        addPending?.(fieldId);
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
    writeFieldValue,
    addPending,
  ]);

  // Once this field has been rejected, revalidate it on its own change, so
  // the message goes at the click or keystroke that fixes the value instead
  // of surviving until the next blur.
  //
  // RHF cannot express this. `reValidateMode: "onChange"` is the right
  // semantics but is only consulted when `isSubmitted`, whose one write site
  // is inside handleSubmit — and the wizard's per-page gate uses `trigger()`,
  // so it never arms. `mode` is global to the whole wizard (one useForm, all
  // pages mounted inside it), so arming change-validation for the rejected
  // page arms it everywhere, and a field with a minimum length then complains
  // at every character until it is satisfied.
  //
  // Scoped to the field instead of the page: the error is the arming signal,
  // so there is no page bookkeeping and no global state, and a field that has
  // never been rejected stays quiet.
  //
  // Sticky rather than tied to the error still being present: clearing it
  // must not unsubscribe, or an edit that breaks the field again would go
  // unnoticed and leave it silently invalid.
  const [wasRejected, setWasRejected] = useState(false);
  useEffect(() => {
    if (error) setWasRejected(true);
  }, [error]);

  useEffect(() => {
    if (!wasRejected) return;
    return subscribe({
      name: fieldId,
      exact: true,
      formState: { values: true },
      callback: () => {
        void trigger(fieldId);
      },
    });
  }, [wasRejected, subscribe, trigger, fieldId]);

  // Supersede a pending suggestion when the user edits the field themselves.
  // A direct edit is neither accept nor reject — keep the user's value and
  // drop the now-stale suggestion (so we don't send the model the original
  // value + a dead suggestion, and reject can't revert their input away).
  useEffect(() => {
    const unsubscribe = subscribe({
      name: fieldId,
      exact: true,
      formState: { values: true },
      callback: () => {
        if (programmaticWriteRef.current) return; // our own write, ignore
        if (metadataRef.current.editSuggestion?.status !== "pending") return;
        setEditSuggestion(null);
        setIsHighlighted(false);
        removePending?.(fieldId);
      },
    });
    return unsubscribe;
  }, [subscribe, fieldId, removePending]);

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
