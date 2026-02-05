/**
 * Zod schemas for conversation storage types.
 *
 * These schemas provide runtime validation for stored conversation data,
 * ensuring type safety when loading from external storage (Valkey).
 */

import { z } from "zod";

/**
 * Schema for message parts in UIMessage format.
 *
 * The Vercel AI SDK uses dynamic type names for some parts:
 * - `tool-${toolName}` (e.g., tool-editFields, tool-searchKnowledge)
 * - `data-${dataName}` (for custom data parts)
 * - `dynamic-tool` (for tools not known at compile time)
 * - `step-start` (for multi-step operations)
 * - `source-document` (for document citations)
 *
 * We use a union of known types plus a catch-all for dynamic types.
 */

/** Text content part - the most common type we need to validate */
const TextPartSchema = z.object({
  type: z.literal("text"),
  text: z.string(),
});

/** Reasoning part (for chain-of-thought) */
const ReasoningPartSchema = z.object({
  type: z.literal("reasoning"),
  text: z.string(),
});

/** File attachment part */
const FilePartSchema = z.object({
  type: z.literal("file"),
  mediaType: z.string(),
  url: z.string(),
  filename: z.string().optional(),
});

/** Source URL citation part */
const SourceUrlPartSchema = z.object({
  type: z.literal("source"),
  source: z.object({
    sourceType: z.literal("url"),
    id: z.string(),
    url: z.string(),
    title: z.string().optional(),
  }),
});

/** Source document citation part */
const SourceDocumentPartSchema = z.object({
  type: z.literal("source-document"),
  sourceId: z.string(),
  mediaType: z.string(),
  title: z.string(),
  filename: z.string().optional(),
});

/** Step start part (for multi-step operations) */
const StepStartPartSchema = z.object({
  type: z.literal("step-start"),
});

/**
 * Dynamic/unknown part - catches tool-*, data-*, dynamic-tool, etc.
 * We validate that it has a type field but allow any other properties.
 */
const DynamicPartSchema = z
  .object({
    type: z.string(),
  })
  .passthrough();

/**
 * Combined message part schema.
 * Tries specific schemas first, falls back to dynamic for unknown types.
 */
export const MessagePartSchema = z.union([
  TextPartSchema,
  ReasoningPartSchema,
  FilePartSchema,
  SourceUrlPartSchema,
  SourceDocumentPartSchema,
  StepStartPartSchema,
  DynamicPartSchema,
]);

/**
 * Schema for UIMessage used in conversation storage.
 */
export const UIMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "system"]),
  parts: z.array(MessagePartSchema),
  // Optional metadata that may be present
  createdAt: z.coerce.date().optional(),
});

/**
 * Schema for stored conversation in Valkey.
 *
 * Used to validate data integrity when loading from storage.
 */
export const StoredConversationSchema = z.object({
  /** Unique conversation identifier */
  conversationId: z.string().uuid(),
  /** Form this conversation belongs to */
  formId: z.string().min(1),
  /** Server-verified message history */
  messages: z.array(UIMessageSchema),
  /** SHA-256 hash of serialized messages for integrity validation */
  stateHash: z.string(),
  /** Last citation index used (for RAG optimization) */
  lastCitationIndex: z.number().int(),
  /** ISO timestamp of creation */
  createdAt: z.string().datetime({ offset: true }),
  /** ISO timestamp of last update */
  updatedAt: z.string().datetime({ offset: true }),
});

/** Inferred types from schemas */
export type StoredConversationParsed = z.infer<typeof StoredConversationSchema>;
export type UIMessageParsed = z.infer<typeof UIMessageSchema>;
export type MessagePartParsed = z.infer<typeof MessagePartSchema>;
