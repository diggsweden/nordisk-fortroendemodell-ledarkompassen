/**
 * Telemetry options for AI SDK calls.
 *
 * The OpenTelemetry integration is registered globally in
 * `instrumentation.node.ts`, which means every AI SDK call emits GenAI spans
 * by default — including full prompts and completions. There is no way to set
 * global defaults for input/output recording (the AI SDK only accepts them
 * per call), so this module is the single place those flags are decided.
 *
 * Call sites pass the result as the call's `telemetry` option:
 *
 *     generateText({ telemetry: aiTelemetry("myForm.section"), model, prompt })
 */
import "server-only";

import type { TelemetryOptions } from "ai";

/**
 * Opt-in content recording. Off in every environment unless explicitly
 * enabled for local debugging.
 *
 * Gates: `gen_ai.input.messages`, `gen_ai.output.messages`,
 * `gen_ai.system_instructions`, `gen_ai.tool.call.arguments`,
 * `gen_ai.tool.call.result`, `gen_ai.tool.definitions`.
 *
 * Does NOT gate: `gen_ai.agent.name`, `gen_ai.tool.name`, token usage,
 * finish reasons, durations, `ai.settings.context.*` — the per-call breakdown
 * survives with content recording off.
 */
export const AI_TELEMETRY_RECORD_CONTENT =
  process.env.AI_TELEMETRY_RECORD_CONTENT === "true";

/**
 * Labels attached to a call's telemetry spans as `ai.settings.context.*`.
 * Computed values only — every key is allowlisted into telemetry, so nothing
 * derived from user input belongs here.
 */
export type TelemetryContext = Record<string, string | number | boolean>;

/**
 * Build the `telemetry` option for an AI SDK call.
 *
 * `functionId` surfaces as `gen_ai.agent.name`, which is what distinguishes
 * the individual model calls of a parallel fan-out in a trace.
 *
 * `context` is only the *allowlist* — runtime context is excluded from
 * telemetry unless named here. The call must still pass the same object as its
 * own `runtimeContext`, which is why the two appear as adjacent lines at every
 * call site:
 *
 *     generateText({
 *       telemetry: aiTelemetry("myForm.section", labels),
 *       runtimeContext: labels,
 *     })
 */
export const aiTelemetry = (
  functionId: string,
  context?: TelemetryContext,
): TelemetryOptions => ({
  functionId,
  recordInputs: AI_TELEMETRY_RECORD_CONTENT,
  recordOutputs: AI_TELEMETRY_RECORD_CONTENT,
  includeRuntimeContext: context
    ? Object.fromEntries(Object.keys(context).map((key) => [key, true]))
    : undefined,
});
