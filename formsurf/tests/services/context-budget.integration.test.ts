/**
 * Integration tests for ContextBudgetService.
 *
 * No external dependencies — pure computation, always runs.
 *
 * Run with: pnpm vitest run --config vitest.integration.config.ts tests/services/context-budget.integration.test.ts
 */

import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
  BUDGET,
  ContextBudgetService,
} from "@/lib/effect/services/ContextBudgetService";
import { ValidatedMessages } from "@/lib/effect/services/types";
import { ContextBudgetLayer } from "../helpers/live-layer";

describe("ContextBudgetService", () => {
  it("estimates tokens for messages", async () => {
    const program = Effect.gen(function* () {
      const service = yield* ContextBudgetService;
      const message = {
        id: crypto.randomUUID(),
        role: "user" as const,
        parts: [{ type: "text" as const, text: "Hello, how are you?" }],
        createdAt: new Date().toISOString(),
      };
      return service.estimateMessageTokens(message);
    });

    const tokens = await Effect.runPromise(
      program.pipe(Effect.provide(ContextBudgetLayer)),
    );

    expect(tokens).toBeGreaterThan(0);
    expect(tokens).toBeLessThan(100);
  });

  it("applyBudget truncates when over budget", async () => {
    const program = Effect.gen(function* () {
      const service = yield* ContextBudgetService;

      // Build 200 messages with large text — should exceed budget
      const longText = "x".repeat(5000);
      const messages = Array.from({ length: 200 }, (_, i) => ({
        id: crypto.randomUUID(),
        role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
        parts: [{ type: "text" as const, text: longText }],
        createdAt: new Date().toISOString(),
      }));

      const validatedMessages = new ValidatedMessages({ messages });

      return yield* service.applyBudget({
        messages: validatedMessages,
        systemPrompt: "You are a helpful assistant.",
      });
    });

    const result = await Effect.runPromise(
      program.pipe(Effect.provide(ContextBudgetLayer)),
    );

    expect(result.wasTruncated).toBe(true);
    expect(result.truncatedCount).toBeGreaterThan(0);
    expect(result.messages.messages.length).toBeLessThan(200);
    expect(result.totalTokens).toBeLessThanOrEqual(BUDGET.total);
  });

  it("calculateUsage returns correct budget breakdown", async () => {
    const program = Effect.gen(function* () {
      const service = yield* ContextBudgetService;

      const messages = [
        {
          id: crypto.randomUUID(),
          role: "user" as const,
          parts: [{ type: "text" as const, text: "What fields do I fill in?" }],
          createdAt: new Date().toISOString(),
        },
        {
          id: crypto.randomUUID(),
          role: "assistant" as const,
          parts: [
            { type: "text" as const, text: "Please fill in name and address." },
          ],
          createdAt: new Date().toISOString(),
        },
      ];

      const ragTokens = 500;

      return service.calculateUsage(
        "You are a helpful assistant.",
        messages,
        ragTokens,
      );
    });

    const usage = await Effect.runPromise(
      program.pipe(Effect.provide(ContextBudgetLayer)),
    );

    expect(usage.systemPromptTokens).toBeGreaterThan(0);
    expect(usage.ragContextTokens).toBe(500);
    expect(usage.messagesTokens).toBeGreaterThan(0);
    expect(usage.totalTokens).toBe(
      usage.systemPromptTokens + usage.ragContextTokens + usage.messagesTokens,
    );
    expect(usage.overBudget).toBe(false);
  });
});
