"use client";

import type { ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * How long an announcement stays in the DOM before it is removed. Screen
 * readers compute the text and queue it for narration when the element
 * appears, and keep it queued after the element is gone, so removal does not
 * cut an utterance short. Removing it keeps the text from turning up a second
 * time when a user browses the page.
 *
 * BotFramework-WebChat settled on 1s after experimentation, noting that
 * 0-100ms loses announcements in Chrome and TalkBack. 5s is a margin on top.
 */
const CLEAR_AFTER_MS = 5000;

export interface PoliteAnnouncerOptions {
  /**
   * Write to the queue even while a hold is in place. For the holder itself:
   * the whole point of holding is to get this text out ahead of the notices
   * waiting behind it.
   */
  bypassHold?: boolean;
}

export interface PoliteAnnouncer {
  /** Appends text to the announcement queue. */
  announce: (text: string, options?: PoliteAnnouncerOptions) => void;
  /**
   * Holds back announcements from other sources until the returned function is
   * called. Use it around something that is being narrated as a unit — an
   * assistant reply — so a notice caused by that same reply is heard after it
   * rather than ahead of it. Calling the returned function twice is a no-op,
   * and the queue resumes once every hold has been released.
   */
  hold: () => () => void;
}

const PoliteAnnouncerContext = createContext<PoliteAnnouncer | null>(null);

type QueuedAnnouncement = { id: number; text: string };

/**
 * A single polite live region shared by everything that announces unprompted
 * updates: the assistant's replies and the notice that field suggestions are
 * ready. Those land milliseconds apart, and two live regions updating at once
 * interrupt each other — Web Chat's accessibility notes call for consolidating
 * them into one region, which is what this provider is:
 * https://github.com/microsoft/BotFramework-WebChat/blob/main/docs/ACCESSIBILITY.md
 *
 * Announcements the user asked for by pressing a key belong in their own
 * assertive region instead; queueing those behind a long reply would make the
 * keyboard feel unresponsive.
 *
 * Each announcement is appended as its own element rather than replacing the
 * region's text, so a burst is narrated in order instead of the last write
 * overwriting one the screen reader had not reached yet. The container is not
 * atomic — each child is — so an addition is read on its own and does not drag
 * the rest of the queue with it.
 */
export function PoliteAnnouncerProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<QueuedAnnouncement[]>([]);
  const nextId = useRef(0);
  const timeouts = useRef(new Set<ReturnType<typeof setTimeout>>());
  const holds = useRef(0);
  const deferred = useRef<string[]>([]);

  const enqueue = useCallback((text: string) => {
    const id = nextId.current++;
    setQueue((prev) => [...prev, { id, text }]);

    const timeout = setTimeout(() => {
      timeouts.current.delete(timeout);
      setQueue((prev) => prev.filter((item) => item.id !== id));
    }, CLEAR_AFTER_MS);

    timeouts.current.add(timeout);
  }, []);

  const announce = useCallback(
    (text: string, options?: PoliteAnnouncerOptions) => {
      if (!text) {
        return;
      }

      if (holds.current > 0 && !options?.bypassHold) {
        deferred.current.push(text);
        return;
      }

      enqueue(text);
    },
    [enqueue],
  );

  const hold = useCallback(() => {
    holds.current++;
    let released = false;

    return () => {
      if (released) {
        return;
      }

      released = true;
      holds.current = Math.max(0, holds.current - 1);

      if (holds.current > 0) {
        return;
      }

      const waiting = deferred.current;
      deferred.current = [];

      for (const text of waiting) {
        enqueue(text);
      }
    };
  }, [enqueue]);

  useEffect(() => {
    const pending = timeouts.current;

    return () => {
      for (const timeout of pending) {
        clearTimeout(timeout);
      }
      pending.clear();
    };
  }, []);

  const value = useMemo<PoliteAnnouncer>(
    () => ({ announce, hold }),
    [announce, hold],
  );

  return (
    <PoliteAnnouncerContext.Provider value={value}>
      {children}
      {/* Not <output>: its implicit role="status" is atomic, which would
          re-read the whole queue on every addition. */}
      <div aria-live="polite" className="sr-only">
        {queue.map((item) => (
          <div aria-atomic="true" key={item.id}>
            {item.text}
          </div>
        ))}
      </div>
    </PoliteAnnouncerContext.Provider>
  );
}

/**
 * Access to the shared polite live region. Returns null outside the provider,
 * so components that render in both form and standalone contexts can skip
 * announcing rather than crash.
 */
export function usePoliteAnnouncer(): PoliteAnnouncer | null {
  return useContext(PoliteAnnouncerContext);
}
