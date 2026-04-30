// =============================================================================
// Participant Metadata
// =============================================================================

const LOG_PREFIX = "[VoiceProxy]";

/**
 * Metadata passed from the frontend via participant token.
 * Contains form context and configuration for the agent.
 */
export type ParticipantMetadata = {
  formId: string;
  locale: string;
  availableFields: string[];
  systemPromptExtension?: string;
};

/**
 * Parse participant metadata from JSON string.
 */
export function parseParticipantMetadata(
  metadataJson: string | undefined,
): ParticipantMetadata | null {
  if (!metadataJson) {
    return null;
  }
  try {
    const parsed = JSON.parse(metadataJson) as unknown;
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("formId" in parsed) ||
      !("locale" in parsed) ||
      !("availableFields" in parsed) ||
      typeof (parsed as Record<string, unknown>).formId !== "string" ||
      typeof (parsed as Record<string, unknown>).locale !== "string" ||
      !Array.isArray((parsed as Record<string, unknown>).availableFields)
    ) {
      return null;
    }
    return parsed as ParticipantMetadata;
  } catch (error) {
    console.error(`${LOG_PREFIX} Failed to parse participant metadata:`, error);
    return null;
  }
}
