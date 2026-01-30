"use client";

/**
 * useClientTools - Ref-based callbacks for AI tool execution.
 *
 * This hook provides stable function refs that can be passed to AI SDK
 * tool handlers without causing re-renders.
 *
 * TODO: Implement in M-005
 *
 * @example
 * ```tsx
 * const { highlightField, suggestEdit, navigateForm } = useClientTools();
 *
 * // In AI tool handler
 * const result = highlightField.current('email');
 * // Returns 'success' or 'fieldId "email" not found. Available fields: ...'
 * ```
 */

import { useCallback, useEffect, useRef } from "react";

import type { FieldValue } from "./types";
import { useFieldHandlers } from "./use-field-handlers";

export type ClientToolRefs = {
  /** Highlight a field to draw user attention */
  highlightField: React.RefObject<(fieldId: string) => string>;
  /** Suggest a value for a field */
  suggestEdit: React.RefObject<
    (fieldId: string, value: FieldValue, reasoning?: string) => string
  >;
  /** Navigate multi-step forms */
  navigateForm: React.RefObject<
    (direction: "next" | "previous" | "goto", step?: number) => string
  >;
};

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
  const highlightFieldRef = useRef<(fieldId: string) => string>(() => {
    throw new Error("highlightField not initialized");
  });

  const suggestEditRef = useRef<
    (fieldId: string, value: FieldValue, reasoning?: string) => string
  >(() => {
    throw new Error("suggestEdit not initialized");
  });

  const navigateFormRef = useRef<
    (direction: "next" | "previous" | "goto", step?: number) => string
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
    highlightFieldRef.current = (fieldId: string) => {
      const handler = getHandler(fieldId);
      if (!handler) {
        return fieldNotFoundError(fieldId);
      }
      handler.highlight();
      return "success";
    };

    suggestEditRef.current = (
      fieldId: string,
      value: FieldValue,
      reasoning?: string,
    ) => {
      const handler = getHandler(fieldId);
      if (!handler) {
        return fieldNotFoundError(fieldId);
      }
      handler.suggestEdit(value, reasoning);
      return "success";
    };

    // TODO: Need proper typing.
    navigateFormRef.current = (
      _direction: "next" | "previous" | "goto",
      _step?: number,
    ) => {
      // TODO: Implement form navigation in M-005
      return "navigateForm not implemented yet";
    };
  }, [getHandler, fieldNotFoundError]);

  return {
    highlightField: highlightFieldRef,
    suggestEdit: suggestEditRef,
    navigateForm: navigateFormRef,
  };
}
