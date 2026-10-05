/**
 * Context budget service for managing token limits in AI requests.
 *
 * This service handles:
 * - Token estimation for messages and context
 * - Budget allocation across context components
 * - Message truncation when over budget
 * - Preserving recent messages while pruning older ones
 */
import "server-only";

import type { SystemModelMessage, UIMessage } from "ai";
import { Context, Effect, Layer } from "effect";

import { estimateMessageTokens, estimateTokens } from "@/lib/ai/token-counter";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import { ValidatedMessages } from "./types";

/** System prompt can be a string or array of SystemModelMessages */
type SystemPromptInput = string | SystemModelMessage[];

/**
 * Convert system prompt input to estimated token count.
 * SystemModelMessage content is always a string in the AI SDK.
 */
function estimateSystemPromptTokens(systemPrompt: SystemPromptInput): number {
  if (typeof systemPrompt === "string") {
    return estimateTokens(systemPrompt);
  }
  // For SystemModelMessage[], sum up content tokens
  // SystemModelMessage always has string content
  return systemPrompt.reduce((total, msg) => {
    return total + estimateTokens(msg.content);
  }, 0);
}

// =============================================================================
// Constants
// =============================================================================

/**
 * Token budget configuration.
 * Total: 200K (safe margin below Claude's 262K limit)
 */
export const BUDGET = {
  /** Total token budget for the request */
  total: 200_000,
  /** Reserved for system prompt */
  systemPrompt: 10_000,
  /** Maximum for RAG context (5 searches × 3 chunks × 1000 tokens) */
  ragContext: 15_000,
  /** Reserved for most recent messages (prioritized) */
  recentMessages: 50_000,
  /** Available for older messages (truncated first) */
  olderMessages: 125_000,
} as const;

/**
 * Number of recent messages to always preserve.
 */
const RECENT_MESSAGE_COUNT = 10;

// =============================================================================
// Types
// =============================================================================

/**
 * Input for applying budget constraints.
 */
export type ApplyBudgetInput = {
  /** Validated conversation messages */
  messages: ValidatedMessages;
  /** System prompt (string or array of SystemModelMessages) */
  systemPrompt: SystemPromptInput;
  /** New user message being added */
  newMessage?: FormSurfUIMessage;
  /** Current RAG context size (tokens) */
  ragTokens?: number;
};

/**
 * Result of applying budget constraints.
 */
export type ApplyBudgetResult = {
  /** Validated messages after budget truncation */
  messages: ValidatedMessages;
  /** Number of messages truncated */
  truncatedCount: number;
  /** Total tokens after truncation */
  totalTokens: number;
  /** Whether truncation was required */
  wasTruncated: boolean;
};

/**
 * Token usage breakdown.
 */
export type TokenUsage = {
  systemPromptTokens: number;
  ragContextTokens: number;
  messagesTokens: number;
  totalTokens: number;
  budgetRemaining: number;
  overBudget: boolean;
};

// =============================================================================
// Service Implementation
// =============================================================================

/**
 * Create the ContextBudgetService implementation.
 */
const makeService = () => ({
  /**
   * Estimate tokens for a single message.
   */
  estimateMessageTokens: (message: UIMessage): number => {
    return estimateMessageTokens({
      role: message.role,
      parts: message.parts,
    });
  },

  /**
   * Estimate tokens for all messages.
   */
  estimateMessagesTokens: (messages: UIMessage[]): number => {
    return messages.reduce(
      (total, msg) =>
        total +
        estimateMessageTokens({
          role: msg.role,
          parts: msg.parts,
        }),
      0,
    );
  },

  /**
   * Calculate token usage breakdown.
   */
  calculateUsage: (
    systemPrompt: SystemPromptInput,
    messages: UIMessage[],
    ragTokens: number = 0,
  ): TokenUsage => {
    const systemPromptTokens = estimateSystemPromptTokens(systemPrompt);
    const messagesTokens = messages.reduce(
      (total, msg) =>
        total +
        estimateMessageTokens({
          role: msg.role,
          parts: msg.parts,
        }),
      0,
    );

    const totalTokens = systemPromptTokens + messagesTokens + ragTokens;
    const budgetRemaining = BUDGET.total - totalTokens;

    return {
      systemPromptTokens,
      ragContextTokens: ragTokens,
      messagesTokens,
      totalTokens,
      budgetRemaining,
      overBudget: budgetRemaining < 0,
    };
  },

  /**
   * Apply budget constraints to messages.
   *
   * Strategy:
   * 1. Always preserve the most recent N messages
   * 2. Truncate oldest messages first when over budget
   * 3. Never truncate the system prompt or new user message
   *
   * @param input - Messages and context to budget
   * @returns Effect yielding budgeted messages
   */
  applyBudget: (input: ApplyBudgetInput): Effect.Effect<ApplyBudgetResult> =>
    Effect.gen(function* () {
      const {
        messages: validatedMessages,
        systemPrompt,
        newMessage,
        ragTokens = 0,
      } = input;
      const messages = validatedMessages.messages;

      // Calculate fixed costs
      const systemPromptTokens = estimateSystemPromptTokens(systemPrompt);
      const newMessageTokens = newMessage
        ? estimateMessageTokens({
            role: newMessage.role,
            parts: newMessage.parts,
          })
        : 0;

      // Available budget for conversation history
      const availableForMessages =
        BUDGET.total - systemPromptTokens - ragTokens - newMessageTokens - 1000; // Safety margin

      if (availableForMessages <= 0) {
        yield* Effect.logWarning(
          "ContextBudgetService: No budget for messages after fixed costs",
          {
            systemPromptTokens,
            ragTokens,
            newMessageTokens,
          },
        );

        // Return only the new message if we have one
        return {
          messages: new ValidatedMessages({
            messages: newMessage ? [newMessage] : [],
          }),
          truncatedCount: messages.length,
          totalTokens: systemPromptTokens + ragTokens + newMessageTokens,
          wasTruncated: messages.length > 0,
        };
      }

      // Split messages into recent (protected) and older (truncatable)
      const recentMessages = messages.slice(-RECENT_MESSAGE_COUNT);
      const olderMessages = messages.slice(0, -RECENT_MESSAGE_COUNT);

      // Calculate tokens for recent messages
      const recentTokens = recentMessages.reduce(
        (total, msg) =>
          total +
          estimateMessageTokens({
            role: msg.role,
            parts: msg.parts,
          }),
        0,
      );

      // If recent messages fit, try to include older messages
      if (recentTokens <= availableForMessages) {
        const remainingBudget = availableForMessages - recentTokens;

        // Include as many older messages as possible (from most recent to oldest)
        const includedOlder: FormSurfUIMessage[] = [];
        let olderTokens = 0;

        // Iterate from newest to oldest (reversed order)
        for (let i = olderMessages.length - 1; i >= 0; i--) {
          const msg = olderMessages[i];
          const msgTokens = estimateMessageTokens({
            role: msg.role,
            parts: msg.parts,
          });

          if (olderTokens + msgTokens <= remainingBudget) {
            includedOlder.unshift(msg); // Add to front to maintain order
            olderTokens += msgTokens;
          } else {
            break; // Can't fit more messages
          }
        }

        const truncatedCount = olderMessages.length - includedOlder.length;
        const finalMessages = [...includedOlder, ...recentMessages];
        const totalTokens =
          systemPromptTokens +
          ragTokens +
          newMessageTokens +
          recentTokens +
          olderTokens;

        if (truncatedCount > 0) {
          yield* Effect.logDebug("Context truncated due to budget", {
            truncatedCount,
            keptOlder: includedOlder.length,
            keptRecent: recentMessages.length,
            totalTokens,
          });
        }

        return {
          messages: new ValidatedMessages({ messages: finalMessages }),
          truncatedCount,
          totalTokens,
          wasTruncated: truncatedCount > 0,
        };
      }

      // Recent messages don't fit - need to truncate them too
      yield* Effect.logWarning(
        "ContextBudgetService: Even recent messages exceed budget, truncating recent",
      );

      const truncatedRecent: FormSurfUIMessage[] = [];
      let truncatedRecentTokens = 0;

      // Keep as many recent messages as possible (from newest)
      for (let i = recentMessages.length - 1; i >= 0; i--) {
        const msg = recentMessages[i];
        const msgTokens = estimateMessageTokens({
          role: msg.role,
          parts: msg.parts,
        });

        if (truncatedRecentTokens + msgTokens <= availableForMessages) {
          truncatedRecent.unshift(msg);
          truncatedRecentTokens += msgTokens;
        } else {
          break;
        }
      }

      const truncatedCount = messages.length - truncatedRecent.length;
      const totalTokens =
        systemPromptTokens +
        ragTokens +
        newMessageTokens +
        truncatedRecentTokens;

      return {
        messages: new ValidatedMessages({ messages: truncatedRecent }),
        truncatedCount,
        totalTokens,
        wasTruncated: true,
      };
    }),

  /**
   * Check if adding a message would exceed budget.
   */
  wouldExceedBudget: (
    currentTokens: number,
    additionalTokens: number,
  ): boolean => {
    return currentTokens + additionalTokens > BUDGET.total;
  },

  /**
   * Get the budget configuration.
   */
  getBudget: () => BUDGET,
});

// =============================================================================
// Context Budget Service
// =============================================================================

/**
 * Service for managing token budgets in AI requests.
 *
 * Ensures requests stay within model context limits by:
 * - Estimating token usage for all context components
 * - Truncating older messages when over budget
 * - Preserving recent messages for conversation continuity
 *
 * @example
 * ```typescript
 * const contextBudget = yield* ContextBudgetService;
 * const budgetResult = yield* contextBudget.applyBudget({
 *   messages: conversation.messages,
 *   systemPrompt,
 *   newMessage: body.messages.at(-1),
 *   ragTokens: 5000,
 * });
 *
 * console.log(`Truncated ${budgetResult.truncatedCount} messages`);
 * const messages = budgetResult.messages;
 * ```
 */
export class ContextBudgetService extends Context.Service<ContextBudgetService>()(
  "ContextBudgetService",
  {
    make: Effect.succeed(makeService()),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
