'use server';

/**
 * LiveKit Server Actions
 * 
 * Server-side actions for LiveKit token generation and room management.
 */

import { AccessToken } from 'livekit-server-sdk';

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
  /** The name of the room to join */
  roomName: string;
  /** The identity/name of the participant */
  participantName: string;
  /** Metadata to pass to the agent */
  metadata?: ParticipantMetadata;
};

/**
 * Generate a LiveKit access token for a participant to join a room.
 * 
 * @param options - Token generation options including room, participant, and metadata
 * @returns Token and server URL for connecting to LiveKit
 */
export async function generateLiveKitToken(
  options: GenerateTokenOptions
): Promise<TokenResult>;

/**
 * Generate a LiveKit access token for a participant to join a room.
 * 
 * @deprecated Use the options object form instead
 * @param roomName - The name of the room to join
 * @param participantName - The identity/name of the participant
 * @returns Token and server URL for connecting to LiveKit
 */
export async function generateLiveKitToken(
  roomName: string,
  participantName: string
): Promise<TokenResult>;

export async function generateLiveKitToken(
  roomNameOrOptions: string | GenerateTokenOptions,
  participantNameArg?: string
): Promise<TokenResult> {
  // Handle both old and new API signatures
  const options: GenerateTokenOptions =
    typeof roomNameOrOptions === 'string'
      ? { roomName: roomNameOrOptions, participantName: participantNameArg! }
      : roomNameOrOptions;

  const { roomName, participantName, metadata } = options;

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const livekitUrl = process.env.LIVEKIT_URL;

  if (!apiKey || !apiSecret || !livekitUrl) {
    throw new Error(
      'Missing LiveKit environment variables. Please set LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and LIVEKIT_URL.'
    );
  }

  const token = new AccessToken(apiKey, apiSecret, {
    identity: participantName,
    name: participantName,
    // Serialize metadata as JSON for the agent to parse
    metadata: metadata ? JSON.stringify(metadata) : undefined,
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
