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
  Output,
  smoothStream,
  stepCountIs,
  streamText,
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
// File Download Utilities
// =============================================================================

/**
 * Full URL prefix for upload URLs (e.g., "http://localhost:3001/uploads" or "https://domain.com/uploads").
 * If a URL starts with this, it's one of our local uploads.
 */
const UPLOADS_URL_PREFIX = process.env.UPLOADS_URL_PREFIX ?? "/uploads";

/**
 * Filesystem root where uploads are stored (e.g., "uploads" or "/app/uploads").
 * Stripping UPLOADS_URL_PREFIX from a URL gives the relative path under this directory.
 */
const UPLOADS_DISK_PATH = process.env.UPLOADS_DISK_PATH ?? "uploads";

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
  return url.toString().startsWith(UPLOADS_URL_PREFIX);
}

/**
 * Extract relative path from an upload URL by stripping the URL prefix.
 *
 * e.g., "http://localhost:3001/uploads/conv-123/file.png"
 *     → strips "http://localhost:3001/uploads"
 *     → "/conv-123/file.png"
 *     → "conv-123/file.png"
 */
function getRelativePathFromUrl(url: URL): string | null {
  const urlString = url.toString();
  const prefix = `${UPLOADS_URL_PREFIX}/`;
  if (!urlString.startsWith(prefix)) {
    return null;
  }
  return urlString.slice(prefix.length);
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
        const filePath = path.join(UPLOADS_DISK_PATH, relativePath);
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

            // Maximum number of searchKnowledge calls in the research phase
            const MAX_SEARCH_CALLS = 5;

            const languageRequirement = params.context?.locale
              ? `\n\nCRITICAL LANGUAGE REQUIREMENT: You MUST write the entire analysis in ${getLanguageName(params.context.locale)}. All text, headings, and content must be in ${getLanguageName(params.context.locale)}. Do not use any other language.`
              : "\n\nWrite the analysis in the same language the user is using.";

            const systemPrompt =
              (params.systemPrompt ?? "") + languageRequirement;

            const sharedProviderOptions = {
              mistral: {
                parallelToolCalls: false,
                structuredOutputs: true,
                strictJsonSchema: true,
              },
              openai: { parallelToolCalls: false },
            };

            // ================================================================
            // Phase 1: Research — gather information via searchKnowledge
            // ================================================================
            // Uses a dedicated generateText call with ONLY searchKnowledge.
            // Stops after MAX_SEARCH_CALLS steps (one search per step).
            // toolChoice: "required" forces the model to call the tool on
            // every step rather than responding with text.
            console.log("[generateAnalysisObject] Phase 1: Research");

            const researchSystemPrompt = [
              "You are a research assistant. Your ONLY job is to search the knowledge base for relevant information.",
              "On EVERY turn you MUST call the searchKnowledge tool with a focused query.",
              "Use different search queries each time to cover different aspects of the topic.",
              "Do NOT generate analysis or conclusions — just search for information.",
              systemPrompt,
            ]
              .filter(Boolean)
              .join("\n\n");

            const researchResult = await generateText({
              model: provider.languageModel,
              tools: { searchKnowledge: registryTools.searchKnowledge },
              toolChoice: "required",
              stopWhen: stepCountIs(MAX_SEARCH_CALLS),
              experimental_context: params.context,
              prompt: params.prompt,
              system: researchSystemPrompt,
              temperature: params.temperature ?? 0.3,
              providerOptions: sharedProviderOptions,
            });

            console.log(
              "[generateAnalysisObject] Research complete, steps:",
              researchResult.steps.length,
            );

            // Log each research step
            researchResult.steps.forEach((step, i) => {
              console.log(`[generateAnalysisObject] Research step ${i}:`, {
                toolCalls: step.toolCalls.map((tc) => tc.toolName),
                toolResults: step.toolResults.length,
              });
            });

            // Collect source documents from research for citation correlation
            const sources: SourceDocument[] = researchResult.steps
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

            // Build research context string for the analysis phase
            const researchContext = sources
              .map(
                (doc) => `[Source ${doc.index}] ${doc.title}:\n${doc.content}`,
              )
              .join("\n\n---\n\n");

            // ================================================================
            // Phase 2: Analysis — generate structured report
            // ================================================================
            // Uses Output.object() for structured output via the model's
            // native JSON mode. No tool calling involved — this completely
            // avoids the issue where Mistral generates tool calls for tools
            // from conversation history.
            console.log("[generateAnalysisObject] Phase 2: Analysis");

            // Build the analysis prompt with research results and citation instructions
            const citationInstructions = researchContext
              ? [
                  "## Research Results",
                  "",
                  "The following sources were retrieved from the knowledge base during research.",
                  "Each source is labeled [Source N] where N is its index number.",
                  "",
                  "### Citation Instructions",
                  'When you reference information from a source, include a citation in the "citations" field.',
                  "Each citation needs:",
                  '- "indexes": an array of source index numbers (the N from [Source N])',
                  '- "reasoning": a brief explanation of how the source supports your finding',
                  "",
                  "Example: if you reference [Source 0] and [Source 3], use indexes: [0, 3]",
                  "",
                  "### Sources",
                  "",
                  researchContext,
                ].join("\n")
              : null;

            const analysisPrompt = citationInstructions
              ? `${params.prompt}\n\n${citationInstructions}`
              : params.prompt;

            const analysisResult = await generateText({
              model: provider.languageModel,
              output: Output.object({
                schema: params.schema,
                description:
                  "A comprehensive analysis report based on the provided research results.",
              }),
              experimental_context: params.context,
              prompt: analysisPrompt,
              system: systemPrompt,
              temperature: params.temperature ?? 0.3,
              maxOutputTokens: params.maxTokens,
              providerOptions: sharedProviderOptions,
            });

            console.log("[generateAnalysisObject] Analysis complete");
            console.log(
              "[generateAnalysisObject] Finish reason:",
              analysisResult.finishReason,
            );

            const report = analysisResult.output;

            if (!report) {
              throw new Error(
                "Model did not generate a valid analysis. No structured output was returned.",
              );
            }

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
}) {}
