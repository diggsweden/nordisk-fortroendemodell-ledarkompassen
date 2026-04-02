"use client";

/**
 * ChatShell — Layout-level wrapper for the chat system.
 *
 * Renders ChatModeProvider + ChatProvider + ChatDrawer in the layout.
 * Reactively switches drawer title/description based on the current mode.
 */

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChatDrawer } from "./chat-drawer";
import { useChatMode } from "./chat-mode";
import { ChatProvider } from "./chat-provider";

/** Routes where the chat drawer should be hidden */
const HIDDEN_ROUTES = ["/results/"];

type ChatShellProps = {
  formId: string;
  locale: string;
  formSuggestions?: string[];
  standaloneSuggestions?: string[];
};

function ChatDrawerWithMode() {
  const mode = useChatMode();
  const t = useTranslations("chat");

  const title = mode === "form" ? t("title") : t("standaloneTitle");
  const closeLabel =
    mode === "form" ? t("closeLabel") : t("standaloneCloseLabel");
  const description =
    mode === "form" ? t("description") : t("standaloneDescription");

  return (
    <ChatDrawer
      title={title}
      closeLabel={closeLabel}
      description={description}
      emptyStateDescription={
        mode === "standalone" ? t("standaloneDescription") : undefined
      }
    />
  );
}

export function ChatShell({
  formId,
  locale,
  formSuggestions,
  standaloneSuggestions,
}: ChatShellProps) {
  const pathname = usePathname();
  const hidden = HIDDEN_ROUTES.some((route) => pathname.includes(route));

  if (hidden) return null;

  return (
    <ChatProvider
      formId={formId}
      locale={locale}
      formSuggestions={formSuggestions}
      standaloneSuggestions={standaloneSuggestions}
    >
      <ChatDrawerWithMode />
    </ChatProvider>
  );
}
