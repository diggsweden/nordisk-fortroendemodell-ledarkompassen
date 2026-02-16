/**
 * Analysis tool registry service for providing AI tools during structured output generation.
 *
 * This module provides analysis-specific tools to AIService.generateObject via Effect's
 * dependency injection. Separate from ToolRegistry (used for chat) to allow different
 * tool sets for analysis vs chat interactions.
 *
 * The layer is effectful: it captures the fiber runtime at construction time
 * and passes it to tool factories via a ToolContext.
 *
 * INTERNAL MODULE - Not exported from services/index.ts
 */

import type { ToolSet } from "ai";
import { Context, Effect, Layer } from "effect";

import * as searchKnowledge from "@/lib/ai/tools/searchKnowledge/server";
import type { ToolContext } from "@/lib/ai/tools/types";

import type { FormKnowledgeService } from "./FormKnowledgeService";

// =============================================================================
// Analysis Tool Registry Types
// =============================================================================

/**
 * Tool name type for the analysis registry.
 * Used for type-safe tool configuration in AnalysisConfiguration.
 */
export type AnalysisToolName = "searchKnowledge";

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
  readonly tools: ToolSet;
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
>() {}

// =============================================================================
// Analysis Tool Registry Layer
// =============================================================================

/**
 * Effectful layer that provides the analysis tool registry.
 *
 * Captures the fiber runtime (with FormKnowledgeService) and passes it
 * to the searchKnowledge factory via a ToolContext.
 *
 * Currently includes:
 * - searchKnowledge: Query knowledge base (RAG) for citations
 *
 * Requires FormKnowledgeService in the environment.
 */
export const AnalysisToolRegistryLayer = Layer.effect(
  AnalysisToolRegistry,
  Effect.gen(function* () {
    const runtime = yield* Effect.runtime<FormKnowledgeService>();

    const ctx: ToolContext = { runtime };

    const tools = {
      searchKnowledge: searchKnowledge.create(ctx),
    } satisfies ToolSet;

    return { tools };
  }),
);
