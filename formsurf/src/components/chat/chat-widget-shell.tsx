/**
 * ChatWidgetShell - Server component shell for chat UI.
 *
 * Renders the static container and passes children (the client ChatWidget).
 * This allows the chat container structure to be server-rendered while
 * the interactive chat functionality remains client-side.
 */

import type { ReactNode } from 'react';

type ChatWidgetShellProps = {
  /** Title for the chat widget */
  title?: string;
  /** The client-side ChatWidget component */
  children: ReactNode;
};

export function ChatWidgetShell({
  title = 'AI Assistant',
  children,
}: ChatWidgetShellProps) {
  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
          {title}
        </h2>
      </header>
      <div className="flex-1 overflow-hidden">
        {children}
      </div>
    </div>
  );
}
