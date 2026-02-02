"use client";

/**
 * Navigate form tool - client executor.
 *
 * Executes navigateForm tool calls by navigating multi-step forms.
 */

import type { ClientToolExecutor } from "../types";
import type { NavigateFormInput, NavigateFormOutput } from "./shared";

/**
 * Client executor for the navigateForm tool.
 *
 * Takes field handlers and returns a function that processes navigation requests.
 *
 * Note: This tool doesn't use field handlers directly, but receives them
 * for API consistency. Navigation is handled at the form level.
 *
 * TODO: Implement actual navigation in M-005
 */
export const executor: ClientToolExecutor<
  NavigateFormInput,
  NavigateFormOutput
> = (_handlers) => (input) => {
  // TODO: Implement form navigation in M-005
  // This will need access to form step state, not field handlers
  const { direction, step } = input;

  // Placeholder implementation
  return {
    status: "error" as const,
    error: `navigateForm not implemented yet (direction: ${direction}, step: ${step ?? "N/A"})`,
  };
};
