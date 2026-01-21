/**
 * Form-level type definitions.
 *
 * These types define the structure for complete form definitions
 * including AI configuration and tool settings.
 */

import type { z } from 'zod';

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
  /** System prompt for the AI assistant */
  systemPrompt: string;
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
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Messages = Record<string, any>;

/**
 * Complete form definition with schema and AI configuration.
 *
 * @template T - The Zod object schema type
 *
 * @example
 * ```typescript
 * const registrationForm: Form<typeof registrationSchema> = {
 *   id: 'user-registration',
 *   nameKey: 'registration.name',
 *   descriptionKey: 'registration.description',
 *   schema: registrationSchema,
 *   aiConfiguration: {
 *     systemPrompt: 'Help users complete the registration form...',
 *     tools: [
 *       { name: 'editField', enabled: true },
 *       { name: 'highlightField', enabled: true },
 *     ],
 *   },
 *   getMessages: async (locale) => {
 *     return (await import(`./messages/${locale}.json`)).default;
 *   },
 * };
 * ```
 */
export type Form<T extends z.ZodObject<z.ZodRawShape> = z.ZodObject<z.ZodRawShape>> = {
  /** Unique form identifier (used in API routes) */
  id: string;
  /** i18n key for the form name */
  nameKey: string;
  /** i18n key for the form description */
  descriptionKey?: string;
  /** Zod schema defining the form fields */
  schema: T;
  /** AI assistant configuration */
  aiConfiguration: AIConfiguration;
  /**
   * Load form-specific translations for a locale.
   * These get merged with base messages at runtime.
   *
   * @param locale - The locale code (e.g., 'en', 'sv')
   * @returns Promise resolving to the form's translation messages
   */
  getMessages: (locale: string) => Promise<Messages>;
};

/**
 * Infer the data type from a Form definition.
 *
 * @example
 * ```typescript
 * type RegistrationData = FormData<typeof registrationForm>;
 * // { email: string; password: string; ... }
 * ```
 */
export type FormData<F extends Form> = F extends Form<infer T>
  ? z.infer<T>
  : never;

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
