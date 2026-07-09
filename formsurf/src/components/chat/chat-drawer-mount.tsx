"use client";

/**
 * ChatDrawerMount - client boundary that lazy-loads the chat subtree.
 *
 * Uses `next/dynamic` with `ssr: false` (only valid inside a Client Component)
 * to defer the chat drawer + provider to the client. While the chunk loads it
 * renders the skeleton, which self-translates its title. The server-rendered
 * page stays fully static ("use cache") because none of the chat code — nor the
 * `crypto.randomUUID()` conversation id inside ChatProvider — runs during SSR.
 */

import dynamic from "next/dynamic";
import { ChatDrawerSkeleton } from "./chat-drawer-skeleton";

const ChatDrawerWithProvider = dynamic(
  () =>
    import("./chat-drawer-with-provider").then(
      (mod) => mod.ChatDrawerWithProvider,
    ),
  {
    ssr: false,
    loading: () => <ChatDrawerSkeleton />,
  },
);

type ChatDrawerMountProps = {
  formId: string;
  locale: string;
  suggestions?: string[];
  title: string;
  closeLabel?: string;
  description?: string;
};

export function ChatDrawerMount(props: ChatDrawerMountProps) {
  return <ChatDrawerWithProvider {...props} />;
}
