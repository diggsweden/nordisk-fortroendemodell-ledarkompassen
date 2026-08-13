/**
 * Pure knowledge-parsing helpers for RAG ingestion.
 *
 * No "server-only" — kept unit-testable with plain vitest.
 */

import matter from "gray-matter";
import type {
  KnowledgeFile,
  KnowledgeFrontmatter,
} from "./FormKnowledgeService";

/**
 * Generate a deterministic hash for a string.
 */
export function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16).padStart(8, "0");
}

/**
 * Parse a markdown file and extract frontmatter, content, and title.
 *
 * Title is required in frontmatter. Returns null if missing (logs warning).
 */
export function parseKnowledgeFile(
  rawContent: string,
  filename: string,
): {
  content: string;
  title: string;
  url: string | null;
  eurLexUri: string | null;
} | null {
  const { data, content } = matter(rawContent);
  const frontmatter = data as KnowledgeFrontmatter;

  if (!frontmatter.title) {
    console.warn(
      `[FormKnowledgeService] Skipping ${filename}: missing required 'title' in frontmatter`,
    );
    return null;
  }

  return {
    content,
    title: frontmatter.title,
    url: frontmatter.url ?? frontmatter.source ?? null,
    eurLexUri: frontmatter.eurLexUri ?? null,
  };
}

/** Hash covers rendered metadata too, so frontmatter fixes self-deploy via incremental ingest. */
export function computeContentHash(
  file: Pick<KnowledgeFile, "content" | "title" | "url" | "eurLexUri">,
): string {
  return hashString(
    [file.content, file.title, file.url ?? "", file.eurLexUri ?? ""].join("\n"),
  );
}

/**
 * Extract markdown heading hierarchy from content.
 * Returns array of { level, text, offset } for building heading paths.
 */
export function extractHeadings(
  content: string,
): Array<{ level: number; text: string; offset: number }> {
  const headings: Array<{ level: number; text: string; offset: number }> = [];
  const lines = content.split("\n");
  let offset = 0;
  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (match) {
      headings.push({
        level: match[1].length,
        text: match[2].trim(),
        offset,
      });
    }
    offset += line.length + 1;
  }
  return headings;
}

/**
 * Build the heading hierarchy path for a given character offset.
 * Returns a string like "[Title > Section > Subsection] ".
 */
export function buildHeadingPath(
  headings: Array<{ level: number; text: string; offset: number }>,
  chunkOffset: number,
): string {
  const activeHeadings: Array<{ level: number; text: string }> = [];
  for (const heading of headings) {
    if (heading.offset > chunkOffset) break;
    while (
      activeHeadings.length > 0 &&
      activeHeadings[activeHeadings.length - 1].level >= heading.level
    ) {
      activeHeadings.pop();
    }
    activeHeadings.push({ level: heading.level, text: heading.text });
  }
  if (activeHeadings.length === 0) return "";
  return `[${activeHeadings.map((h) => h.text).join(" > ")}] `;
}
