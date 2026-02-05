/**
 * AI service for chat streaming.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 *
 * Dependencies:
 * - AIProvider: Configured AI provider instance (Mistral or OpenAI)
 * - AIProviderConfig: Provider configuration (provider name)
 * - ToolRegistry: Available tools for AI interactions
 *
 * Configuration is read from environment variables:
 * - AI_PROVIDER: "mistral" | "openai" (required)
 *
 * Each provider reads its own model config:
 * - Mistral: MISTRAL_API_KEY, MISTRAL_MODEL_NAME
 * - OpenAI: OPENAI_API_KEY, OPENAI_MODEL_NAME
 *
 * Configuration errors are handled at the provider layer boundary, not here.
 * Tool filtering is delegated to ToolRegistry.
 */

import {
  generateText,
  hasToolCall,
  smoothStream,
  stepCountIs,
  streamText,
  tool,
} from "ai";
import { Effect } from "effect";
import { getLanguageName } from "@/i18n/routing";

import { AIError } from "../errors";
import { AIProvider, AIProviderFullLayer } from "./AIProvider";
import { AIProviderConfig } from "./AIProviderConfig";
import {
  AnalysisToolRegistry,
  AnalysisToolRegistryLayer,
} from "./AnalysisToolRegistry";
import type { SourceDocument } from "./FormKnowledgeService";
import { ToolRegistry, ToolRegistryLayer } from "./ToolRegistry";
import type {
  GenerateAnalysisParams,
  GenerateAnalysisResult,
  StreamTextParams,
} from "./types";

// =============================================================================
// AI Service
// =============================================================================

/**
 * Service for AI chat streaming.
 *
 * Wraps Vercel AI SDK's streamText with typed error handling.
 * Tools are automatically filtered based on form's aiConfiguration.
 *
 * Dependencies:
 * - AIProvider: For the configured AI provider instance (Mistral or OpenAI)
 * - AIProviderConfig: For provider configuration values
 * - ToolRegistry: For available tools and filtering
 *
 * @example
 * ```typescript
 * const aiService = yield* AIService;
 * const stream = yield* aiService.streamText({
 *   messages,
 *   systemPrompt,
 *   aiConfig: form.aiConfiguration,
 * });
 * return stream.toDataStreamResponse();
 * ```
 */
export class AIService extends Effect.Service<AIService>()("AIService", {
  dependencies: [
    AIProviderFullLayer,
    ToolRegistryLayer,
    AnalysisToolRegistryLayer,
  ],
  effect: Effect.gen(function* () {
    // Get dependencies from context
    const provider = yield* AIProvider;
    const config = yield* AIProviderConfig;
    const registry = yield* ToolRegistry;
    const analysisRegistry = yield* AnalysisToolRegistry;

    return {
      /**
       * Stream a chat response with the configured AI model.
       *
       * Tools are automatically filtered based on aiConfig.tools.
       * If no tool configuration is provided, all tools are available.
       *
       * @param params - Chat streaming parameters
       * @returns Effect that yields a StreamTextResult or fails with AIError
       */
      streamText: (params: StreamTextParams) =>
        Effect.try({
          try: () => {
            // Get enabled tools from registry based on form's AI configuration
            const tools = registry.tools;

            return streamText({
              model: provider.languageModel,
              system: params.systemPrompt,
              messages: params.messages,
              activeTools: params.aiConfig.tools,
              experimental_transform: smoothStream({ chunking: "word" }),
              tools,
              experimental_context: params.context,
              // Low temperature recommended for reliable tool calling
              temperature: params.aiConfig.temperature ?? 0.1,
              // Disable parallel tool calls for consistent sequential execution
              providerOptions: {
                mistral: {
                  parallelToolCalls: false,
                  strictJsonSchema: true,
                },
              },
            });
          },
          catch: (cause) =>
            new AIError({
              cause,
              message:
                cause instanceof Error ? cause.message : "AI streaming failed",
              provider: config.providerName,
            }),
        }),

      /**
       * Generate a structured analysis object using a tool-based approach.
       *
       * Uses a two-phase flow:
       * 1. Model calls searchKnowledge tool to gather sources for citations
       * 2. Model calls submitAnalysis tool to output the structured report
       *
       * This approach is more reliable than Output.object() when combining
       * research tools with structured output generation.
       *
       * Returns both the generated report and collected source documents from
       * searchKnowledge tool calls for citation correlation.
       *
       * @param params - Analysis generation parameters including schema
       * @returns Effect that yields { output, sources } or fails with AIError
       */
      generateAnalysisObject: <T>(
        params: GenerateAnalysisParams<T>,
      ): Effect.Effect<GenerateAnalysisResult<T>, AIError> =>
        Effect.tryPromise({
          try: async () => {
            console.log(
              "[generateAnalysisObject] Starting analysis generation",
            );
            console.log(
              "[generateAnalysisObject] Active tools:",
              params.activeTools,
            );
            console.log("[generateAnalysisObject] Context:", params.context);

            const { tools: registryTools } = analysisRegistry;

            // Create the submitAnalysis tool dynamically with the provided schema
            const submitAnalysisTool = tool({
              description:
                "Submit the final analysis report after completing research. Call this tool ONLY after you have gathered all necessary information from searchKnowledge.",
              inputSchema: params.schema,
              // No execute - we extract the input from the tool call
            });

            // Combine registry tools with the dynamic submitAnalysis tool
            const allTools = {
              ...registryTools,
              submitAnalysis: submitAnalysisTool,
            };

            console.log(
              "[generateAnalysisObject] Available tools:",
              Object.keys(allTools),
            );

            // Maximum number of searchKnowledge calls before forcing submitAnalysis
            const MAX_SEARCH_CALLS = 3;

            const result = await generateText({
              model: provider.languageModel,
              tools: allTools,
              activeTools: [...(params.activeTools ?? []), "submitAnalysis"],
              // Stop when submitAnalysis is called - that's our final output
              stopWhen: [hasToolCall("submitAnalysis"), stepCountIs(10)],
              experimental_context: params.context,
              prompt: params.prompt,
              system:
                params.systemPrompt +
                (params.context?.["locale"]
                  ? `\n\nCRITICAL LANGUAGE REQUIREMENT: You MUST write the entire analysis in ${getLanguageName(params.context["locale"])}. All text, headings, and content must be in ${getLanguageName(params.context["locale"])}. Do not use any other language.`
                  : "\n\nWrite the analysis in the same language the user is using."),
              temperature: params.temperature ?? 0.3,
              maxOutputTokens: params.maxTokens,
              // Disable parallel tool calls to ensure sequential citation indexing
              // Each searchKnowledge call needs to see previous results to assign unique indexes
              providerOptions: {
                mistral: { parallelToolCalls: false, structuredOutputs: true },
                openai: { parallelToolCalls: false },
              },
              // Limit searchKnowledge calls and force submitAnalysis after max searches
              prepareStep: ({ steps, stepNumber }) => {
                // Count searchKnowledge calls from all previous steps
                const searchCallCount = steps
                  .flatMap((step) => step.toolCalls)
                  .filter((tc) => tc.toolName === "searchKnowledge").length;

                console.log(
                  `[prepareStep] Step ${stepNumber}: ${searchCallCount} searchKnowledge calls so far`,
                );

                // After max searches, disable searchKnowledge and force submitAnalysis
                if (searchCallCount >= MAX_SEARCH_CALLS) {
                  console.log(
                    `[prepareStep] Max searches (${MAX_SEARCH_CALLS}) reached, forcing submitAnalysis`,
                  );
                  return {
                    activeTools: ["submitAnalysis"],
                    toolChoice: { type: "tool", toolName: "submitAnalysis" },
                  };
                }

                // Otherwise, keep all tools available
                return {};
              },
            });

            console.log("[generateAnalysisObject] Generation complete");
            console.log("[generateAnalysisObject] Steps:", result.steps.length);
            console.log(
              "[generateAnalysisObject] Finish reason:",
              result.finishReason,
            );

            // Log each step's tool calls
            result.steps.forEach((step, i) => {
              console.log(`[generateAnalysisObject] Step ${i}:`, {
                toolCalls: step.toolCalls.map((tc) => tc.toolName),
                toolResults: step.toolResults.length,
                text: step.text?.slice(0, 100),
              });
            });

            // Extract the analysis from the submitAnalysis tool call
            const submitCall = result.toolCalls.find(
              (tc) => tc.toolName === "submitAnalysis",
            );

            if (!submitCall) {
              console.error(
                "[generateAnalysisObject] No submitAnalysis call found!",
              );
              console.error(
                "[generateAnalysisObject] All tool calls:",
                result.toolCalls.map((tc) => tc.toolName),
              );
              throw new Error(
                "Model did not call submitAnalysis tool. The analysis was not generated.",
              );
            }

            console.log("[generateAnalysisObject] submitAnalysis call found");

            // Collect all searchKnowledge results from steps for citation correlation
            const sources: SourceDocument[] = result.steps
              .flatMap((step) => step.toolResults)
              .filter(
                (
                  toolResult,
                ): toolResult is typeof toolResult & {
                  toolName: "searchKnowledge";
                } => toolResult.toolName === "searchKnowledge",
              )
              .flatMap((toolResult) => {
                const output = toolResult.output as {
                  documents?: SourceDocument[];
                };
                return output.documents ?? [];
              });

            console.log(
              "[generateAnalysisObject] Sources collected:",
              sources.length,
            );
            console.log(
              "[generateAnalysisObject] Source titles:",
              sources.map((s) => s.title),
            );

            // The tool's input is the structured report
            const report = submitCall.input as T;
            console.log(
              "[generateAnalysisObject] Report generated successfully",
            );

            return { output: report, sources };
          },
          catch: (cause) => {
            console.error("[generateAnalysisObject] Error:", cause);
            return new AIError({
              cause,
              message:
                cause instanceof Error
                  ? cause.message
                  : "Analysis generation failed",
              provider: config.providerName,
            });
          },
        }),
    };
  }),
}) { }
