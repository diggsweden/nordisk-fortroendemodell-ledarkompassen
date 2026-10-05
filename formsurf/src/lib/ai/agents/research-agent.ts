/**
 * Prebuilt research agent factory.
 *
 * Two-phase approach:
 * 1. Agent loop: generateText with tools to explore the knowledge base
 * 2. Brief generation: generateObject to produce a structured research summary
 *
 * This avoids the issue where ToolLoopAgent + Output.object doesn't produce
 * structured output with some providers (e.g., Mistral stops after tool calls
 * without generating the structured object).
 */
import "server-only";

import { generateText, Output, stepCountIs } from "ai";
import { Effect } from "effect";
import { z } from "zod";
import { AIError } from "@/lib/effect/errors";
import { runWithServices } from "@/lib/effect/request-span";
import { AIProvider } from "@/lib/effect/services/AIProvider";
import type {
  ResearchAgentConfig,
  ResearchResult,
} from "@/lib/effect/services/analysis-types";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import { aiTelemetry } from "@/lib/observability/ai-telemetry";
import { createResearchTools } from "./research-tools";

// =============================================================================
// Research Brief Schema
// =============================================================================

const researchBriefSchema = z.object({
  brief: z
    .string()
    .describe(
      "A comprehensive research summary covering all relevant findings from the knowledge base. " +
        "Organize by topic. Reference source documents by their titles.",
    ),
});

// =============================================================================
// Default System Prompt
// =============================================================================

const DEFAULT_RESEARCH_PROMPT = `You are a research agent exploring a knowledge base to gather information for an analysis report.

## Your Process
1. Start by listing all available documents to understand the knowledge base scope.
2. For each document that seems relevant, get its outline to understand its structure.
3. Search for specific topics using semantic search.
4. Drill into specific documents when you need details from a particular source.
5. Once you have gathered sufficient information, write a comprehensive summary of all findings.

## Requirements
- Be thorough — explore ALL available documents, not just the first few results.
- Include specific details, article numbers, and requirements from the sources.
- Reference source documents by their titles in your summary.
- Your summary will be used by a generation agent that cannot see the original documents, so include all relevant details.
- When you are done researching, write out your complete findings as text.`;

// =============================================================================
// Factory
// =============================================================================

/**
 * Create and run a research agent that explores a knowledge base.
 *
 * Phase 1: generateText with tools — agent explores knowledge base
 * Phase 2: generateObject — produce structured brief from agent's findings
 */
export function createResearchAgent(
  config: ResearchAgentConfig,
): Effect.Effect<ResearchResult, AIError, RetrievalService | AIProvider> {
  return Effect.gen(function* () {
    const retrieval = yield* RetrievalService;
    const provider = yield* AIProvider;
    const services = yield* Effect.context<never>();

    const runEffect = <A>(effect: Effect.Effect<A, unknown>) =>
      runWithServices(services)(effect as Effect.Effect<A, never>);

    const formId = config.collection.replace(/-docs$/, "");

    const tools = createResearchTools(
      retrieval,
      config.collection,
      formId,
      config.retrieval,
      runEffect,
    );

    // Collect source documents from tool results
    const allSources: SourceDocument[] = [];
    let stepCount = 0;

    const telemetryLabels = { collection: config.collection };

    // Phase 1: Agentic research loop
    yield* Effect.log("[research-agent] Phase 1: Starting agentic research");
    const researchResult = yield* Effect.tryPromise({
      try: () =>
        generateText({
          telemetry: aiTelemetry("researchAgent.toolLoop", telemetryLabels),
          runtimeContext: telemetryLabels,
          model: provider.languageModel,
          tools,
          system: config.systemPrompt ?? DEFAULT_RESEARCH_PROMPT,
          prompt: `Research the knowledge base in collection "${config.collection}" for locale "${config.locale}". Gather all relevant information for the analysis. When done, write a comprehensive summary of everything you found.`,
          stopWhen: stepCountIs(config.maxSteps ?? 10),
          temperature: 0.2,
          providerOptions: {
            mistral: { parallelToolCalls: true },
          },
          onStepFinish: (step) => {
            stepCount++;
            const toolNames = step.toolCalls
              .map((tc) => tc.toolName)
              .join(", ");
            console.log(
              `[research-agent] step ${String(stepCount)} | reason=${step.finishReason} | tools=[${toolNames}] | results=${String(step.toolResults.length)}`,
            );

            for (const toolResult of step.toolResults) {
              if (
                toolResult.toolName === "semanticSearch" ||
                toolResult.toolName === "searchByDocument"
              ) {
                const resultOutput = toolResult.output as {
                  documents?: Array<{
                    index: number;
                    title: string;
                    content: string;
                    relevance?: number;
                  }>;
                };
                if (resultOutput.documents) {
                  console.log(
                    `[research-agent]   ${toolResult.toolName}: ${String(resultOutput.documents.length)} docs`,
                  );
                  for (const doc of resultOutput.documents) {
                    allSources.push({
                      index: doc.index,
                      title: doc.title,
                      content: doc.content,
                      relevance: doc.relevance,
                      mediaType: "file",
                      filename: "unknown",
                    } as SourceDocument);
                  }
                }
              }
            }
          },
        }),
      catch: (cause) =>
        new AIError({
          cause,
          message:
            cause instanceof Error ? cause.message : "Research agent failed",
          provider: "mistral",
          retryable: true,
        }),
    });

    yield* Effect.log(
      `[research-agent] Phase 1 complete: ${String(stepCount)} steps | ${String(allSources.length)} sources | text: ${String(researchResult.text.length)} chars`,
    );

    // If the agent produced a text summary, use it directly
    let briefText = researchResult.text;

    // If the agent didn't write a summary (just did tool calls), synthesize one
    if (briefText.length < 100) {
      yield* Effect.log(
        "[research-agent] Phase 2: Agent text too short, generating structured brief",
      );

      // Collect all tool result content as context
      const toolContext = researchResult.steps
        .flatMap((step) => step.toolResults)
        .filter(
          (tr) =>
            tr.toolName === "semanticSearch" ||
            tr.toolName === "searchByDocument",
        )
        .flatMap((tr) => {
          const output = tr.output as {
            documents?: Array<{ title: string; content: string }>;
          };
          return (output.documents ?? []).map(
            (d) => `[${d.title}]: ${d.content}`,
          );
        })
        .join("\n\n");

      const briefResult = yield* Effect.tryPromise({
        try: () =>
          generateText({
            telemetry: aiTelemetry("researchAgent.brief", telemetryLabels),
            runtimeContext: telemetryLabels,
            model: provider.languageModel,
            output: Output.object({ schema: researchBriefSchema }),
            prompt: `Based on the following research findings from a knowledge base, produce a comprehensive research brief:\n\n${toolContext}`,
            system:
              "You are summarizing research findings. Include all specific details, article numbers, and regulatory requirements.",
            temperature: 0.2,
            providerOptions: {
              mistral: { structuredOutputs: true },
            },
          }),
        catch: (cause) =>
          new AIError({
            cause,
            message:
              cause instanceof Error
                ? cause.message
                : "Brief generation failed",
            provider: "mistral",
            retryable: true,
          }),
      });

      // The `output` getter may throw if no structured output was generated.
      briefText = yield* Effect.try(
        () => briefResult.output?.brief ?? briefText,
      ).pipe(
        Effect.catch(() =>
          Effect.logWarning(
            "[research-agent] Phase 2: Structured output failed, using raw text",
          ).pipe(Effect.as(briefText)),
        ),
      );
    }

    yield* Effect.log(
      `[research-agent] Brief: ${String(briefText.length)} chars | Sources: ${String(allSources.length)}`,
    );

    // Deduplicate sources
    const seen = new Set<string>();
    const uniqueSources: SourceDocument[] = [];
    let idx = 0;
    for (const source of allSources) {
      const key = `${source.title}:${source.content.slice(0, 80)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueSources.push({ ...source, index: idx });
      idx++;
    }

    return {
      brief: briefText,
      sources: uniqueSources,
    };
  }).pipe(
    Effect.retry({
      times: 1,
      while: (error) => error._tag === "AIError" && error.retryable === true,
    }),
    Effect.withSpan("researchAgent.run", {
      attributes: { collection: config.collection },
    }),
  );
}
