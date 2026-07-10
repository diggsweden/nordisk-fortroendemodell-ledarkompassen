/**
 * Shared upload path parsing and containment.
 *
 * Single source of truth for converting upload URLs to safe filesystem paths.
 * Used by FileStorageService and AIService to prevent path traversal.
 */
import "server-only";

import * as path from "node:path";

/** URL pathname prefix for uploads (always /uploads, regardless of full URL prefix). */
const UPLOADS_PATHNAME_PREFIX = "/uploads";

/**
 * Join trailing segments onto an uploads-root path.
 *
 * ALL construction of upload disk paths must go through this helper (or
 * {@link resolveUploadRoot}) so the `turbopackIgnore` lives in exactly one
 * place. The uploads root is env-derived (`UPLOADS_DISK_PATH`) and relative by
 * default. Without the ignore comment, Turbopack's NFT tracer sees an
 * unresolved base in `path.join`/`path.resolve`, anchors it to the project
 * root, and traces the entire project into every route bundle that
 * transitively imports upload code.
 */
export function joinUploadPath(root: string, ...segments: string[]): string {
  return path.join(/* turbopackIgnore: true */ root, ...segments);
}

/** Absolute-resolve variant of {@link joinUploadPath}; same tracer rationale. */
export function resolveUploadRoot(root: string, ...segments: string[]): string {
  return path.resolve(/* turbopackIgnore: true */ root, ...segments);
}

export type ParsedUploadPath = {
  /** Safe relative path within uploads root (e.g., "conv-id/file-id.png") */
  relativePath: string;
  /** Resolved absolute filesystem path */
  absolutePath: string;
  /** Conversation ID extracted from first path segment */
  conversationId: string;
};

/**
 * Parse an upload URL into a safe, contained filesystem path.
 *
 * Validates:
 * - URL pathname starts with /uploads/
 * - No path traversal (.., encoded variants)
 * - Resolved path stays within uploads root
 * - Extracts conversation ID for binding checks
 *
 * @param url - The URL to parse
 * @param uploadsRoot - Filesystem root for uploads (e.g., "uploads" or "/app/uploads")
 * @returns Parsed path info, or null if the URL is invalid or escapes containment
 */
export function parseUploadUrl(
  url: URL,
  uploadsRoot: string,
): ParsedUploadPath | null {
  const pathname = url.pathname;

  if (!pathname.startsWith(`${UPLOADS_PATHNAME_PREFIX}/`)) {
    return null;
  }

  const relativePath = pathname.slice(UPLOADS_PATHNAME_PREFIX.length + 1);
  return resolveUploadPath(relativePath, uploadsRoot);
}

/**
 * Check whether a URL points to our internal uploads.
 */
export function isInternalUploadUrl(url: URL): boolean {
  return url.pathname.startsWith(`${UPLOADS_PATHNAME_PREFIX}/`);
}

/**
 * Resolve a relative path within the uploads root with full containment checks.
 *
 * Uses path.relative() to verify the resolved path doesn't escape the root.
 * This is safer than startsWith because it handles symlinks and normalization.
 *
 * @param relativePath - Path relative to uploads root
 * @param uploadsRoot - Filesystem root for uploads
 * @returns Parsed path info, or null if the path escapes containment
 */
export function resolveUploadPath(
  relativePath: string,
  uploadsRoot: string,
): ParsedUploadPath | null {
  if (!relativePath) return null;

  // Decode percent-encoded characters before validation
  let decoded: string;
  try {
    decoded = decodeURIComponent(relativePath);
  } catch {
    return null;
  }

  // Reject absolute paths
  if (path.isAbsolute(decoded)) return null;

  // Reject any segment equal to ".." or "."
  const segments = decoded.split("/").filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.some((s) => s === ".." || s === ".")) return null;

  // Resolve and check containment using path.relative().
  // Construction goes through resolveUploadRoot so the turbopackIgnore that
  // keeps the NFT tracer from anchoring the env-derived root to the project
  // root lives in one place.
  const root = resolveUploadRoot(uploadsRoot);
  const resolved = resolveUploadRoot(root, decoded);
  const rel = path.relative(root, resolved);

  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return null;

  // Extract conversation ID (first path segment)
  const conversationId = segments[0];
  if (!conversationId) return null;

  return {
    relativePath: rel,
    absolutePath: resolved,
    conversationId,
  };
}
