/**
 * AI service for chat streaming.
 *
 * Dependencies:
 * - AIProvider: Configured AI provider instance (Mistral or OpenAI)
 * - AIProviderConfig: Provider configuration (provider name)
 * - ToolRegistry: Available tools for AI interactions
 * - FileStorageService: For reading uploaded files (experimental_download)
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

import {
  convertToModelMessages,
  type Experimental_DownloadFunction,
  smoothStream,
  stepCountIs,
  streamText,
} from "ai";
import { Context, Effect, Layer } from "effect";
import { runWithServices } from "@/lib/effect/request-span";

import { aiTelemetry } from "@/lib/observability/ai-telemetry";
import { AIError } from "../errors";
import { AIProvider, AIProviderLayer } from "./AIProvider";
import { AIProviderConfig } from "./AIProviderConfig";

import { FileStorageService } from "./FileStorageService";
import { type ToolName, ToolRegistry, ToolRegistryLayer } from "./ToolRegistry";
import type { StreamTextParams } from "./types";

/**
 * Force download files from filesystem instead of letting model fetch URLs.
 * Required when the server is behind basic auth (model can't authenticate).
 */
const FORCE_DOWNLOAD_FILES = process.env.FORCE_DOWNLOAD_FILES === "true";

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
 * - FileStorageService: For reading uploaded files via readByUrl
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
export class AIService extends Context.Service<AIService>()("AIService", {
  make: Effect.gen(function* () {
    // Get dependencies from context
    const provider = yield* AIProvider;
    const config = yield* AIProviderConfig;
    const registry = yield* ToolRegistry;

    const fileStorage = yield* FileStorageService;

    // Capture services for bridging Effect programs into AI SDK callbacks.
    // AI SDK expects plain JS functions; runWithServices(services) bridges back
    // into Effect so logging, spans, and error handling flow through OTel.
    const services = yield* Effect.context();

    /**
     * Create a download handler bound to a specific conversation.
     * Enforces that file downloads are scoped to the current conversation.
     * Delegates to FileStorageService.readByUrl for path resolution and I/O.
     */
    const createDownloadHandler = (
      conversationId?: string,
    ): Experimental_DownloadFunction => {
      return (options) =>
        runWithServices(services)(
          Effect.all(
            options.map(({ url, isUrlSupportedByModel }) => {
              // Internal upload URLs (e.g. http://localhost/uploads/…) are
              // unreachable from the model provider — Mistral rejects non-https
              // URLs outright. Always inline these so the model gets the bytes.
              const mustInline =
                FORCE_DOWNLOAD_FILES || fileStorage.isInternalUploadUrl(url);
              return !isUrlSupportedByModel || mustInline
                ? fileStorage.readByUrl(url, conversationId)
                : Effect.succeed(null);
            }),
            { concurrency: "unbounded" },
          ).pipe(
            Effect.withSpan("ai.downloadFiles", {
              attributes: { fileCount: options.length, conversationId },
            }),
          ),
        );
    };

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
      streamText: Effect.fn("ai.streamText", {
        attributes: { provider: config.providerName },
      })(
        function* (params: StreamTextParams) {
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
          const conversationId = params.runtimeContext?.conversationId;

          return yield* Effect.try({
            try: () =>
              streamText({
                model: provider.languageModel,
                // No allowlist: runtimeContext below is the generation's own
                // state, not a telemetry label, so it is not exported.
                telemetry: aiTelemetry("chat"),
                system: params.systemPrompt.systemPrompt,
                messages,
                // aiConfig.tools is authored as loose strings
                // (AIToolConfiguration); assert they are registry tool names.
                activeTools: params.aiConfig.tools as ToolName[] | undefined,
                experimental_transform: smoothStream({ chunking: "word" }),
                experimental_download: createDownloadHandler(conversationId),
                tools,
                abortSignal: params.abortSignal,
                // Shared generation state (v7): flows through the lifecycle.
                runtimeContext: params.runtimeContext,
                // Per-tool context (v7): each tool reads its own validated
                // context via options.context, keyed by tool name here.
                toolsContext: params.toolsContext,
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
        },
        Effect.tapError((error) => Effect.logError(error)),
      ),
    };
  }),
}) {
  static readonly layerWithoutDependencies = Layer.effect(this, this.make);
  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide([
      AIProviderLayer,
      ToolRegistryLayer,
      FileStorageService.layer,
    ]),
  );
}
