"use client";

/**
 * Navigate form tool - client executor.
 *
 * Moves the wizard between pages. Forward navigation is validation-gated
 * by the wizard context; failures are returned to the model as errors so
 * it can relay what blocked the move.
 */

import type { ClientToolExecutor } from "../types";
import type { NavigateFormInput, NavigateFormOutput } from "./shared";

export const executor: ClientToolExecutor<
  NavigateFormInput,
  NavigateFormOutput
> = (ctx) => async (input) => {
  if (!ctx.wizard) {
    return {
      status: "error" as const,
      error: "This form has a single page; navigation is not available.",
    };
  }

  const current = ctx.wizard.getCurrentPage();

  let target: number;
  if (input.direction === "next") {
    target = current + 1;
  } else if (input.direction === "previous") {
    target = current - 1;
  } else {
    if (input.step === undefined) {
      return {
        status: "error" as const,
        error: "direction 'goto' requires a step number.",
      };
    }
    target = input.step;
  }

  const result = await ctx.wizard.goToPage(target);
  if (!result.ok) {
    return { status: "error" as const, error: result.error };
  }
  return { status: "success" as const, step: result.page };
};
