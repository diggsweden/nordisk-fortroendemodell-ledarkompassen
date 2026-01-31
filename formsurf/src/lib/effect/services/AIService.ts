/**
 * AI service for chat streaming.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 *
 * Dependencies:
 * - OpenAiProvider: Configured AI provider instance
 * - ToolRegistry: Available tools for AI interactions
 *
 * Configuration errors are handled at the provider layer boundary, not here.
 * Tool filtering is delegated to ToolRegistry.
 */

import { Effect } from 'effect';
import { smoothStream, stepCountIs, streamText } from 'ai';

import { AIError } from '../errors';
import { OpenAiProvider, OpenAiProviderLayer } from './OpenAiProvider';
import { ToolRegistry, ToolRegistryLayer } from './ToolRegistry';
import type { StreamTextParams } from './types';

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
 * - OpenAiProvider: For the configured AI provider instance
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
export class AIService extends Effect.Service<AIService>()('AIService', {
  accessors: true,
  dependencies: [OpenAiProviderLayer, ToolRegistryLayer],
  effect: Effect.gen(function* () {
    // Get dependencies from context
    const provider = yield* OpenAiProvider;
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
              // Use provider with model ID (defaults to gpt-4o-mini)
              model: provider(params.modelId ?? 'gpt-4o-mini'),
              system: params.systemPrompt,
              messages: params.messages,
              stopWhen: stepCountIs(5),
              activeTools,
              experimental_transform: smoothStream({ chunking: "word" }),
              tools,
              experimental_context: params.context,
            });
          },
          catch: (cause) =>
            new AIError({
              cause,
              message: cause instanceof Error ? cause.message : 'AI streaming failed',
              provider: 'openai',
            }),
        }),
    };
  }),
}) { }
