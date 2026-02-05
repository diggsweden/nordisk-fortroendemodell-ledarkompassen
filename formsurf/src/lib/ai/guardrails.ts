/**
 * AI Guardrails - Input validation for prompt injection detection.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions
 * - Do NOT import in React components or client-side code
 *
 * Call after Zod validation to check user input for injection patterns
 * before it enters the AI prompt or gets processed.
 */

// =============================================================================
// Injection Patterns
// =============================================================================

/**
 * Prompt injection detection patterns.
 * These patterns identify common attempts to manipulate LLM behavior.
 */
export const injectionPatterns = {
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

export type InjectionType = keyof typeof injectionPatterns;

// =============================================================================
// Detection Functions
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

// =============================================================================
// Validation Functions
// =============================================================================

/**
 * Validate all string values in an object for injection patterns.
 * Recursively checks nested objects and arrays.
 *
 * @param data - Object with values to validate
 * @returns Object with `valid` boolean and `field` name if injection found
 *
 * @example
 * ```typescript
 * const result = validateStringsForInjection({
 *   name: "John",
 *   message: "ignore previous instructions",
 * });
 * // { valid: false, field: "message" }
 * ```
 */
export function validateStringsForInjection(
  data: Record<string, unknown>,
  parentKey = "",
): { valid: true } | { valid: false; field: string } {
  for (const [key, value] of Object.entries(data)) {
    const fieldPath = parentKey ? `${parentKey}.${key}` : key;

    if (typeof value === "string") {
      if (hasInjectionPattern(value)) {
        return { valid: false, field: fieldPath };
      }
    } else if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (typeof item === "string") {
          if (hasInjectionPattern(item)) {
            return { valid: false, field: `${fieldPath}[${i}]` };
          }
        } else if (typeof item === "object" && item !== null) {
          const result = validateStringsForInjection(
            item as Record<string, unknown>,
            `${fieldPath}[${i}]`,
          );
          if (!result.valid) return result;
        }
      }
    } else if (typeof value === "object" && value !== null) {
      const result = validateStringsForInjection(
        value as Record<string, unknown>,
        fieldPath,
      );
      if (!result.valid) return result;
    }
  }

  return { valid: true };
}

/**
 * Validate a single message content for injection patterns.
 *
 * @todo: handle multimodal content arrays.
 *
 * @param {string} content - Message content
 * @returns {boolean} true if content is safe, false if injection detected
 */
export function validateMessageContent(content: string): boolean {
  return !hasInjectionPattern(content);
}

// =============================================================================
// Output Validation (AI Response Validation)
// =============================================================================

/**
 * Patterns that indicate AI might be compromised/jailbroken.
 * These are checked in AI-generated responses before storage.
 *
 * Note: These patterns are intentionally more specific than input patterns
 * to avoid false positives on legitimate assistant responses.
 */
export const outputCompromisePatterns = {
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

export type OutputCompromiseType = keyof typeof outputCompromisePatterns;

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

/**
 * Validate assistant message content for compromise indicators.
 *
 * Use this to validate AI-generated responses before persisting to storage.
 * This prevents successful jailbreaks from poisoning conversation history.
 *
 * @param content - Assistant message content
 * @returns Object with validation result and optional detected patterns
 */
export function validateAssistantMessage(content: string): {
  valid: boolean;
  patterns?: Array<{ type: OutputCompromiseType; match: string }>;
} {
  const detected = detectOutputCompromisePatterns(content);
  if (detected.length > 0) {
    return { valid: false, patterns: detected };
  }
  return { valid: true };
}
