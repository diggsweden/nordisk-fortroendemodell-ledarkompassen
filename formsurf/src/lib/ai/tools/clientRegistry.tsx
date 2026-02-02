"use client";

/**
 * Client tool registry - collects all client-side tool executors.
 *
 * This registry parallels ToolRegistry (server-side) and provides
 * executors for tools that run in the browser.
 *
 * Tools like searchKnowledge that execute server-side are NOT included here.
 */

import { executor as editFieldsExecutor } from "./editFields/client";
import {
  TOOL_ID as EDIT_FIELDS_ID,
} from "./editFields/shared";

import { executor as highlightFieldsExecutor } from "./highlightFields/client";
import {
  TOOL_ID as HIGHLIGHT_FIELDS_ID,
} from "./highlightFields/shared";

import { executor as navigateFormExecutor } from "./navigateForm/client";
import {
  TOOL_ID as NAVIGATE_FORM_ID,
} from "./navigateForm/shared";

// =============================================================================
// Client Tool Registry
// =============================================================================

/**
 * Registry of all client-side tool executors.
 *
 * Maps tool IDs to their executor functions.
 * Server-only tools (like searchKnowledge) are not included.
 */
const clientTools = {
  [EDIT_FIELDS_ID]: editFieldsExecutor,
  [HIGHLIGHT_FIELDS_ID]: highlightFieldsExecutor,
  [NAVIGATE_FORM_ID]: navigateFormExecutor,
} as const;

/**
 * Tool names that have client-side executors.
 */
type ClientToolName = keyof typeof clientTools;

/**
 * Check if a tool name has a client-side executor.
 */
function isClientTool(toolName: string): toolName is ClientToolName {
  return toolName in clientTools;
}

// =============================================================================
// Type-safe Input/Output Mapping
// =============================================================================
/**
 * Get the executor for a specific tool.
 */
export function getClientToolExecutor(toolName: string) {
  if (!isClientTool(toolName)) {
    return null;
  }
  return clientTools[toolName];
}
