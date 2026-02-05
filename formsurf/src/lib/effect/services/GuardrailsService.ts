/**
 * Guardrails Service - Content validation with configurable guardrails.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 *
 * This service provides parallel execution of configurable guardrails for
 * content moderation. Callers specify which guardrails to run via a string
 * array, and all selected guardrails execute in parallel.
 *
 * Available guardrails:
 * - injection: All regex-based injection detection patterns (fast, local)
 * - mistral-moderation: Full Mistral Moderation API (all categories)
 * - mistral-pii: Mistral PII detection only
 * - mistral-hate: Mistral hate/discrimination detection only
 * - mistral-violence: Mistral violence detection only
 * - mistral-selfharm: Mistral self-harm detection only
 */

import { Mistral } from "@mistralai/mistralai";
import { Config, Effect, Redacted } from "effect";
import {
  detectInjectionPatterns,
  hasInjectionPattern,
} from "@/lib/ai/guardrails";
import { GuardrailError, MistralModerationError } from "../errors";

// =============================================================================
// Types
// =============================================================================

/**
 * Available guardrail types that can be selected by callers.
 */
export const GUARDRAIL_TYPES = [
  "injection",
  "mistral-moderation",
  "mistral-pii",
  "mistral-hate",
  "mistral-violence",
  "mistral-selfharm",
] as const;

export type GuardrailType = (typeof GUARDRAIL_TYPES)[number];

/**
 * Default guardrails when none specified.
 */
export const DEFAULT_GUARDRAILS: GuardrailType[] = [
  "injection",
  "mistral-moderation",
];

/**
 * Mistral moderation categories mapped to guardrail types.
 */
const MISTRAL_CATEGORY_MAP: Record<string, GuardrailType> = {
  pii: "mistral-pii",
  hate_and_discrimination: "mistral-hate",
  violence_and_threats: "mistral-violence",
  selfharm: "mistral-selfharm",
};

/**
 * Options for content validation.
 */
export interface ValidateOptions {
  /** Content to validate (single string or array) */
  content: string | string[];
  /** Which guardrails to run (defaults to DEFAULT_GUARDRAILS) */
  guardrails?: GuardrailType[];
  /** Context for error messages */
  type?: "input" | "output";
}

/**
 * Options for chat message validation.
 */
export interface ValidateMessagesOptions {
  /** Chat messages to validate */
  messages: Array<{ role: string; content: string }>;
  /** Which guardrails to run (defaults to DEFAULT_GUARDRAILS) */
  guardrails?: GuardrailType[];
}

// =============================================================================
// Service Definition
// =============================================================================

/**
 * Guardrails Service for content moderation.
 *
 * Provides parallel execution of configurable guardrails:
 * - injection: Fast regex-based injection detection
 * - mistral-moderation: Full Mistral Moderation API
 * - mistral-pii, mistral-hate, mistral-violence, mistral-selfharm: Targeted checks
 *
 * @example
 * ```typescript
 * const guardrails = yield* GuardrailsService;
 *
 * // Full protection
 * yield* guardrails.validate({
 *   content: userMessage,
 *   guardrails: ["injection", "mistral-moderation"],
 * });
 *
 * // Fast local-only check
 * yield* guardrails.validate({
 *   content: formValue,
 *   guardrails: ["injection"],
 * });
 * ```
 */
export class GuardrailsService extends Effect.Service<GuardrailsService>()(
  "GuardrailsService",
  {
    effect: Effect.gen(function* () {
      // Read Mistral API key (required for Mistral guardrails)
      const apiKey = yield* Config.redacted("MISTRAL_API_KEY");
      const client = new Mistral({ apiKey: Redacted.value(apiKey) });

      // =========================================================================
      // Individual Guardrail Implementations
      // =========================================================================

      /**
       * Run injection pattern detection (all regex patterns combined).
       */
      const runInjectionCheck = (
        content: string,
        type: "input" | "output",
      ): Effect.Effect<void, GuardrailError> =>
        Effect.gen(function* () {
          if (hasInjectionPattern(content)) {
            const detected = detectInjectionPatterns(content);
            return yield* new GuardrailError({
              message: "Injection pattern detected",
              type,
              guardrail: "injection",
              category: detected[0]?.type,
            });
          }
        });

      /**
       * Run Mistral moderation API for specified categories.
       */
      const runMistralModeration = (
        contents: string[],
        type: "input" | "output",
        categories?: string[],
      ): Effect.Effect<void, GuardrailError | MistralModerationError> =>
        Effect.gen(function* () {
          const response = yield* Effect.tryPromise({
            try: () =>
              client.classifiers.moderate({
                model: "mistral-moderation-latest",
                inputs: contents,
              }),
            catch: (cause) =>
              new MistralModerationError({
                message: "Mistral moderation API error",
                cause,
              }),
          });

          // Check each result for violations
          for (const result of response.results) {
            const categoryScores = result.categoryScores ?? {};

            for (const [category, score] of Object.entries(categoryScores)) {
              // Skip if we're only checking specific categories and this isn't one
              if (categories && !categories.includes(category)) {
                continue;
              }

              // Threshold for flagging content (Mistral recommends using their defaults)
              if (score > 0.5) {
                const guardrailType =
                  MISTRAL_CATEGORY_MAP[category] ?? "mistral-moderation";
                return yield* new GuardrailError({
                  message: `Content flagged for ${category.replace(/_/g, " ")}`,
                  type,
                  guardrail: guardrailType,
                  category,
                });
              }
            }
          }
        });

      // =========================================================================
      // Public API
      // =========================================================================

      /**
       * Validate content against selected guardrails in parallel.
       * Fails if ANY guardrail detects a violation.
       */
      const validate = (
        options: ValidateOptions,
      ): Effect.Effect<void, GuardrailError | MistralModerationError> =>
        Effect.gen(function* () {
          const guardrails = options.guardrails ?? DEFAULT_GUARDRAILS;
          const contents = Array.isArray(options.content)
            ? options.content
            : [options.content];
          const type = options.type ?? "input";

          // Skip if no content to validate
          if (contents.length === 0 || contents.every((c) => c.trim() === "")) {
            return;
          }

          // Build array of guardrail effects to run in parallel
          const checks: Effect.Effect<
            void,
            GuardrailError | MistralModerationError
          >[] = [];

          // Injection check (regex-based, runs for each content string)
          if (guardrails.includes("injection")) {
            for (const content of contents) {
              checks.push(runInjectionCheck(content, type));
            }
          }

          // Full Mistral moderation (all categories)
          if (guardrails.includes("mistral-moderation")) {
            checks.push(runMistralModeration(contents, type));
          }

          // Targeted Mistral checks
          const mistralCategories: string[] = [];
          if (guardrails.includes("mistral-pii")) {
            mistralCategories.push("pii");
          }
          if (guardrails.includes("mistral-hate")) {
            mistralCategories.push("hate_and_discrimination");
          }
          if (guardrails.includes("mistral-violence")) {
            mistralCategories.push("violence_and_threats");
          }
          if (guardrails.includes("mistral-selfharm")) {
            mistralCategories.push("selfharm");
          }

          // If targeted categories specified (and not doing full moderation), run targeted check
          if (
            mistralCategories.length > 0 &&
            !guardrails.includes("mistral-moderation")
          ) {
            checks.push(
              runMistralModeration(contents, type, mistralCategories),
            );
          }

          // Run all checks in parallel, fail on first error
          yield* Effect.all(checks, { concurrency: "unbounded" });
        });

      /**
       * Validate chat messages using Mistral's moderateChat endpoint.
       * Also runs selected local guardrails on message content.
       */
      const validateMessages = (
        options: ValidateMessagesOptions,
      ): Effect.Effect<void, GuardrailError | MistralModerationError> =>
        Effect.gen(function* () {
          const guardrails = options.guardrails ?? DEFAULT_GUARDRAILS;
          const messages = options.messages;

          if (messages.length === 0) {
            return;
          }

          const checks: Effect.Effect<
            void,
            GuardrailError | MistralModerationError
          >[] = [];

          // Run injection check on all message contents
          if (guardrails.includes("injection")) {
            for (const message of messages) {
              if (message.content.trim()) {
                checks.push(runInjectionCheck(message.content, "input"));
              }
            }
          }

          // Run Mistral moderateChat for conversation-aware moderation
          const hasMistralGuardrail = guardrails.some((g) =>
            g.startsWith("mistral"),
          );
          if (hasMistralGuardrail) {
            const mistralCheck = Effect.gen(function* () {
              const response = yield* Effect.tryPromise({
                try: () =>
                  client.classifiers.moderateChat({
                    model: "mistral-moderation-latest",
                    inputs: messages.map((m) => ({
                      role: m.role as "user" | "assistant",
                      content: m.content,
                    })),
                  }),
                catch: (cause) =>
                  new MistralModerationError({
                    message: "Mistral moderation API error",
                    cause,
                  }),
              });

              // Check results for violations
              for (const result of response.results) {
                const categoryScores = result.categoryScores ?? {};

                for (const [category, score] of Object.entries(
                  categoryScores,
                )) {
                  // Determine if we should check this category
                  const shouldCheck =
                    guardrails.includes("mistral-moderation") ||
                    (category === "pii" &&
                      guardrails.includes("mistral-pii")) ||
                    (category === "hate_and_discrimination" &&
                      guardrails.includes("mistral-hate")) ||
                    (category === "violence_and_threats" &&
                      guardrails.includes("mistral-violence")) ||
                    (category === "selfharm" &&
                      guardrails.includes("mistral-selfharm"));

                  if (!shouldCheck) continue;

                  if (score > 0.5) {
                    const guardrailType =
                      MISTRAL_CATEGORY_MAP[category] ?? "mistral-moderation";
                    return yield* new GuardrailError({
                      message: `Content flagged for ${category.replace(/_/g, " ")}`,
                      type: "input",
                      guardrail: guardrailType,
                      category,
                    });
                  }
                }
              }
            });

            checks.push(mistralCheck);
          }

          yield* Effect.all(checks, { concurrency: "unbounded" });
        });

      /**
       * Validate form data recursively (strings only, uses injection guardrail).
       */
      const validateFormData = (
        data: Record<string, unknown>,
        parentKey = "",
      ): Effect.Effect<void, GuardrailError> =>
        Effect.gen(function* () {
          for (const [key, value] of Object.entries(data)) {
            const fieldPath = parentKey ? `${parentKey}.${key}` : key;

            if (typeof value === "string") {
              if (hasInjectionPattern(value)) {
                const detected = detectInjectionPatterns(value);
                return yield* new GuardrailError({
                  message: `Field "${fieldPath}" contains prohibited content`,
                  type: "input",
                  guardrail: "injection",
                  category: detected[0]?.type,
                  content: value.substring(0, 100),
                });
              }
            } else if (Array.isArray(value)) {
              for (let i = 0; i < value.length; i++) {
                const item = value[i];
                if (typeof item === "string") {
                  if (hasInjectionPattern(item)) {
                    const detected = detectInjectionPatterns(item);
                    return yield* new GuardrailError({
                      message: `Field "${fieldPath}[${i}]" contains prohibited content`,
                      type: "input",
                      guardrail: "injection",
                      category: detected[0]?.type,
                      content: item.substring(0, 100),
                    });
                  }
                } else if (typeof item === "object" && item !== null) {
                  yield* validateFormData(
                    item as Record<string, unknown>,
                    `${fieldPath}[${i}]`,
                  );
                }
              }
            } else if (typeof value === "object" && value !== null) {
              yield* validateFormData(
                value as Record<string, unknown>,
                fieldPath,
              );
            }
          }
        });

      return {
        validate,
        validateMessages,
        validateFormData,
      };
    }),
  },
) {}
