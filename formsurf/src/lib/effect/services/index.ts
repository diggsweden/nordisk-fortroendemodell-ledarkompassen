/**
 * Effect services index - public exports and layer composition.
 *
 * IMPORTANT: SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 *
 * This module exports:
 * - FormService: Form loading and prompt building
 * - AIService: AI chat streaming and tool management
 * - AppLayer: Composed layer for Effect.provide
 *
 * Internal modules (not exported):
 * - OpenAiProvider: Internal dependency of AIService
 * - OpenAiProviderLayer: Composed into AppLayer
 * - ToolRegistry: Internal dependency of AIService
 * - ToolRegistryLayer: Composed into AppLayer
 */

import { Layer } from 'effect';

// =============================================================================
// Public Service Exports
// =============================================================================

export { FormService } from './FormService';
export { AIService } from './AIService';

// =============================================================================
// Public Type Exports
// =============================================================================

export type { StreamChatParams, FieldStateRecord, PromptContext } from './types';

// =============================================================================
// Internal Imports (not re-exported)
// =============================================================================

import { FormService } from './FormService';
import { AIService } from './AIService';
import { OpenAiProviderLayer } from './OpenAiProvider';
import { ToolRegistryLayer } from './ToolRegistry';

// =============================================================================
// App Layer
// =============================================================================

/**
 * Composed layer providing all application services.
 *
 * Layer composition:
 * - FormService.Default: Standalone, no dependencies
 * - AIService.Default: Depends on OpenAiProvider and ToolRegistry
 *
 * Error handling:
 * - ConfigError: Surfaces when OpenAiProviderLayer fails (missing OPENAI_API_KEY, etc.)
 * - AIError: Surfaces from AIService.streamChat calls
 *
 * @example
 * ```typescript
 * const program = Effect.gen(function* () {
 *   const form = yield* FormService.getById(formId);
 *   const stream = yield* AIService.streamChat({
 *     messages,
 *     systemPrompt,
 *     aiConfig: form.aiConfiguration,
 *   });
 *   return stream.toDataStreamResponse();
 * });
 *
 * const result = await program.pipe(
 *   Effect.provide(AppLayer),
 *   Effect.catchTag("ConfigError", handleConfigError),
 *   Effect.runPromise
 * );
 * ```
 */
export const AppLayer = Layer.mergeAll(
  FormService.Default,
  AIService.Default.pipe(
    Layer.provide(OpenAiProviderLayer),
    Layer.provide(ToolRegistryLayer)
  )
);
