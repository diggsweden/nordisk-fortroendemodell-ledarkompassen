/**
 * Tool registry service for providing AI tools via Effect layers.
 *
 * This module provides available tools to AIService via Effect's dependency
 * injection. Tools are filtered based on form's aiConfiguration.tools setting.
 *
 * The layer is effectful: it captures the fiber services at construction time
 * and passes it to tool factories via a ToolContext. This allows server-executed
 * tools (like searchKnowledge) to run Effect programs without a separate
 * ManagedRuntime.
 *
 * INTERNAL MODULE - Not exported from services/index.ts
 */

import type { InferUITools, ToolSet } from "ai";
import { Context, Effect, Layer } from "effect";

import * as editFields from "@/lib/ai/tools/editFields/server";
import * as highlightFields from "@/lib/ai/tools/highlightFields/server";
import * as navigateForm from "@/lib/ai/tools/navigateForm/server";
import * as searchKnowledge from "@/lib/ai/tools/searchKnowledge/server";
import type { ToolContext } from "@/lib/ai/tools/types";

import type { FormKnowledgeService } from "./FormKnowledgeService";

// =============================================================================
// Tool Registry Types
// =============================================================================

/**
 * Tool names derived from the registry.
 * Built dynamically at layer construction via tool factories.
 */
export type ToolName =
  | "editFields"
  | "highlightFields"
  | "navigateForm"
  | "searchKnowledge";

/**
 * Inferred UI tools type for client-side type safety.
 * Uses the static tool exports for type inference only.
 */
const _typeOnlyTools = {
  editFields: editFields.editFieldsTool,
  highlightFields: highlightFields.highlightFieldsTool,
  navigateForm: navigateForm.navigateFormTool,
  searchKnowledge: searchKnowledge.create({} as ToolContext),
} satisfies ToolSet;

export type FormSurfTools = InferUITools<typeof _typeOnlyTools>;

/**
 * Concrete tool set type. Kept specific (not widened to `ToolSet`) so the AI
 * SDK can infer each tool's context via `InferToolSetContext` — only
 * `searchKnowledge` declares a `contextSchema`, so the inferred toolsContext is
 * `{ searchKnowledge: SearchKnowledgeContext }`; context-free tools are omitted.
 */
export type FormSurfToolSet = typeof _typeOnlyTools;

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
  readonly tools: FormSurfToolSet;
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
export class ToolRegistry extends Context.Service<
  ToolRegistry,
  ToolRegistryService
>()("ToolRegistry") {}

// =============================================================================
// Tool Registry Layer
// =============================================================================

/**
 * Effectful layer that provides the default tool registry.
 *
 * Captures the fiber services (with FormKnowledgeService) and passes them
 * to each tool factory via a ToolContext. This eliminates the need for
 * a separate toolRuntime ManagedRuntime.
 *
 * Includes all standard form interaction tools:
 * - editFields: Suggest values for one or more fields (batch)
 * - highlightFields: Draw attention to one or more fields (batch)
 * - navigateForm: Navigate multi-step forms
 * - searchKnowledge: Query knowledge base (RAG)
 *
 * Requires FormKnowledgeService in the environment.
 */
export const ToolRegistryLayer = Layer.effect(
  ToolRegistry,
  Effect.gen(function* () {
    const services = yield* Effect.context<FormKnowledgeService>();

    const ctx: ToolContext = { services };

    const tools = {
      editFields: editFields.create(ctx),
      highlightFields: highlightFields.create(ctx),
      navigateForm: navigateForm.create(ctx),
      searchKnowledge: searchKnowledge.create(ctx),
    } satisfies ToolSet;

    return { tools };
  }),
);
