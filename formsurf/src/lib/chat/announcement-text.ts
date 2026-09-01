import type { TextUIPart, UIMessage } from "ai";

/**
 * Markdown syntax that carries no meaning when spoken. Screen readers with
 * punctuation verbosity turned up otherwise read "star star" around bold text
 * and "number sign" before every heading.
 */
const MARKDOWN_NOISE: [RegExp, string][] = [
  // Fenced code blocks: keep the code, drop the fence and language tag.
  [/^```[^\n]*\n([\s\S]*?)^```\s*$/gm, "$1"],
  // Images before links, so the alt text survives and the URL does not.
  [/!\[([^\]]*)\]\([^)]*\)/g, "$1"],
  [/\[([^\]]+)\]\([^)]*\)/g, "$1"],
  // ATX headings.
  [/^[ \t]{0,3}#{1,6}[ \t]+/gm, ""],
  // Blockquote and unordered list markers.
  [/^[ \t]{0,3}>[ \t]?/gm, ""],
  [/^([ \t]*)[-*+][ \t]+/gm, "$1"],
  // Horizontal rules.
  [/^[ \t]{0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/gm, ""],
  // Emphasis, strong and strikethrough markers.
  [/(\*\*\*|___)(\S[\s\S]*?\S|\S)\1/g, "$2"],
  [/(\*\*|__)(\S[\s\S]*?\S|\S)\1/g, "$2"],
  [/(\*|_)(\S[\s\S]*?\S|\S)\1/g, "$2"],
  [/~~([\s\S]+?)~~/g, "$1"],
  // Inline code backticks.
  [/`([^`]+)`/g, "$1"],
];

/**
 * Strips markdown syntax so a rendered message can be spoken as prose.
 * Table pipes and list numbering are left alone — they carry structure that a
 * listener still needs.
 */
export function markdownToSpeech(text: string): string {
  return MARKDOWN_NOISE.reduce(
    (acc, [pattern, replacement]) => acc.replace(pattern, replacement),
    text,
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Builds the text announced for a completed assistant message: every text part
 * joined into one utterance, with markdown syntax removed.
 *
 * Returns an empty string for messages with no text (tool calls only), which
 * the caller uses to skip announcing.
 */
export function announcementText(message: UIMessage): string {
  const text = message.parts
    .filter((part): part is TextUIPart => part.type === "text")
    .map((part) => part.text)
    .join("\n\n");

  return markdownToSpeech(text);
}
