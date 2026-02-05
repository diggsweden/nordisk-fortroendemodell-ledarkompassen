/**
 * Zod schemas for conversation storage types.
 *
 * These schemas provide runtime validation for stored conversation data,
 * ensuring type safety when loading from external storage (Valkey).
 *
 * Message validation is delegated to the AI SDK's safeValidateUIMessages
 * to stay in sync with SDK updates and avoid maintaining duplicate schemas.
 */

import { z } from "zod";

/**
 * Schema for stored conversation in Valkey.
 *
 * Note: conversationId is NOT stored - it's already the key in Valkey.
 * Message validation is handled by AI SDK's safeValidateUIMessages after parsing.
 */
export const StoredConversationSchema = z.object({
  /** Form this conversation belongs to */
  formId: z.string().min(1),
  /** Server-verified message history (validated by AI SDK after parsing) */
  messages: z.array(z.unknown()),
  /** Last citation index used (for RAG optimization) */
  lastCitationIndex: z.number().int(),
  /** ISO timestamp of creation */
  createdAt: z.iso.datetime({ offset: true }),
  /** ISO timestamp of last update */
  updatedAt: z.iso.datetime({ offset: true }),
});

/** Inferred type from schema (messages typed as unknown[], validated separately) */
export type StoredConversationParsed = z.infer<typeof StoredConversationSchema>;
