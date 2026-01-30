/**
 * Form-level type definitions.
 *
 * These types define the structure for complete form definitions
 * including AI configuration and tool settings.
 */

import type { SystemModelMessage } from "ai";
import type { z } from "zod";
import type { SupportedLocale } from "@/i18n/routing";

/**
 * Shared value type for all form fields.
 * Covers the common data types used in form inputs.
 */
export type FieldValue = string | string[] | boolean | number;

/**
 * Configuration for an AI tool available to the form.
 */
export type AIToolConfiguration = {
  /** Tool identifier (e.g., 'editField', 'highlightField', 'searchKnowledge') */
  name: string;
  /** Whether this tool is enabled for this form */
  enabled: boolean;
  /** Tool-specific configuration options */
  config?: Record<string, unknown>;
};

/**
 * AI configuration for a form.
 *
 * Defines how the AI assistant behaves when helping users
 * fill out this form.
 */
export type AIConfiguration = {
  /**
   * System prompt messages for the AI assistant.
   *
   * Each message represents a logical section of the system context.
   * The AI SDK supports multiple system messages for structured prompts.
   */
  systemPrompt: SystemModelMessage[];
  /** Available AI tools and their configuration */
  tools?: AIToolConfiguration[];
  /** Maximum tokens for AI responses */
  maxTokens?: number;
  /** Temperature for AI responses (0-1) */
  temperature?: number;
};

/**
 * Messages object type for form-specific translations.
 * Uses a recursive structure to support nested keys.
 */

// biome-ignore lint/suspicious/noExplicitAny: Cba typing this right now.
export type Messages = Record<string, any>;

/**
 * Loader function for form messages.
 */
export type MessageLoader = () => Promise<{ default: Messages }>;

/**
 * Complete form definition with schema and AI configuration.
 *
 * @template TSchema - The Zod object schema type
 *
 * @example
 * ```typescript
 * const registrationForm: Form<typeof registrationSchema> = {
 *   id: 'user-registration',
 *   nameKey: 'registration.name',
 *   schema: registrationSchema,
 *   aiConfiguration: {
 *     systemPrompt: [{ role: 'system', content: 'You are a helpful assistant.' }],
 *   },
 *   // Only SupportedLocale keys allowed, but not all required
 *   messages: {
 *     en: () => import('./messages/en.json'),
 *     sv: () => import('./messages/sv.json'),
 *     // es: () => ...  // Error: 'es' not in SupportedLocale
 *   },
 * };
 * ```
 */
export type Form<
  TSchema extends z.ZodObject<z.ZodRawShape> = z.ZodObject<z.ZodRawShape>,
> = {
  /** Unique form identifier (used in API routes) */
  id: string;
  /** i18n key for the form name */
  nameKey: string;
  /** i18n key for the form description */
  descriptionKey?: string;
  /** Zod schema defining the form fields */
  schema: TSchema;
  /** AI assistant configuration */
  aiConfiguration: AIConfiguration;
  /**
   * Message loaders keyed by locale.
   * Only global SupportedLocale keys are allowed, but not all are required.
   * Supported locales for this form are inferred from the keys present.
   */
  messages: Partial<Record<SupportedLocale, MessageLoader>>;
  /**
   * Suggested prompts for the AI chat, keyed by locale.
   * Common questions users might ask about this form.
   */
  suggestions?: Partial<Record<SupportedLocale, string[]>>;
};

/**
 * Get the supported locales from a form definition.
 */
export function getFormLocales(form: Form): string[] {
  return Object.keys(form.messages);
}

/**
 * Collection name suffix for RAG knowledge collections.
 * Must match the COLLECTION_SUFFIX in chroma/ingest.py
 */
const COLLECTION_SUFFIX = "-docs";

/**
 * Derive the ChromaDB collection name from a form ID.
 *
 * This is the single source of truth for collection naming.
 * The Python ingest script uses the same convention: {formId}-docs
 *
 * @param formId - The form's unique identifier
 * @returns The collection name for ChromaDB queries
 */
export function getKnowledgeCollection(formId: string): string {
  return `${formId}${COLLECTION_SUFFIX}`;
}

/**
 * Load messages for a specific locale from a form.
 *
 * @throws Error if the locale is not supported by the form
 */
export async function getMessages(
  form: Form,
  locale: string,
): Promise<Messages> {
  const loaders = form.messages as Record<string, MessageLoader | undefined>;
  const loader = loaders[locale];
  if (!loader) {
    throw new Error(`Form "${form.id}" does not support locale "${locale}"`);
  }
  const result = await loader();
  return result.default;
}

/**
 * Infer the data type from a Form definition.
 *
 * @example
 * ```typescript
 * type RegistrationData = FormData<typeof registrationForm>;
 * // { email: string; password: string; ... }
 * ```
 */
export type FormData<F extends Form> =
  F extends Form<infer T> ? z.infer<T> : never;

/**
 * Form state for tracking field values and AI interactions.
 */
export type FormFieldState = {
  /** Current field value */
  value: FieldValue;
  /** Whether the field is currently highlighted by AI */
  isHighlighted: boolean;
  /** Current AI suggestion for this field */
  suggestion?: {
    value: FieldValue;
    reason: string;
  };
  /** Validation error message (already translated) */
  error?: string;
};

/**
 * Registry of all field states in a form.
 */
export type FormFieldStates = Record<string, FormFieldState>;
