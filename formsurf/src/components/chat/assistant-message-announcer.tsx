"use client";

import type { UIMessage } from "ai";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { usePoliteAnnouncer } from "@/components/a11y/polite-announcer";
import { announcementText } from "@/lib/chat/announcement-text";
import type { ChatTurnEnd } from "./chat-provider";

export interface AssistantMessageAnnouncerProps {
  /** The full conversation. Only the last message is ever announced. */
  messages: UIMessage[];
  /** True while the assistant is generating. */
  isStreaming: boolean;
  /**
   * The most recently ended turn, from the chat's `onFinish`. This is what
   * marks a reply as complete — `isStreaming` alone cannot, because it dips
   * between the steps of a reply that calls a tool.
   */
  turnEnd: ChatTurnEnd | null;
}

/**
 * Announces a completed assistant message once, as a single utterance.
 *
 * The visible transcript cannot do this itself: it is mutated token by token,
 * and a live region over it announces each mutation separately, so a screen
 * reader reads the first syllable of each word before the next token
 * interrupts it. The transcript is therefore not a live region at all (see
 * components/ai-elements/conversation.tsx) and the shared polite region
 * carries the announcement — written in one go when the turn ends, so
 * aria-atomic gives one coherent read.
 *
 * This is the "live region twin" split from Microsoft's BotFramework-WebChat,
 * which arrived at the same design:
 * https://github.com/microsoft/BotFramework-WebChat/issues/3236
 *
 * Following that implementation, two more things go through the region: a
 * status when generation starts (their live region gets "$1 is typing." even
 * where the visible indicator is suppressed), and a speaker prefix on the
 * message itself (their "Bot $1 said:" / "You said:").
 */
export function AssistantMessageAnnouncer({
  messages,
  isStreaming,
  turnEnd,
}: AssistantMessageAnnouncerProps) {
  const announcer = usePoliteAnnouncer();
  const turnActive = useRef(false);
  // Held for the length of a turn, so a notice triggered by this reply (field
  // suggestions becoming available) is heard after the reply explains it.
  const releaseHold = useRef<(() => void) | undefined>(undefined);
  const announcedTurn = useRef(0);
  const t = useTranslations("chat.conversation");

  // Turn start. Without this the region is silent from the moment the question
  // is sent until the answer lands, which is several seconds of nothing.
  useEffect(() => {
    if (!(announcer && isStreaming) || turnActive.current) {
      return;
    }

    turnActive.current = true;
    announcer.announce(t("streamingStatus"), { bypassHold: true });
    releaseHold.current ??= announcer.hold();
  }, [announcer, isStreaming, t]);

  // Turn end, as reported by the chat rather than inferred from the stream
  // pausing. Steps of the same reply never reach this effect.
  useEffect(() => {
    if (!(announcer && turnEnd) || turnEnd.sequence === announcedTurn.current) {
      return;
    }

    announcedTurn.current = turnEnd.sequence;
    turnActive.current = false;

    const last = messages.at(-1);
    const text =
      last?.role === "assistant" ? announcementText(last) : undefined;

    // An interrupted turn leaves a partial reply on screen; reading it out as
    // if it were the answer would mislead. Its own status is out of scope
    // here, so stay quiet and let the hold go.
    if (text && !turnEnd.wasInterrupted) {
      announcer.announce(t("assistantSaid", { text }), { bypassHold: true });
    }

    releaseHold.current?.();
    releaseHold.current = undefined;
  }, [announcer, messages, t, turnEnd]);

  useEffect(() => () => releaseHold.current?.(), []);

  return null;
}
