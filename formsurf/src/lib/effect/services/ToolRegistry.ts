/**
 * Tool registry service for providing AI tools via Effect layers.
 *
 * This module provides available tools to AIService via Effect's dependency
 * injection. Tools are filtered based on form's aiConfiguration.tools setting.
 *
 * INTERNAL MODULE - Not exported from services/index.ts
 *
 * Future enhancement: Export createToolRegistry() factory for dynamic tool composition.
 */

import type { InferUITools, ToolSet } from "ai";
import { Context, Layer } from "effect";

import { editFieldsTool } from "@/lib/ai/tools/editFields/server";
import { highlightFieldsTool } from "@/lib/ai/tools/highlightFields/server";
import { navigateFormTool } from "@/lib/ai/tools/navigateForm/server";
import { searchKnowledgeTool } from "@/lib/ai/tools/searchKnowledge/server";

// =============================================================================
// Tool Registry
// =============================================================================

/**
 * All available AI tools.
 *
 * This registry is provided to AIService via the ToolRegistry layer.
 * Forms can enable/disable specific tools via aiConfiguration.tools.
 */
export const tools = {
  editFields: editFieldsTool,
  highlightFields: highlightFieldsTool,
  navigateForm: navigateFormTool,
  searchKnowledge: searchKnowledgeTool,
} satisfies ToolSet;

export type FormSurfTools = InferUITools<typeof tools>;

/**
 * Tool name type derived from the registry.
 */
export type ToolName = keyof typeof tools;

// =============================================================================
// Tool Registry Service Interface
// =============================================================================

/**
 * Service interface for the tool registry.
 */
export interface ToolRegistryService {
  /**
   * All available tools in this registry.
   */
  readonly tools: ToolSet;

  /**
   * Get enabled tool names based on AI configuration.
   *
   * Filters tools based on the form's aiConfiguration.tools array.
   * If no tools are configured, returns all tool names.
   *
   * @param enabledToolNames - Array of tool names from form's aiConfiguration
   * @returns Array of enabled tool names
   */
  getEnabledTools(enabledToolNames?: string[]): ToolName[];
}

// =============================================================================
// Tool Registry Context Tag
// =============================================================================

/**
 * Context tag for the tool registry.
 *
 * This is an internal service - consumers should use AIService instead.
 * The registry provides available tools that AIService filters based on
 * form configuration.
 */
export class ToolRegistry extends Context.Tag("ToolRegistry")<
  ToolRegistry,
  ToolRegistryService
>() {}

// =============================================================================
// Tool Registry Implementation
// =============================================================================

/**
 * Create a tool registry service implementation.
 *
 * @param registryTools - The tools to include in the registry
 * @returns Tool registry service implementation
 */
function createToolRegistryService(
  registryTools: ToolSet,
): ToolRegistryService {
  const allToolNames = Object.keys(registryTools) as ToolName[];

  return {
    tools: registryTools,

    getEnabledTools(enabledToolNames?: string[]) {
      // If no config, return all tools
      if (!enabledToolNames || enabledToolNames.length === 0) {
        return allToolNames;
      }

      // Filter to only valid tool names that exist in registry
      return enabledToolNames.filter(
        (name): name is ToolName => name in registryTools,
      );
    },
  };
}

// =============================================================================
// Tool Registry Layer
// =============================================================================

/**
 * Layer that provides the default tool registry.
 *
 * Includes all standard form interaction tools:
 * - editFields: Suggest values for one or more fields (batch)
 * - highlightFields: Draw attention to one or more fields (batch)
 * - navigateForm: Navigate multi-step forms
 * - searchKnowledge: Query knowledge base (RAG)
 *
 * @example Usage in layer composition
 * ```typescript
 * const AppLayer = Layer.mergeAll(
 *   FormService.Default,
 *   AIService.Default.pipe(
 *     Layer.provide(OpenAiProviderLayer),
 *     Layer.provide(ToolRegistryLayer)
 *   )
 * );
 * ```
 *
 * @remarks
 * Future: Consider createToolRegistry() factory for custom tool sets.
 */
export const ToolRegistryLayer = Layer.succeed(
  ToolRegistry,
  createToolRegistryService(tools),
);
