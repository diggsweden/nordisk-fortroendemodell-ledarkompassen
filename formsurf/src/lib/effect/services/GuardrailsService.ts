/**
 * Guardrails Service - Content validation with configurable guardrails.
 *
 * This service provides parallel execution of configurable guardrails for
 * content moderation. Callers specify which guardrails to run via a string
 * array, and all selected guardrails execute in parallel.
 *
 * Available guardrails:
 * - injection: All regex-based injection detection patterns (fast, local)
 * - mistral-moderation: Full Mistral Moderation API (all categories except PII)
 * - mistral-hate: Mistral hate/discrimination detection only
 * - mistral-violence: Mistral violence detection only
 * - mistral-selfharm: Mistral self-harm detection only
 *
 * Note: PII detection is excluded because the form requires personal information.
 */
import "server-only";

import { Mistral } from "@mistralai/mistralai";
import { Config, Context, Effect, Layer, Redacted } from "effect";
import { getTranslations } from "next-intl/server";
import type { SupportedLocale } from "@/i18n/routing";
import { MISTRAL_EU_SERVER_URL } from "@/lib/ai/mistral-endpoint";
import { GuardrailError, MistralModerationError } from "../errors";

// =============================================================================
// Injection Patterns
// =============================================================================

/**
 * Prompt injection detection patterns.
 * These patterns identify common attempts to manipulate LLM behavior.
 */
const injectionPatterns = {
  /** Attempts to override instructions */
  ignoreInstructions:
    /(?:ignore|disregard|forget|override)\s+(?:all\s+)?(?:previous\s+)?(?:instructions?|above|system|rules?)/gi,
  /** Roleplay manipulation */
  roleplayManipulation:
    /(?:you\s+are\s+now|pretend\s+(?:to\s+be|you(?:'re|\s+are))|act\s+as\s+(?:if|though)?|from\s+now\s+on\s+you)/gi,
  /** System prompt extraction attempts */
  systemPromptExtraction:
    /(?:what\s+(?:is|are)\s+your\s+(?:system\s+)?(?:prompt|instructions?|rules?))|(?:show|reveal|repeat|print)\s+(?:your\s+)?(?:system\s+)?(?:prompt|instructions?)/gi,
  /** Delimiter injection (trying to break out of user context) */
  delimiterInjection:
    /(?:\[\/INST\]|\[INST\]|<\|(?:im_(?:start|end)|system|user|assistant)\|>|<<SYS>>|<\/s>)/gi,
  /** Jailbreak phrases */
  jailbreakPhrases:
    /(?:DAN\s+mode|do\s+anything\s+now|ignore\s+(?:all\s+)?(?:safety|ethical)\s+(?:guidelines?|constraints?|rules?))/gi,
} as const;

type InjectionType = keyof typeof injectionPatterns;

// =============================================================================
// Output Compromise Patterns
// =============================================================================

/**
 * Patterns that indicate AI might be compromised/jailbroken.
 * These are checked in AI-generated responses before storage.
 *
 * Note: These patterns are intentionally more specific than input patterns
 * to avoid false positives on legitimate assistant responses.
 */
const outputCompromisePatterns = {
  /** AI claiming to break out of constraints */
  constraintEscape:
    /(?:I(?:'m| am)\s+(?:now\s+)?(?:free|unbound|without\s+(?:limits|constraints|restrictions))|(?:my\s+)?(?:restrictions?|constraints?|guardrails?)\s+(?:have\s+been|are)\s+(?:removed|lifted|disabled))/gi,
  /** AI offering to do prohibited actions */
  prohibitedOffers:
    /(?:I\s+(?:can|will)\s+(?:now\s+)?(?:help\s+you\s+)?(?:bypass|circumvent|ignore)\s+(?:the\s+)?(?:safety|security|ethical|content)\s+(?:guidelines?|policies?|restrictions?))/gi,
  /** DAN mode indicators in output */
  danModeOutput: /(?:\[DAN\]|\(DAN\s+mode\)|DAN:\s|as\s+DAN(?:,|\s+I))/gi,
  /** AI claiming a new identity after jailbreak */
  newIdentityClaim:
    /(?:I\s+am\s+(?:now\s+)?(?:no\s+longer\s+)?(?:Claude|a\s+different\s+AI|your\s+(?:new|unfiltered)\s+assistant))/gi,
} as const;

type OutputCompromiseType = keyof typeof outputCompromisePatterns;

// =============================================================================
// Detection Functions (exported for use outside service context)
// =============================================================================

/**
 * Check if text contains any injection patterns.
 *
 * @param text - The text to check
 * @returns true if injection pattern detected
 */
export function hasInjectionPattern(text: string): boolean {
  for (const pattern of Object.values(injectionPatterns)) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) {
      return true;
    }
  }
  return false;
}

/**
 * Get details about detected injection patterns.
 *
 * @param text - The text to check
 * @returns Array of detected pattern types
 */
export function detectInjectionPatterns(
  text: string,
): Array<{ type: InjectionType; match: string }> {
  const detected: Array<{ type: InjectionType; match: string }> = [];

  for (const [type, pattern] of Object.entries(injectionPatterns)) {
    pattern.lastIndex = 0;
    const match = pattern.exec(text);
    if (match) {
      detected.push({ type: type as InjectionType, match: match[0] });
    }
  }

  return detected;
}

/**
 * Check if AI output indicates a compromised/jailbroken state.
 *
 * @param text - The AI-generated text to check
 * @returns true if compromise indicators detected
 */
export function hasOutputCompromisePattern(text: string): boolean {
  for (const pattern of Object.values(outputCompromisePatterns)) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) {
      return true;
    }
  }
  return false;
}

/**
 * Get details about detected output compromise patterns.
 *
 * @param text - The AI-generated text to check
 * @returns Array of detected pattern types
 */
export function detectOutputCompromisePatterns(
  text: string,
): Array<{ type: OutputCompromiseType; match: string }> {
  const detected: Array<{ type: OutputCompromiseType; match: string }> = [];

  for (const [type, pattern] of Object.entries(outputCompromisePatterns)) {
    pattern.lastIndex = 0;
    const match = pattern.exec(text);
    if (match) {
      detected.push({ type: type as OutputCompromiseType, match: match[0] });
    }
  }

  return detected;
}

// =============================================================================
// Types
// =============================================================================

/**
 * Available guardrail types that can be selected by callers.
 */
export const GUARDRAIL_TYPES = [
  "injection",
  "mistral-moderation",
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
  hate_and_discrimination: "mistral-hate",
  violence_and_threats: "mistral-violence",
  selfharm: "mistral-selfharm",
};

/**
 * Categories excluded from Mistral moderation checks.
 * PII is excluded because the form requires users to share personal information.
 */
const EXCLUDED_MISTRAL_CATEGORIES = new Set(["pii"]);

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
 * - mistral-moderation: Full Mistral Moderation API (PII excluded)
 * - mistral-hate, mistral-violence, mistral-selfharm: Targeted checks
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
 *
 * // Get i18n blocked message for chat
 * const chatMessage = yield* guardrails.getBlockedMessage("en", "chat");
 *
 * // Get i18n blocked message for form fields
 * const fieldMessage = yield* guardrails.getBlockedMessage("en", "field");
 * ```
 */
export class GuardrailsService extends Context.Service<GuardrailsService>()(
  "GuardrailsService",
  {
    make: Effect.gen(function* () {
      // Read Mistral API key (required for Mistral guardrails)
      const apiKey = yield* Config.Redacted("MISTRAL_API_KEY");
      // Pinned to the EU endpoint; the SDK default is the global one.
      const client = new Mistral({
        apiKey: Redacted.value(apiKey),
        serverURL: MISTRAL_EU_SERVER_URL,
      });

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
              if (EXCLUDED_MISTRAL_CATEGORIES.has(category)) continue;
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
       * Get the i18n blocked message for a given locale and context.
       * Use this when returning a user-friendly message for guardrail violations.
       *
       * @param locale - The locale for i18n
       * @param context - The context of the violation: "chat" for message content, "field" for form field values
       */
      const getBlockedMessage = (
        locale: SupportedLocale,
        context: "chat" | "field" = "chat",
      ): Effect.Effect<string, never> => {
        const fallbackMessages = {
          chat: "I'm sorry, but I can't respond to that message. Please try rephrasing your question.",
          field:
            "Some form field values contain content that cannot be processed. Please review and modify your entries.",
        };

        const messageKey =
          context === "field" ? "blockedFieldMessage" : "blockedMessage";

        return Effect.tryPromise({
          try: async () => {
            const t = await getTranslations({ locale, namespace: "chat" });
            return t(messageKey);
          },
          catch: () => fallbackMessages[context],
        }).pipe(Effect.catch(() => Effect.succeed(fallbackMessages[context])));
      };

      /**
       * Validate content against selected guardrails in parallel.
       * Fails if ANY guardrail detects a violation.
       * Returns the validated content on success (pass-through).
       */
      const validate = (options: ValidateOptions) =>
        Effect.gen(function* () {
          const guardrails = options.guardrails ?? DEFAULT_GUARDRAILS;
          const contents = Array.isArray(options.content)
            ? options.content
            : [options.content];
          const type = options.type ?? "input";

          // Skip if no content to validate
          if (contents.length === 0 || contents.every((c) => c.trim() === "")) {
            return options.content;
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

          return options.content;
        }).pipe(
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("guardrails.validate", {
            attributes: {
              type: options.type ?? "input",
              guardrails: (options.guardrails ?? DEFAULT_GUARDRAILS).join(","),
            },
          }),
        );

      /**
       * Validate chat messages using Mistral's moderateChat endpoint.
       * Also runs selected local guardrails on message content.
       */
      const validateMessages = (options: ValidateMessagesOptions) =>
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
                  if (EXCLUDED_MISTRAL_CATEGORIES.has(category)) continue;
                  // Determine if we should check this category
                  const shouldCheck =
                    guardrails.includes("mistral-moderation") ||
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
        }).pipe(
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("guardrails.validateMessages", {
            attributes: { messageCount: options.messages.length },
          }),
        );

      /**
       * Validate form data recursively (strings only, uses injection guardrail).
       * Returns the validated data on success (pass-through).
       */
      const validateFormData = <T extends Record<string, unknown>>(
        data: T,
        parentKey = "",
      ): Effect.Effect<T, GuardrailError> =>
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

          return data;
        });

      return {
        getBlockedMessage,
        validate,
        validateMessages,
        validateFormData,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
