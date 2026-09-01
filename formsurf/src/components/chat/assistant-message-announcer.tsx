"use client";

import type { UIMessage } from "ai";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef } from "react";
import { usePoliteAnnouncer } from "@/components/a11y/polite-announcer";
import { announcementText } from "@/lib/chat/announcement-text";

/**
 * How long to wait after the stream stops before announcing the reply. A reply
 * that calls a tool streams in several steps and `isStreaming` dips between
 * them, so announcing immediately would read out a half-finished reply and then
 * read the rest again. Anything under a second is imperceptible next to the
 * seconds the reply itself took.
 */
const TURN_SETTLE_MS = 600;

export interface AssistantMessageAnnouncerProps {
  /** The full conversation. Only the last message is ever announced. */
  messages: UIMessage[];
  /** True while the assistant is generating. */
  isStreaming: boolean;
}

/**
 * Announces a completed assistant message once, as a single utterance.
 *
 * The visible transcript cannot do this itself: it is mutated token by token,
 * and a live region over it announces each mutation separately, so a screen
 * reader reads the first syllable of each word before the next token
 * interrupts it. The transcript is therefore not a live region at all (see
 * components/ai-elements/conversation.tsx) and the shared polite region
 * carries the announcement — written in one go when the stream ends, so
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
}: AssistantMessageAnnouncerProps) {
  const announcer = usePoliteAnnouncer();
  const wasStreaming = useRef(isStreaming);
  // Set once per turn, so the status is not repeated for every tool step.
  const statusAnnounced = useRef(false);
  const pendingAnnouncement = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pendingText = useRef<string | undefined>(undefined);
  // Held for the length of a turn, so a notice triggered by this reply (field
  // suggestions becoming available) is heard after the reply explains it.
  const releaseHold = useRef<(() => void) | undefined>(undefined);
  const t = useTranslations("chat.conversation");

  // Ends the turn: the reply goes out ahead of the notices held behind it, and
  // the hold is dropped so they follow. Runs from the settle timer, or early
  // when a new turn begins before the timer fires.
  const settle = useCallback(() => {
    clearTimeout(pendingAnnouncement.current);
    pendingAnnouncement.current = undefined;

    const text = pendingText.current;
    pendingText.current = undefined;
    statusAnnounced.current = false;

    if (text && announcer) {
      announcer.announce(t("assistantSaid", { text }), { bypassHold: true });
    }

    releaseHold.current?.();
    releaseHold.current = undefined;
  }, [announcer, t]);

  useEffect(() => {
    const streamStarted = !wasStreaming.current && isStreaming;
    const streamEnded = wasStreaming.current && !isStreaming;
    wasStreaming.current = isStreaming;

    if (!announcer) {
      return;
    }

    // Without this the region is silent from the moment the question is sent
    // until the answer lands, which is several seconds of nothing.
    if (streamStarted) {
      // A user message at the end means this is a new question, not the same
      // turn resuming after a tool step. The previous reply is still waiting
      // out its settle delay, so get it said before this turn takes over
      // rather than dropping it.
      if (messages.at(-1)?.role === "user") {
        settle();
      } else {
        clearTimeout(pendingAnnouncement.current);
        pendingAnnouncement.current = undefined;
      }

      if (!statusAnnounced.current) {
        statusAnnounced.current = true;
        announcer.announce(t("streamingStatus"), { bypassHold: true });
      }

      releaseHold.current ??= announcer.hold();
      return;
    }

    if (!streamEnded) {
      return;
    }

    const last = messages.at(-1);
    pendingText.current =
      last?.role === "assistant" ? announcementText(last) : undefined;

    // The timer is set even with nothing to say, so the hold is always
    // released and deferred notices are never stranded.
    pendingAnnouncement.current = setTimeout(settle, TURN_SETTLE_MS);
  }, [announcer, isStreaming, messages, settle, t]);

  useEffect(
    () => () => {
      clearTimeout(pendingAnnouncement.current);
      releaseHold.current?.();
    },
    [],
  );

  return null;
}
