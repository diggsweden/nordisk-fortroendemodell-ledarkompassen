/**
 * Authentication utilities for the password gate.
 *
 * Uses Jose for JWT operations (jsonwebtoken is disallowed per CLAUDE.md).
 * Auth is opt-in: only active when AUTH_PASSWORD is set.
 */
import "server-only";

import { timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";

export const AUTH_COOKIE_NAME = "auth-token";

const TOKEN_EXPIRY = "7d";

function getAuthSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(secret);
}

export function verifyPassword(input: string): boolean {
  const expected = process.env.AUTH_PASSWORD;
  if (!expected) throw new Error("AUTH_PASSWORD is not set");

  const inputBuf = Buffer.from(input);
  const expectedBuf = Buffer.from(expected);

  if (inputBuf.length !== expectedBuf.length) {
    timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }

  return timingSafeEqual(inputBuf, expectedBuf);
}

/**
 * A login token. `expiresIn` defaults to the login cookie's lifetime; the
 * PDF printer signs one per print, valid for a minute.
 */
export async function createAuthToken(
  expiresIn: string = TOKEN_EXPIRY,
): Promise<string> {
  return new SignJWT({ purpose: "auth" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getAuthSecret());
}

export async function verifyAuthToken(token: string): Promise<boolean> {
  try {
    await jwtVerify(token, getAuthSecret());
    return true;
  } catch {
    return false;
  }
}

export async function setAuthCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

/**
 * Sanitize a redirect URL to prevent open redirects.
 * Only allows relative paths starting with "/".
 */
export function getSafeRedirectUrl(url?: string | string[]): string {
  if (Array.isArray(url)) {
    return getSafeRedirectUrl(url[0]);
  }
  if (!url?.startsWith("/") || url.startsWith("//")) {
    return "/";
  }
  return url;
}
