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
 * Generate a LiveKit access token for a participant to join a room.
 * 
 * @param roomName - The name of the room to join
 * @param participantName - The identity/name of the participant
 * @returns Token and server URL for connecting to LiveKit
 */
export async function generateLiveKitToken(
  roomName: string,
  participantName: string
): Promise<TokenResult> {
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
