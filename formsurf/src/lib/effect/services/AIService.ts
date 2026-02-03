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
 * - AIProviderConfig: Provider configuration (provider name, model ID)
 * - ToolRegistry: Available tools for AI interactions
 *
 * Configuration is read from environment variables:
 * - AI_PROVIDER: "mistral" | "openai" (defaults to "mistral")
 * - AI_MODEL_ID: Model ID (defaults based on provider)
 *
 * Configuration errors are handled at the provider layer boundary, not here.
 * Tool filtering is delegated to ToolRegistry.
 */

import { smoothStream, streamText } from "ai";
import { Effect } from "effect";

import { AIError } from "../errors";
import {
  AIProvider,
  AIProviderConfig,
  AIProviderFullLayer,
} from "./AIProviderConfig";
import { ToolRegistry, ToolRegistryLayer } from "./ToolRegistry";
import type { StreamTextParams } from "./types";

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
 * const stream = yield* AIService.streamText({
 *   messages,
 *   systemPrompt,
 *   aiConfig: form.aiConfiguration,
 * });
 * return stream.toDataStreamResponse();
 * ```
 */
export class AIService extends Effect.Service<AIService>()("AIService", {
  accessors: true,
  dependencies: [AIProviderFullLayer, ToolRegistryLayer],
  effect: Effect.gen(function* () {
    // Get dependencies from context
    const provider = yield* AIProvider;
    const config = yield* AIProviderConfig;
    const registry = yield* ToolRegistry;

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
            const activeTools = registry.getEnabledTools(params.aiConfig.tools);
            const tools = registry.tools;

            return streamText({
              // Use provider with model ID from config (can be overridden per-request)
              model: provider(params.modelId ?? config.modelId),
              system: params.systemPrompt,
              messages: params.messages,
              activeTools,
              experimental_transform: smoothStream({ chunking: "word" }),
              tools,
              experimental_context: params.context,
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
    };
  }),
}) {}
