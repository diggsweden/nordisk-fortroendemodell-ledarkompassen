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
 * - FormKnowledgeService: RAG knowledge base operations
 * - AppLayer: Composed layer for Effect.provide
 */

import { Layer } from "effect";
import { AIService } from "./AIService";
import { FormKnowledgeService } from "./FormKnowledgeService";
import { FormService } from "./FormService";

export const AppLayer = Layer.mergeAll(
  FormService.Default,
  FormKnowledgeService.Default,
  AIService.Default,
);
