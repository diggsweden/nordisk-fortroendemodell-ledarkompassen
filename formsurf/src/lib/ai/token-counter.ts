/**
 * Token estimation utilities for context budget management.
 *
 * Uses a simple heuristic (~4 characters per token) which is reasonably
 * accurate for English text and code. For more precise counting, consider
 * using @dqbd/tiktoken, but the heuristic is sufficient for budgeting.
 *
 * SERVER-SIDE USE ONLY - used in API routes for context management.
 */

// =============================================================================
// Constants
// =============================================================================

/**
 * Average characters per token.
 * This heuristic works well for GPT-family models and Claude.
 * Actual ratio varies: ~4 for English, ~2-3 for code, ~1-2 for CJK.
 */
const CHARS_PER_TOKEN = 4;

// =============================================================================
// Token Estimation
// =============================================================================

/**
 * Estimate token count for a string using character-based heuristic.
 *
 * @param text - The text to estimate tokens for
 * @returns Estimated token count
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/**
 * Estimate token count for a message object.
 * Accounts for role overhead (~4 tokens per message for role/formatting).
 *
 * @param message - Message with role and content
 * @returns Estimated token count including message overhead
 */
export function estimateMessageTokens(message: {
  role: string;
  content?: string;
  parts?: Array<{ type: string; text?: string }>;
}): number {
  const MESSAGE_OVERHEAD = 4; // Tokens for role, formatting

  let contentTokens = 0;

  if (message.content) {
    contentTokens = estimateTokens(message.content);
  } else if (message.parts) {
    for (const part of message.parts) {
      if (part.type === "text" && part.text) {
        contentTokens += estimateTokens(part.text);
      }
      // Tool parts add overhead
      if (part.type.startsWith("tool-")) {
        contentTokens += 50; // Approximate overhead for tool call/result structure
      }
    }
  }

  return MESSAGE_OVERHEAD + contentTokens;
}

/**
 * Estimate total tokens for an array of messages.
 *
 * @param messages - Array of messages
 * @returns Total estimated token count
 */
export function estimateMessagesTokens(
  messages: Array<{
    role: string;
    content?: string;
    parts?: Array<{ type: string; text?: string }>;
  }>,
): number {
  return messages.reduce((total, msg) => total + estimateMessageTokens(msg), 0);
}

// =============================================================================
// Logging Utilities
// =============================================================================

/**
 * Context usage breakdown for logging.
 */
export type ContextUsage = {
  systemPromptTokens: number;
  messagesTokens: number;
  ragContextTokens: number;
  totalTokens: number;
  budgetRemaining: number;
};

/**
 * Calculate context usage breakdown.
 *
 * @param params - Components of the context
 * @param budget - Total token budget
 * @returns Usage breakdown
 */
export function calculateContextUsage(
  params: {
    systemPrompt: string;
    messages: Array<{
      role: string;
      content?: string;
      parts?: Array<{ type: string; text?: string }>;
    }>;
    ragContext?: string;
  },
  budget: number,
): ContextUsage {
  const systemPromptTokens = estimateTokens(params.systemPrompt);
  const messagesTokens = estimateMessagesTokens(params.messages);
  const ragContextTokens = params.ragContext
    ? estimateTokens(params.ragContext)
    : 0;

  const totalTokens = systemPromptTokens + messagesTokens + ragContextTokens;

  return {
    systemPromptTokens,
    messagesTokens,
    ragContextTokens,
    totalTokens,
    budgetRemaining: budget - totalTokens,
  };
}

/**
 * Log context usage for monitoring.
 *
 * @param usage - Context usage breakdown
 * @param requestId - Optional request identifier
 */
export function logContextUsage(usage: ContextUsage, requestId?: string): void {
  const prefix = requestId ? `[${requestId}]` : "[ContextUsage]";

  console.log(`${prefix} Token usage:`, {
    systemPrompt: usage.systemPromptTokens,
    messages: usage.messagesTokens,
    ragContext: usage.ragContextTokens,
    total: usage.totalTokens,
    remaining: usage.budgetRemaining,
    utilizationPercent: Math.round(
      (usage.totalTokens / (usage.totalTokens + usage.budgetRemaining)) * 100,
    ),
  });

  // Warn if approaching budget limit
  if (usage.budgetRemaining < 20000) {
    console.warn(
      `${prefix} WARNING: Context budget nearly exhausted (${usage.budgetRemaining} tokens remaining)`,
    );
  }
}
