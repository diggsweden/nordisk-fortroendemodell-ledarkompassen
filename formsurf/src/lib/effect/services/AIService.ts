/**
 * AI service for chat streaming.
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
import "server-only";

import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
  type Experimental_DownloadFunction,
  generateText,
  hasToolCall,
  smoothStream,
  stepCountIs,
  streamText,
  tool,
} from "ai";
import { Effect, Schedule } from "effect";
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
// File Download Utilities
// =============================================================================

/**
 * Public URL path prefix for uploads (from env or default).
 */
const UPLOADS_PUBLIC_PATH = process.env.UPLOADS_PUBLIC_PATH ?? "/uploads";

/**
 * Base directory for uploads (from env or default).
 */
const UPLOADS_DIR = process.env.UPLOADS_DIR ?? "./uploads";

/**
 * Get MIME type from file extension.
 */
function getMimeType(ext: string): string {
  const mimeTypes: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
  };
  return mimeTypes[ext.toLowerCase()] ?? "application/octet-stream";
}

/**
 * Check if a URL is for our internal uploads.
 */
function isInternalUploadUrl(url: URL): boolean {
  return url.toString().startsWith(UPLOADS_PUBLIC_PATH);
}

/**
 * Extract relative path from an upload URL.
 */
function getRelativePathFromUrl(url: URL): string | null {
  // Handle both full URLs and path-only URLs
  const pathname = url.pathname;
  if (!pathname.startsWith("/uploads/")) {
    // Try matching against UPLOADS_PUBLIC_PATH for full URLs
    const urlString = url.toString();
    const idx = urlString.indexOf("/uploads/");
    if (idx === -1) return null;
    return urlString.slice(idx + "/uploads/".length);
  }
  return pathname.slice("/uploads/".length);
}

/**
 * Force download files from filesystem instead of letting model fetch URLs.
 * Required when the server is behind basic auth (model can't authenticate).
 */
const FORCE_DOWNLOAD_FILES = process.env.FORCE_DOWNLOAD_FILES === "true";

/**
 * Handle download requests for experimental_download.
 *
 * For internal URLs:
 * - If FORCE_DOWNLOAD_FILES is set, always read from filesystem
 * - If model supports the URL, return null (model fetches directly)
 * - If model doesn't support it, read from filesystem
 *
 * For external URLs:
 * - Return null (let model handle or fail)
 */
const handleDownload: Experimental_DownloadFunction = async (options) => {
  return Promise.all(
    options.map(async ({ url, isUrlSupportedByModel }) => {
      // Check if this is our internal upload URL
      if (!isInternalUploadUrl(url)) {
        // External URL - return null (don't download, let model handle)
        console.log("[handleDownload] External URL, skipping:", url.toString());
        return null;
      }

      // Internal URL - check if model can fetch directly
      if (isUrlSupportedByModel && !FORCE_DOWNLOAD_FILES) {
        // Model can fetch it directly from our server
        console.log(
          "[handleDownload] Model supports URL, passing through:",
          url.toString(),
        );
        return null;
      }

      // Model can't fetch - read from filesystem
      const relativePath = getRelativePathFromUrl(url);
      if (!relativePath) {
        console.warn(
          "[handleDownload] Could not extract path from URL:",
          url.toString(),
        );
        return null;
      }

      console.log("[handleDownload] Reading from filesystem:", relativePath);

      try {
        const filePath = path.join(UPLOADS_DIR, relativePath);
        const ext = path.extname(filePath);
        const data = await fs.readFile(filePath);

        return {
          data: new Uint8Array(data),
          mediaType: getMimeType(ext),
        };
      } catch (error) {
        console.error("[handleDownload] Failed to read file:", error);
        return null;
      }
    }),
  );
};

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
              experimental_download: handleDownload,
              tools,
              abortSignal: params.abortSignal,
              experimental_context: params.context,
              // TODO: revisit — hardcoded for now, may need per-form configuration
              stopWhen: [stepCountIs(2)],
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

            // Maximum number of searchKnowledge calls before forcing submitAnalysis
            const MAX_SEARCH_CALLS = 3;

            // Wrap searchKnowledge with an execution guard.
            // The AI SDK uses the original `tools` object for parsing and execution,
            // NOT the filtered `stepTools` from prepareStep. This means the model can
            // hallucinate a searchKnowledge call even when only submitAnalysis is active,
            // and the SDK will still execute it. The guard prevents actual KB queries
            // after the limit and returns an instruction to call submitAnalysis instead.
            let searchCallsExecuted = 0;
            const originalSearchExecute =
              // biome-ignore lint/style/noNonNullAssertion: Vilgot explain pls :-)
              registryTools.searchKnowledge.execute!;

            const allTools = {
              ...registryTools,
              searchKnowledge: {
                ...registryTools.searchKnowledge,
                execute: async (
                  ...args: Parameters<typeof originalSearchExecute>
                ) => {
                  searchCallsExecuted++;
                  if (searchCallsExecuted > MAX_SEARCH_CALLS) {
                    console.warn(
                      `[generateAnalysisObject] searchKnowledge blocked (call ${searchCallsExecuted}, limit ${MAX_SEARCH_CALLS}). Returning empty.`,
                    );
                    return { documents: [] };
                  }
                  return originalSearchExecute(...args);
                },
              },
              submitAnalysis: submitAnalysisTool,
            };

            console.log(
              "[generateAnalysisObject] Available tools:",
              Object.keys(allTools),
            );

            // Pre-compute the system prompt so prepareStep can reference it
            const systemPrompt =
              params.systemPrompt +
              (params.context?.locale
                ? `\n\nCRITICAL LANGUAGE REQUIREMENT: You MUST write the entire analysis in ${getLanguageName(params.context.locale)}. All text, headings, and content must be in ${getLanguageName(params.context.locale)}. Do not use any other language.`
                : "\n\nWrite the analysis in the same language the user is using.");

            const result = await generateText({
              model: provider.languageModel,
              tools: allTools,
              activeTools: [...(params.activeTools ?? []), "submitAnalysis"],
              // Stop when submitAnalysis is called - that's our final output
              stopWhen: [hasToolCall("submitAnalysis"), stepCountIs(10)],
              experimental_context: params.context,
              prompt: params.prompt,
              system: systemPrompt,
              temperature: params.temperature ?? 0.3,
              maxOutputTokens: params.maxTokens,
              // Disable parallel tool calls to ensure sequential citation indexing
              // Each searchKnowledge call needs to see previous results to assign unique indexes
              providerOptions: {
                mistral: { parallelToolCalls: false, structuredOutputs: true },
                openai: { parallelToolCalls: false },
              },
              // Limit searchKnowledge calls and force submitAnalysis after max searches.
              // Defense-in-depth: 1) system prompt override, 2) activeTools + toolChoice,
              // 3) execution guard on searchKnowledge (above).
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
                    toolChoice: {
                      type: "tool" as const,
                      toolName: "submitAnalysis",
                    },
                    system:
                      systemPrompt +
                      "\n\nCRITICAL INSTRUCTION: You have completed all knowledge base research. " +
                      "Do NOT call searchKnowledge again. You MUST call the submitAnalysis tool NOW " +
                      "with your complete analysis report. This is your only remaining action.",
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
            const message =
              cause instanceof Error
                ? cause.message
                : "Analysis generation failed";
            // Model not calling submitAnalysis is a transient issue worth retrying
            const retryable =
              cause instanceof Error &&
              cause.message.includes("did not call submitAnalysis");

            console.error("[generateAnalysisObject] Error:", message);
            if (retryable) {
              console.warn(
                "[generateAnalysisObject] Error is retryable, will retry...",
              );
            }

            return new AIError({
              cause,
              message,
              provider: config.providerName,
              retryable,
            });
          },
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("1 second"),
            while: (error) => error.retryable === true,
          }),
        ),
    };
  }),
}) {}
