"use client";

/**
 * Hook for generating consistent field IDs for accessibility.
 * Extracts the common ID generation pattern used across all field components.
 */

import { useId } from "react";

export type FieldIds = {
  inputId: string;
  errorId: string;
  descriptionId: string;
};

/**
 * Generate consistent IDs for a form field.
 * Uses React's useId() for stable, SSR-safe unique IDs.
 *
 * @param name - The field name from the form schema
 * @returns Object containing inputId, errorId, and descriptionId
 *
 * @example
 * ```tsx
 * const ids = useFieldIds('email');
 * // ids.inputId = 'email-:r1:'
 * // ids.errorId = 'email-error-:r1:'
 * // ids.descriptionId = 'email-desc-:r1:'
 * ```
 */
export function useFieldIds(name: string): FieldIds {
  const id = useId();
  return {
    inputId: `${name}-${id}`,
    errorId: `${name}-error-${id}`,
    descriptionId: `${name}-desc-${id}`,
  };
}
