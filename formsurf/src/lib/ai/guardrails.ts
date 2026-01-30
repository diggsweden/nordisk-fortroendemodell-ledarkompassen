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
  text: string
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
  parentKey = ''
): { valid: true } | { valid: false; field: string } {
  for (const [key, value] of Object.entries(data)) {
    const fieldPath = parentKey ? `${parentKey}.${key}` : key;

    if (typeof value === 'string') {
      if (hasInjectionPattern(value)) {
        return { valid: false, field: fieldPath };
      }
    } else if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (typeof item === 'string') {
          if (hasInjectionPattern(item)) {
            return { valid: false, field: `${fieldPath}[${i}]` };
          }
        } else if (typeof item === 'object' && item !== null) {
          const result = validateStringsForInjection(
            item as Record<string, unknown>,
            `${fieldPath}[${i}]`
          );
          if (!result.valid) return result;
        }
      }
    } else if (typeof value === 'object' && value !== null) {
      const result = validateStringsForInjection(
        value as Record<string, unknown>,
        fieldPath
      );
      if (!result.valid) return result;
    }
  }

  return { valid: true };
}

/**
 * Validate a single message content for injection patterns.
 * Handles both string content and multimodal content arrays.
 *
 * @param content - Message content (string or array with text parts)
 * @returns true if content is safe, false if injection detected
 */
export function validateMessageContent(
  content: string | Array<{ type: string; text?: string }>
): boolean {
  if (typeof content === 'string') {
    return !hasInjectionPattern(content);
  }

  if (Array.isArray(content)) {
    for (const part of content) {
      if (part.type === 'text' && part.text && hasInjectionPattern(part.text)) {
        return false;
      }
    }
  }

  return true;
}
