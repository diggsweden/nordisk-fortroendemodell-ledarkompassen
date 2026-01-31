"use client";

/**
 * useClientTools - Ref-based callbacks for AI tool execution.
 *
 * This hook provides stable function refs that can be passed to AI SDK
 * tool handlers without causing re-renders.
 *
 * Returns structured FieldResult objects for consistent error handling.
 *
 * @example
 * ```tsx
 * const { highlightField, suggestEdit, navigateForm } = useClientTools();
 *
 * // In AI tool handler
 * const result = highlightField.current('email');
 * // Returns { fieldName: 'email', status: 'success' }
 * // Or { fieldName: 'email', status: 'error', error: 'fieldId "email" not found...' }
 * ```
 */

import { useCallback, useEffect, useRef } from "react";

import type { FieldValue } from "./types";
import { useFieldHandlers } from "./use-field-handlers";

// =============================================================================
// Result Types (matches tool output schemas)
// =============================================================================

/**
 * Discriminated union for field operation results.
 * When status is "error", the error field is required.
 */
export type FieldResult =
  | { fieldName: string; status: "success" }
  | { fieldName: string; status: "error"; error: string };

/**
 * Navigation result - simpler since it's not a batch operation.
 */
export type NavigateResult =
  | { status: "success"; step: number }
  | { status: "error"; error: string };

// =============================================================================
// Client Tool Refs Type
// =============================================================================

export type ClientToolRefs = {
  /** Highlight a field to draw user attention */
  highlightField: React.RefObject<
    (fieldId: string, message: string) => FieldResult
  >;
  /** Suggest a value for a field */
  suggestEdit: React.RefObject<
    (fieldId: string, value: FieldValue, reasoning: string) => FieldResult
  >;
  /** Navigate multi-step forms */
  navigateForm: React.RefObject<
    (direction: "next" | "previous" | "goto", step?: number) => NavigateResult
  >;
};

// =============================================================================
// Hook Implementation
// =============================================================================

/**
 * Hook providing ref-based callbacks for AI tool execution.
 *
 * Uses refs so callbacks can be passed to AI SDK without causing re-renders.
 * The refs are updated in useEffect to always have access to the latest
 * handler registry.
 */
export function useClientTools(): ClientToolRefs {
  const { getHandler, getAllFieldIds } = useFieldHandlers();

  // Create stable refs for tool callbacks
  const highlightFieldRef = useRef<
    (fieldId: string, message: string) => FieldResult
  >(() => {
    throw new Error("highlightField not initialized");
  });

  const suggestEditRef = useRef<
    (fieldId: string, value: FieldValue, reasoning: string) => FieldResult
  >(() => {
    throw new Error("suggestEdit not initialized");
  });

  const navigateFormRef = useRef<
    (direction: "next" | "previous" | "goto", step?: number) => NavigateResult
  >(() => {
    throw new Error("navigateForm not initialized");
  });

  // Build error message with available fields
  const fieldNotFoundError = useCallback(
    (fieldId: string) => {
      const available = getAllFieldIds().join(", ");
      return `fieldId "${fieldId}" not found. Available fields: ${available || "none"}`;
    },
    [getAllFieldIds],
  );

  // Update refs with latest implementations
  useEffect(() => {
    highlightFieldRef.current = (
      fieldId: string,
      _message: string,
    ): FieldResult => {
      const handler = getHandler(fieldId);
      if (!handler) {
        return {
          fieldName: fieldId,
          status: "error",
          error: fieldNotFoundError(fieldId),
        };
      }
      handler.highlight();
      return { fieldName: fieldId, status: "success" };
    };

    suggestEditRef.current = (
      fieldId: string,
      value: FieldValue,
      reasoning: string,
    ): FieldResult => {
      const handler = getHandler(fieldId);
      if (!handler) {
        return {
          fieldName: fieldId,
          status: "error",
          error: fieldNotFoundError(fieldId),
        };
      }
      handler.suggestEdit(value, reasoning);
      return { fieldName: fieldId, status: "success" };
    };

    navigateFormRef.current = (
      _direction: "next" | "previous" | "goto",
      _step?: number,
    ): NavigateResult => {
      // TODO: Implement form navigation in M-005
      return { status: "error", error: "navigateForm not implemented yet" };
    };
  }, [getHandler, fieldNotFoundError]);

  return {
    highlightField: highlightFieldRef,
    suggestEdit: suggestEditRef,
    navigateForm: navigateFormRef,
  };
}
