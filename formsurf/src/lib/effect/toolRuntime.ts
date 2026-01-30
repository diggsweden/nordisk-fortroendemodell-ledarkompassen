/**
 * Runtime for AI tool execution.
 *
 * This is a separate runtime from appRuntime to avoid circular dependencies.
 * Tools that need Effect services use this runtime instead of appRuntime.
 *
 * Contains only the services needed for tool execution:
 * - FormKnowledgeService (for searchKnowledge tool)
 *
 * Add more services here as tools require them.
 */

import { ManagedRuntime } from "effect";

import { FormKnowledgeService } from "./services/FormKnowledgeService";

const ToolExecutionLayer = FormKnowledgeService.Default;

export const toolRuntime = ManagedRuntime.make(ToolExecutionLayer);
