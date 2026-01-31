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
import type { AIToolConfiguration } from "./types";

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
   * Get enabled tools based on AI configuration.
   *
   * Filters tools based on the form's aiConfiguration.tools array.
   * If no tools are configured, returns all tools.
   *
   * @param toolConfigs - Tool configuration from form's aiConfiguration
   * @returns Record of enabled tools
   */
  getEnabledTools(toolConfigs?: AIToolConfiguration[]): ToolName[];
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
 * @param tools - The tools to include in the registry
 * @returns Tool registry service implementation
 */
function createToolRegistryService(tools: ToolSet): ToolRegistryService {
  return {
    tools,

    getEnabledTools(toolConfigs?: AIToolConfiguration[]) {
      // If no config, return all tools
      if (!toolConfigs || toolConfigs.length === 0) {
        return Object.keys(tools) as ToolName[];
      }

      // Build enabled tools object
      const enabledTools: ToolName[] = [];

      for (const config of toolConfigs) {
        if (config.enabled && config.name in tools) {
          const toolName = config.name as ToolName;
          enabledTools.push(toolName);
        }
      }

      return enabledTools;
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
