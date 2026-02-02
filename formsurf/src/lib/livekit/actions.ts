"use server";

/**
 * LiveKit Server Actions
 *
 * Server-side actions for LiveKit token generation and room management.
 */

import { AccessToken } from "livekit-server-sdk";

type TokenResult = {
  token: string;
  url: string;
};

/**
 * Metadata passed to the LiveKit agent via participant metadata.
 * The agent reads this on connect to understand the form context.
 */
export type ParticipantMetadata = {
  /** Form ID being filled */
  formId: string;
  /** User's locale (e.g., "en", "sv") */
  locale: string;
  /** Available field names in the form */
  availableFields: string[];
  /** Optional additional system prompt instructions */
  systemPromptExtension?: string;
};

type GenerateTokenOptions = {
  /** The identity of the participant (unique per voice session) */
  participantIdentity: string;
  /** Metadata to pass to the agent (formId is used for room name) */
  metadata: ParticipantMetadata;
};

/**
 * Generate a LiveKit access token for a participant to join a room.
 *
 * Room name is unique per user session to ensure voice conversation isolation.
 * Format: `voice-${formId}-${participantIdentity}`
 *
 * Each user gets their own room with a dedicated agent instance.
 * This prevents cross-talk between users and ensures privacy.
 *
 * @param options - Token generation options
 * @returns Token and server URL for connecting to LiveKit
 */
export async function generateLiveKitToken(
  options: GenerateTokenOptions,
): Promise<TokenResult> {
  const { participantIdentity, metadata } = options;

  // Room name includes both formId and participantIdentity for isolation
  // Each user gets their own room with a dedicated agent instance
  const roomName = `voice-${metadata.formId}-${participantIdentity}`;

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;

  if (!apiKey || !apiSecret || !livekitUrl) {
    throw new Error(
      "Missing LiveKit environment variables. Please set LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and LIVEKIT_URL.",
    );
  }

  const token = new AccessToken(apiKey, apiSecret, {
    identity: participantIdentity,
    name: participantIdentity,
    // Serialize metadata as JSON for the agent to parse
    metadata: JSON.stringify(metadata),
  });

  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return {
    token: await token.toJwt(),
    url: livekitUrl,
  };
}
