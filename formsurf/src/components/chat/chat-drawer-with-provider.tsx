"use client";

/**
 * ChatDrawerWithProvider - client-only composition of ChatProvider + ChatDrawer.
 *
 * Split into its own module so `chat-drawer-mount.tsx` can lazy-load it via
 * `next/dynamic` with `ssr: false`. This keeps the whole chat subtree (Vercel
 * AI SDK `useChat`, tool registry, drawer UI) out of the initial client bundle
 * and off the server render — the latter matters because `ChatProvider`
 * generates a `crypto.randomUUID()` conversation id during render, which would
 * otherwise trip Next's dynamic-API detection on the statically cached page.
 */

import { ChatDrawer } from "./chat-drawer";
import { ChatProvider } from "./chat-provider";

type ChatDrawerWithProviderProps = {
  formId: string;
  locale: string;
  suggestions?: string[];
  title: string;
  closeLabel?: string;
  description?: string;
};

export function ChatDrawerWithProvider({
  formId,
  locale,
  suggestions,
  title,
  closeLabel,
  description,
}: ChatDrawerWithProviderProps) {
  return (
    <ChatProvider formId={formId} locale={locale} suggestions={suggestions}>
      <ChatDrawer
        title={title}
        closeLabel={closeLabel}
        description={description}
      />
    </ChatProvider>
  );
}
