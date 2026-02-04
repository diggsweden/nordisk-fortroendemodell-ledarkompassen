/**
 * Analysis tool registry service for providing AI tools during structured output generation.
 *
 * This module provides analysis-specific tools to AIService.generateObject via Effect's
 * dependency injection. Separate from ToolRegistry (used for chat) to allow different
 * tool sets for analysis vs chat interactions.
 *
 * INTERNAL MODULE - Not exported from services/index.ts
 */

import type { ToolSet } from "ai";
import { Context, Layer } from "effect";

import { searchKnowledgeTool } from "@/lib/ai/tools/searchKnowledge/server";

// =============================================================================
// Analysis Tool Registry
// =============================================================================

/**
 * All available AI tools for analysis generation.
 *
 * This registry is provided to AIService.generateObject via the AnalysisToolRegistry layer.
 * Forms can enable/disable specific tools via analysisConfiguration.tools.
 */
export const analysisTools = {
  searchKnowledge: searchKnowledgeTool,
} satisfies ToolSet;

/**
 * Tool name type derived from the analysis registry.
 * Used for type-safe tool configuration in AnalysisConfiguration.
 */
export type AnalysisToolName = keyof typeof analysisTools;

// =============================================================================
// Analysis Tool Registry Service Interface
// =============================================================================

/**
 * Service interface for the analysis tool registry.
 */
export interface AnalysisToolRegistryService {
  /**
   * All available tools for analysis generation.
   */
  readonly tools: typeof analysisTools;
}

// =============================================================================
// Analysis Tool Registry Context Tag
// =============================================================================

/**
 * Context tag for the analysis tool registry.
 *
 * This is an internal service - consumers should use AIService.generateObject instead.
 * The registry provides available tools that AIService filters based on
 * form's analysisConfiguration.tools setting.
 */
export class AnalysisToolRegistry extends Context.Tag("AnalysisToolRegistry")<
  AnalysisToolRegistry,
  AnalysisToolRegistryService
>() { }

// =============================================================================
// Analysis Tool Registry Layer
// =============================================================================

/**
 * Layer that provides the analysis tool registry.
 *
 * Currently includes:
 * - searchKnowledge: Query knowledge base (RAG) for citations
 *
 * @example Usage in layer composition
 * ```typescript
 * const AppLayer = Layer.mergeAll(
 *   FormService.Default,
 *   AIService.Default.pipe(
 *     Layer.provide(OpenAiProviderLayer),
 *     Layer.provide(AnalysisToolRegistryLayer)
 *   )
 * );
 * ```
 */
export const AnalysisToolRegistryLayer = Layer.succeed(AnalysisToolRegistry, {
  tools: analysisTools,
});
