/**
 * AI tool definitions for form interaction.
 *
 * These tools allow the AI to interact with form fields via the chat interface.
 * Tool calls are executed on the client via the useClientTools hook.
 */

import { editFieldTool } from './editField';
import { highlightFieldTool } from './highlightField';
import { navigateFormTool } from './navigateForm';
import { searchKnowledgeTool } from './searchKnowledge';

// =============================================================================
// Tool Registry
// =============================================================================

/**
 * All available AI tools.
 *
 * This registry is provided to AIService via the ToolRegistry layer.
 * Forms can enable/disable specific tools via aiConfiguration.tools.
 */
export const allTools = {
  editField: editFieldTool,
  highlightField: highlightFieldTool,
  navigateForm: navigateFormTool,
  searchKnowledge: searchKnowledgeTool,
} as const;

/**
 * Tool name type derived from the registry.
 */
export type ToolName = keyof typeof allTools;

/**
 * Type for the tools record.
 */
export type ToolsRecord = typeof allTools;
