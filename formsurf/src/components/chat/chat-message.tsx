'use client';

/**
 * ChatMessage - Renders a single chat message with markdown support.
 *
 * Uses react-markdown with remark-gfm for GitHub Flavored Markdown
 * and a custom citation plugin for $[n] syntax.
 */

import type { UIMessage } from '@ai-sdk/react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { remarkCitation } from './citation-plugin';

type ChatMessageProps = {
  message: UIMessage;
};

/**
 * Extract text content from a UIMessage.
 */
function getMessageText(message: UIMessage): string {
  return message.parts
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

/**
 * Renders a chat message bubble with markdown content.
 *
 * User messages appear on the right, assistant messages on the left.
 */
export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === 'user';
  const content = getMessageText(message);

  return (
    <div
      className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
      role="article"
      aria-label={`${isUser ? 'You' : 'Assistant'}: ${content.slice(0, 50)}${content.length > 50 ? '...' : ''}`}
    >
      <div
        className={`max-w-[85%] rounded-lg px-4 py-2.5 ${
          isUser
            ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
            : 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
        }`}
      >
        {isUser ? (
          // User messages rendered as plain text
          <p className="text-sm whitespace-pre-wrap">{content}</p>
        ) : (
          // Assistant messages rendered as markdown
          <div className="prose prose-sm prose-zinc dark:prose-invert max-w-none">
            <Markdown
              remarkPlugins={[remarkGfm, remarkCitation]}
              components={{
                // Custom styling for citations
                span: ({ node, className, children, ...props }) => {
                  if (className === 'citation') {
                    return (
                      <span
                        className="inline-flex items-center justify-center rounded bg-blue-100 px-1.5 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-900/30 dark:text-blue-400"
                        {...props}
                      >
                        {children}
                      </span>
                    );
                  }
                  return (
                    <span className={className} {...props}>
                      {children}
                    </span>
                  );
                },
                // Ensure links open in new tab
                a: ({ node, children, ...props }) => (
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:underline dark:text-blue-400"
                    {...props}
                  >
                    {children}
                  </a>
                ),
                // Compact paragraph styling
                p: ({ node, children, ...props }) => (
                  <p className="mb-2 last:mb-0" {...props}>
                    {children}
                  </p>
                ),
                // Code block styling
                code: ({ node, className, children, ...props }) => {
                  const isInline = !className?.includes('language-');
                  if (isInline) {
                    return (
                      <code
                        className="rounded bg-zinc-200 px-1 py-0.5 text-xs dark:bg-zinc-700"
                        {...props}
                      >
                        {children}
                      </code>
                    );
                  }
                  return (
                    <code className={className} {...props}>
                      {children}
                    </code>
                  );
                },
                // List styling
                ul: ({ node, children, ...props }) => (
                  <ul className="mb-2 list-disc pl-4 last:mb-0" {...props}>
                    {children}
                  </ul>
                ),
                ol: ({ node, children, ...props }) => (
                  <ol className="mb-2 list-decimal pl-4 last:mb-0" {...props}>
                    {children}
                  </ol>
                ),
              }}
            >
              {content}
            </Markdown>
          </div>
        )}
      </div>
    </div>
  );
}
