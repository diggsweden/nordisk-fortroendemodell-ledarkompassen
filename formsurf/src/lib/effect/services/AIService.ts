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
  convertToModelMessages,
  type Experimental_DownloadFunction,
  generateText,
  hasToolCall,
  smoothStream,
  stepCountIs,
  streamText,
  tool,
} from "ai";
import { Effect, Runtime, Schedule } from "effect";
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
import type { GenerateAnalysisParams, StreamTextParams } from "./types";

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
 * Download a file from the local uploads directory.
 *
 * Pure Effect program — logging and I/O flow through Effect.
 * Bridged to the AI SDK's callback type via Runtime.runPromise at the call site.
 */
const downloadFile = (url: URL) =>
  Effect.gen(function* () {
    if (!isInternalUploadUrl(url)) return null;

    const relativePath = getRelativePathFromUrl(url);
    if (!relativePath) {
      yield* Effect.logWarning("Could not extract path from URL", {
        url: url.toString(),
      });
      return null;
    }

    const filePath = path.join(UPLOADS_DIR, relativePath);
    const ext = path.extname(filePath);
    const data = yield* Effect.tryPromise(() => fs.readFile(filePath)).pipe(
      Effect.catchAll((error) =>
        Effect.logError("Failed to read file", { error, relativePath }).pipe(
          Effect.as(null),
        ),
      ),
    );

    if (!data) return null;
    return { data: new Uint8Array(data), mediaType: getMimeType(ext) };
  });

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

    // Capture runtime for bridging Effect programs into AI SDK callbacks.
    // AI SDK expects plain JS functions; Runtime.run*(rt) bridges back into
    // Effect so logging, spans, and error handling flow through OTel.
    const rt = yield* Effect.runtime<never>();

    const handleDownload: Experimental_DownloadFunction = (options) =>
      Runtime.runPromise(rt)(
        Effect.all(
          options.map(({ url, isUrlSupportedByModel }) =>
            isUrlSupportedByModel && !FORCE_DOWNLOAD_FILES
              ? Effect.succeed(null)
              : downloadFile(url),
          ),
          { concurrency: "unbounded" },
        ).pipe(
          Effect.withSpan("ai.downloadFiles", {
            attributes: { fileCount: options.length },
          }),
        ),
      );

    return {
      /**
       * Stream a chat response with the configured AI model.
       *
       * Requires ValidatedMessages and ValidatedSystemPrompt — the caller must
       * run guardrails validation and load validated conversation data first.
       * Converts messages to model format internally.
       *
       * @param params - Chat streaming parameters (with validated types)
       * @returns Effect that yields a stream result or fails with AIError
       */
      streamText: (params: StreamTextParams) =>
        Effect.gen(function* () {
          // Convert validated messages to AI SDK model format
          const messages = yield* Effect.tryPromise({
            try: () => convertToModelMessages(params.messages.messages),
            catch: (cause) =>
              new AIError({
                cause,
                message: "Failed to convert messages to model messages",
                provider: config.providerName,
              }),
          });

          const tools = registry.tools;

          return yield* Effect.try({
            try: () =>
              streamText({
                model: provider.languageModel,
                system: params.systemPrompt.systemPrompt,
                messages,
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
              }),
            catch: (cause) =>
              new AIError({
                cause,
                message:
                  cause instanceof Error
                    ? cause.message
                    : "AI streaming failed",
                provider: config.providerName,
              }),
          });
        }).pipe(
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("ai.streamText", {
            attributes: { provider: config.providerName },
          }),
        ),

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
      generateAnalysisObject: <T>(params: GenerateAnalysisParams<T>) =>
        Effect.gen(function* () {
          const { tools: registryTools } = analysisRegistry;

          const submitAnalysisTool = tool({
            description:
              "Submit the final analysis report after completing research. Call this tool ONLY after you have gathered all necessary information from searchKnowledge.",
            inputSchema: params.schema,
          });

          const MAX_SEARCH_CALLS = 3;

          // Wrap searchKnowledge with an execution guard.
          // The AI SDK uses the original `tools` object for parsing and execution,
          // NOT the filtered `stepTools` from prepareStep. This means the model can
          // hallucinate a searchKnowledge call even when only submitAnalysis is active,
          // and the SDK will still execute it. The guard prevents actual KB queries
          // after the limit and returns an empty result instead.
          let searchCallsExecuted = 0;
          const originalSearchExecute =
            // biome-ignore lint/style/noNonNullAssertion: Vilgot explain pls :-)
            registryTools.searchKnowledge.execute!;

          const allTools = {
            ...registryTools,
            searchKnowledge: {
              ...registryTools.searchKnowledge,
              execute: (...args: Parameters<typeof originalSearchExecute>) =>
                Runtime.runPromise(rt)(
                  Effect.gen(function* () {
                    searchCallsExecuted++;
                    if (searchCallsExecuted > MAX_SEARCH_CALLS) {
                      yield* Effect.logWarning("searchKnowledge blocked", {
                        callCount: searchCallsExecuted,
                        limit: MAX_SEARCH_CALLS,
                      });
                      return { documents: [] };
                    }
                    return yield* Effect.promise(async () =>
                      originalSearchExecute(...args),
                    );
                  }),
                ),
            },
            submitAnalysis: submitAnalysisTool,
          };

          // --- System prompt (pure) ---

          const systemPrompt =
            (params.systemPrompt ?? "") +
            (params.context?.locale
              ? `\n\nCRITICAL LANGUAGE REQUIREMENT: You MUST write the entire analysis in ${getLanguageName(params.context.locale)}. All text, headings, and content must be in ${getLanguageName(params.context.locale)}. Do not use any other language.`
              : "\n\nWrite the analysis in the same language the user is using.");

          // --- generateText call (async AI SDK boundary) ---

          const result = yield* Effect.tryPromise({
            try: () =>
              generateText({
                model: provider.languageModel,
                tools: allTools,
                activeTools: [...(params.activeTools ?? []), "submitAnalysis"],
                stopWhen: [hasToolCall("submitAnalysis"), stepCountIs(10)],
                experimental_context: params.context,
                prompt: params.prompt,
                system: systemPrompt,
                temperature: params.temperature ?? 0.3,
                maxOutputTokens: params.maxTokens,
                providerOptions: {
                  mistral: {
                    parallelToolCalls: false,
                    structuredOutputs: true,
                  },
                  openai: { parallelToolCalls: false },
                },
                // Defense-in-depth: limit searchKnowledge calls and force submitAnalysis.
                // 1) system prompt override, 2) activeTools + toolChoice, 3) execution guard above.
                prepareStep: ({ steps, stepNumber }) =>
                  Runtime.runSync(rt)(
                    Effect.gen(function* () {
                      const searchCallCount = steps
                        .flatMap((step) => step.toolCalls)
                        .filter(
                          (tc) => tc.toolName === "searchKnowledge",
                        ).length;

                      yield* Effect.logDebug("prepareStep", {
                        stepNumber,
                        searchCallCount,
                      });

                      if (searchCallCount >= MAX_SEARCH_CALLS) {
                        yield* Effect.logDebug(
                          "Max searches reached, forcing submitAnalysis",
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

                      return {};
                    }),
                  ),
              }),
            catch: (cause) =>
              new AIError({
                cause,
                message:
                  cause instanceof Error
                    ? cause.message
                    : "Analysis generation failed",
                provider: config.providerName,
              }),
          });

          // --- Extract submitAnalysis result (typed error) ---

          const submitCall = result.toolCalls.find(
            (tc) => tc.toolName === "submitAnalysis",
          );

          if (!submitCall) {
            return yield* new AIError({
              cause: null,
              message:
                "Model did not call submitAnalysis tool. The analysis was not generated.",
              retryable: true,
              provider: config.providerName,
            });
          }

          // --- Collect sources (pure) ---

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

          return { output: submitCall.input as T, sources };
        }).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("1 second"),
            while: (error) =>
              error._tag === "AIError" && error.retryable === true,
          }),
          Effect.tapError((error) => Effect.logError(error)),
          Effect.withSpan("ai.generateAnalysisObject", {
            attributes: { provider: config.providerName },
          }),
        ),
    };
  }),
}) {}
