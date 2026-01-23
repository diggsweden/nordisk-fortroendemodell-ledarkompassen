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

import { Context, Layer } from 'effect';

import { allTools, type ToolName, type ToolsRecord } from './tools';
import type { AIToolConfiguration } from './types';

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
  readonly tools: ToolsRecord;

  /**
   * Get enabled tools based on AI configuration.
   *
   * Filters tools based on the form's aiConfiguration.tools array.
   * If no tools are configured, returns all tools.
   *
   * @param toolConfigs - Tool configuration from form's aiConfiguration
   * @returns Record of enabled tools
   */
  getEnabledTools(
    toolConfigs?: AIToolConfiguration[]
  ): Record<string, ToolsRecord[ToolName]>;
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
export class ToolRegistry extends Context.Tag('ToolRegistry')<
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
function createToolRegistryService(tools: ToolsRecord): ToolRegistryService {
  return {
    tools,

    getEnabledTools(toolConfigs?: AIToolConfiguration[]) {
      // If no config, return all tools
      if (!toolConfigs || toolConfigs.length === 0) {
        return { ...tools };
      }

      // Build enabled tools object
      const enabledTools: Record<string, ToolsRecord[ToolName]> = {};

      for (const config of toolConfigs) {
        if (config.enabled && config.name in tools) {
          const toolName = config.name as ToolName;
          enabledTools[toolName] = tools[toolName];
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
 * - editField: Suggest field values
 * - highlightField: Draw attention to fields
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
  createToolRegistryService(allTools)
);
