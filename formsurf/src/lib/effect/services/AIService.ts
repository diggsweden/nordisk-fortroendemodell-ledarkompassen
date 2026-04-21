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
  smoothStream,
  stepCountIs,
  streamText,
} from "ai";
import { Effect, Runtime } from "effect";

import { AIError } from "../errors";
import { AIProvider, AIProviderLayer } from "./AIProvider";
import { AIProviderConfig } from "./AIProviderConfig";
import { ToolRegistry, ToolRegistryLayer } from "./ToolRegistry";
import type { StreamTextParams } from "./types";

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
  dependencies: [AIProviderLayer, ToolRegistryLayer],
  effect: Effect.gen(function* () {
    // Get dependencies from context
    const provider = yield* AIProvider;
    const config = yield* AIProviderConfig;
    const registry = yield* ToolRegistry;

    // Capture runtime for bridging Effect programs into AI SDK callbacks.
    // AI SDK expects plain JS functions; Runtime.run*(rt) bridges back into
    // Effect so logging, spans, and error handling flow through OTel.
    const rt = yield* Effect.runtime();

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
    };
  }),
}) {}
