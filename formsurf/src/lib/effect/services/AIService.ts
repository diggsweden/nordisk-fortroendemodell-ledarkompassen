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

import { smoothStream, streamText } from "ai";
import { Effect } from "effect";

import { AIError } from "../errors";
import { AIProvider, AIProviderFullLayer } from "./AIProvider";
import { AIProviderConfig } from "./AIProviderConfig";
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
              maxOutputTokens: params.aiConfig.maxTokens,
              // Disable parallel tool calls for consistent sequential execution
              providerOptions: {
                mistral: {
                  parallelToolCalls: false,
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
    };
  }),
}) {}
