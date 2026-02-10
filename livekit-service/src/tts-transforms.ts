// Vendored from livekit/agents-js PR #841 (not yet released in @livekit/agents).
// When the PR merges and a new SDK version ships, delete this file and import
// { filterMarkdown, filterEmoji } from "@livekit/agents" instead.
//
// SPDX-FileCopyrightText: 2025 LiveKit, Inc.
//
// SPDX-License-Identifier: Apache-2.0

type TextTransform = (text: ReadableStream<string>) => ReadableStream<string>;

/**
 * Filter out markdown syntax from text
 *
 * Removes common markdown formatting like:
 * - Headers (# text)
 * - List markers (-, *, +)
 * - Bold (**text**, __text__)
 * - Italic (*text*, _text_)
 * - Links ([text](url))
 * - Images (![alt](url))
 * - Code blocks (```code```)
 * - Inline code (`code`)
 * - Strikethrough (~~text~~)
 * - Block quotes (> text)
 */
export const filterMarkdown: TextTransform = (
  text: ReadableStream<string>,
): ReadableStream<string> => {
  // Line-level patterns (applied at start of lines)
  const linePatterns: Array<[RegExp, string]> = [
    [/^#{1,6}\s+/gm, ""], // headers
    [/^\s*[-+*]\s+/gm, ""], // list markers
    [/^\s*>\s+/gm, ""], // block quotes
  ];

  // Inline patterns (applied anywhere in text)
  const inlinePatterns: Array<[RegExp, string]> = [
    [/!\[([^\]]*)\]\([^)]*\)/g, "$1"], // images: keep alt text
    [/\[([^\]]*)\]\([^)]*\)/g, "$1"], // links: keep text
    [/(?<!\S)\*\*([^*]+?)\*\*(?!\S)/g, "$1"], // bold with asterisks
    [/(?<!\S)\*([^*]+?)\*(?!\S)/g, "$1"], // italic with asterisks
    [/(?<!\w)__([^_]+?)__(?!\w)/g, "$1"], // bold with underscores
    [/(?<!\w)_([^_]+?)_(?!\w)/g, "$1"], // italic with underscores
    [/`{3,4}[\S]*/g, ""], // code blocks
    [/`([^`]+?)`/g, "$1"], // inline code: keep content
    [/~~(?!\s)([^~]*?)(?<!\s)~~/g, ""], // strikethrough
  ];

  const splitTokens = new Set([
    " ",
    ",",
    ".",
    "?",
    "!",
    ";",
    "，",
    "。",
    "？",
    "！",
    "；",
  ]);

  // Patterns to detect incomplete markdown
  const completeLinksPattern = /\[[^\]]*\]\([^)]*\)/g;
  const completeImagesPattern = /!\[[^\]]*\]\([^)]*\)/g;

  function hasIncompletePattern(buffer: string): boolean {
    // Check for incomplete markers at end
    if (/[#\-+*>!`~ ]$/.test(buffer)) {
      return true;
    }

    // Check for unpaired bold/italic asterisks
    const doubleAsterisks = (buffer.match(/\*\*/g) || []).length;
    if (doubleAsterisks % 2 === 1) return true;

    const singleAsterisks =
      (buffer.match(/\*/g) || []).length - doubleAsterisks * 2;
    if (singleAsterisks % 2 === 1) return true;

    // Check for unpaired underscores
    const doubleUnderscores = (buffer.match(/__/g) || []).length;
    if (doubleUnderscores % 2 === 1) return true;

    const singleUnderscores =
      (buffer.match(/_/g) || []).length - doubleUnderscores * 2;
    if (singleUnderscores % 2 === 1) return true;

    // Check for unpaired backticks
    const backticks = (buffer.match(/`/g) || []).length;
    if (backticks % 2 === 1) return true;

    // Check for unpaired tildes
    const doubleTildes = (buffer.match(/~~/g) || []).length;
    if (doubleTildes % 2 === 1) return true;

    // Check for incomplete links/images
    const openBrackets = (buffer.match(/\[/g) || []).length;
    const completeLinks = (buffer.match(completeLinksPattern) || []).length;
    const completeImages = (buffer.match(completeImagesPattern) || []).length;

    if (openBrackets - completeLinks - completeImages > 0) {
      return true;
    }

    return false;
  }

  function processCompleteText(
    textToProcess: string,
    isNewline: boolean,
  ): string {
    let processed = textToProcess;

    if (isNewline) {
      for (const [pattern, replacement] of linePatterns) {
        processed = processed.replace(pattern, replacement);
      }
    }

    for (const [pattern, replacement] of inlinePatterns) {
      processed = processed.replace(pattern, replacement);
    }

    return processed;
  }

  return new ReadableStream({
    async start(controller) {
      let buffer = "";
      let bufferIsNewline = true;

      try {
        const reader = text.getReader();

        while (true) {
          const { done, value } = await reader.read();

          if (done) {
            if (buffer.length > 0) {
              controller.enqueue(processCompleteText(buffer, bufferIsNewline));
            }
            controller.close();
            break;
          }

          buffer += value;

          // Handle newlines
          if (buffer.includes("\n")) {
            const lines = buffer.split("\n");
            buffer = lines[lines.length - 1] || "";

            for (let i = 0; i < lines.length - 1; i++) {
              const isNewline = i === 0 ? bufferIsNewline : true;
              const line = lines[i];
              if (line !== undefined) {
                const processedLine = processCompleteText(line, isNewline);
                controller.enqueue(`${processedLine}\n`);
              }
            }

            bufferIsNewline = true;
            continue;
          }

          // Find last split token
          let lastSplitPos = -1;
          for (let i = buffer.length - 1; i >= 0; i--) {
            const char = buffer[i];
            if (char && splitTokens.has(char)) {
              lastSplitPos = i;
              break;
            }
          }

          if (lastSplitPos >= 0) {
            const processable = buffer.substring(0, lastSplitPos);
            const rest = buffer.substring(lastSplitPos);

            if (!hasIncompletePattern(processable)) {
              controller.enqueue(
                processCompleteText(processable, bufferIsNewline),
              );
              buffer = rest;
              bufferIsNewline = false;
            }
          }
        }
      } catch (error) {
        controller.error(error);
      }
    },
  });
};

/**
 * Filter out emoji characters from text
 *
 * Removes emoji characters from Unicode blocks including:
 * - Emoji symbols and pictographs
 * - Miscellaneous symbols
 * - Dingbats
 * - Variation selectors
 * - Zero-width joiners and keycaps
 */
export const filterEmoji: TextTransform = (
  text: ReadableStream<string>,
): ReadableStream<string> => {
  // Unicode emoji pattern covering major emoji blocks
  const emojiPattern =
    /[\u{1F000}-\u{1FBFF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{2B00}-\u{2BFF}]|[\u{FE00}-\u{FE0F}]|\u{200D}|\u{20E3}/gu;

  return new ReadableStream({
    async start(controller) {
      try {
        const reader = text.getReader();

        while (true) {
          const { done, value } = await reader.read();

          if (done) {
            controller.close();
            break;
          }

          const filtered = value.replace(emojiPattern, "");
          if (filtered.length > 0) {
            controller.enqueue(filtered);
          }
        }
      } catch (error) {
        controller.error(error);
      }
    },
  });
};
