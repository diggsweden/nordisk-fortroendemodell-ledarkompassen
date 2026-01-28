/**
 * Remark plugin for citation syntax.
 *
 * Transforms $[n] patterns into citation elements.
 * Example: "See $[1] for more info" -> "See [1] for more info" with citation styling
 */

import { visit } from 'unist-util-visit';
import type { Root, Text, PhrasingContent } from 'mdast';
import type { Plugin } from 'unified';

/**
 * Citation node type for the AST.
 */
type CitationNode = {
  type: 'citation';
  data: {
    hName: 'span';
    hProperties: {
      className: string;
      'data-citation': string;
    };
  };
  children: [Text];
};

/**
 * Pattern to match $[n] citations.
 * Captures the number inside brackets.
 */
const CITATION_PATTERN = /\$\[(\d+)\]/g;

/**
 * Check if a node is a text node.
 */
function isText(node: unknown): node is Text {
  return (
    typeof node === 'object' &&
    node !== null &&
    'type' in node &&
    node.type === 'text'
  );
}

/**
 * Split text node into parts, replacing citations with citation nodes.
 */
function splitTextWithCitations(text: string): PhrasingContent[] {
  const parts: PhrasingContent[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  CITATION_PATTERN.lastIndex = 0;

  while ((match = CITATION_PATTERN.exec(text)) !== null) {
    // Add text before the match
    if (match.index > lastIndex) {
      parts.push({
        type: 'text',
        value: text.slice(lastIndex, match.index),
      });
    }

    // Add citation node
    const citationNumber = match[1];
    const citationNode: CitationNode = {
      type: 'citation',
      data: {
        hName: 'span',
        hProperties: {
          className: 'citation',
          'data-citation': citationNumber,
        },
      },
      children: [{ type: 'text', value: `[${citationNumber}]` }],
    };
    parts.push(citationNode as unknown as PhrasingContent);

    lastIndex = match.index + match[0].length;
  }

  // Add remaining text
  if (lastIndex < text.length) {
    parts.push({
      type: 'text',
      value: text.slice(lastIndex),
    });
  }

  return parts;
}

/**
 * Remark plugin that transforms $[n] syntax into citation elements.
 *
 * @example
 * Input:  "See $[1] and $[2] for details"
 * Output: "See [1] and [2] for details" (with citation spans)
 */
export const remarkCitation: Plugin<[], Root> = () => {
  return (tree: Root) => {
    visit(tree, 'text', (node, index, parent) => {
      if (!isText(node) || index === undefined || !parent) return;

      // Skip if no citations in text
      if (!CITATION_PATTERN.test(node.value)) return;

      // Split text into parts with citations
      const parts = splitTextWithCitations(node.value);

      // Replace single text node with multiple nodes
      if (parts.length > 1) {
        parent.children.splice(index, 1, ...parts);
        // Return the number of new nodes minus 1 to continue visiting correctly
        return index + parts.length;
      }
    });
  };
};
