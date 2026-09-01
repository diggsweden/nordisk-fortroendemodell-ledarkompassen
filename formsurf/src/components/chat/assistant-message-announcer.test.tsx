import { act, render } from "@testing-library/react";
import type { UIMessage } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PoliteAnnouncerProvider,
  usePoliteAnnouncer,
} from "@/components/a11y/polite-announcer";
import { AssistantMessageAnnouncer } from "./assistant-message-announcer";

// The global next-intl stub drops interpolation values, and the reply text is
// carried entirely by one, so substitute here.
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    key === "assistantSaid" ? `said: ${String(values?.text)}` : key,
}));

const user = (text: string): UIMessage =>
  ({
    id: `u-${text}`,
    role: "user",
    parts: [{ type: "text", text }],
  }) as UIMessage;

const assistant = (parts: UIMessage["parts"]): UIMessage =>
  ({ id: "a1", role: "assistant", parts }) as UIMessage;

const toolCall = assistant([
  { type: "tool-editFields", state: "output-available" },
] as unknown as UIMessage["parts"]);

function queued(): string[] {
  const region = document.querySelector('[aria-live="polite"]');
  return [...(region?.children ?? [])].map((child) => child.textContent ?? "");
}

/** Lets a test push a notice into the shared region from outside the chat. */
let announceFromElsewhere: (text: string) => void = () => {};

function Bystander() {
  const announcer = usePoliteAnnouncer();
  announceFromElsewhere = (text) => announcer?.announce(text);
  return null;
}

function setup(messages: UIMessage[], isStreaming: boolean) {
  const view = render(
    <PoliteAnnouncerProvider>
      <Bystander />
      <AssistantMessageAnnouncer
        isStreaming={isStreaming}
        messages={messages}
      />
    </PoliteAnnouncerProvider>,
  );

  const update = (next: UIMessage[], streaming: boolean) =>
    act(() => {
      view.rerender(
        <PoliteAnnouncerProvider>
          <Bystander />
          <AssistantMessageAnnouncer isStreaming={streaming} messages={next} />
        </PoliteAnnouncerProvider>,
      );
    });

  return { update };
}

describe("AssistantMessageAnnouncer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces a status when generation starts", () => {
    const { update } = setup([user("q")], false);
    update([user("q")], true);

    expect(queued()).toEqual(["streamingStatus"]);
  });

  it("announces the reply once the turn settles", () => {
    const { update } = setup([user("q")], false);
    update([user("q")], true);
    update([user("q"), assistant([{ type: "text", text: "svaret" }])], false);

    // Nothing yet — the turn may still resume with another step.
    expect(queued()).toEqual(["streamingStatus"]);

    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(queued()).toEqual(["streamingStatus", "said: svaret"]);
  });

  it("announces the status once per turn, not once per tool step", () => {
    const { update } = setup([user("q")], false);
    update([user("q")], true);
    // Tool step ends, then the same turn resumes.
    update([user("q"), toolCall], false);
    update([user("q"), toolCall], true);
    update([user("q"), assistant([{ type: "text", text: "klart" }])], false);

    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(queued()).toEqual(["streamingStatus", "said: klart"]);
  });

  it("does not announce a half-finished reply when the turn resumes", () => {
    const { update } = setup([user("q")], false);
    update([user("q")], true);
    // Prose, then a tool call: the turn is not over.
    update(
      [user("q"), assistant([{ type: "text", text: "första delen" }])],
      false,
    );
    update(
      [user("q"), assistant([{ type: "text", text: "första delen" }])],
      true,
    );
    update(
      [
        user("q"),
        assistant([{ type: "text", text: "första delen och resten" }]),
      ],
      false,
    );

    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(queued()).toEqual([
      "streamingStatus",
      "said: första delen och resten",
    ]);
  });

  it("still announces a reply when the next question arrives before it settles", () => {
    const { update } = setup([user("q1")], false);
    update([user("q1")], true);
    update(
      [user("q1"), assistant([{ type: "text", text: "svar ett" }])],
      false,
    );

    // A new question inside the settle window must not silence the reply.
    act(() => {
      vi.advanceTimersByTime(100);
    });
    update(
      [user("q1"), assistant([{ type: "text", text: "svar ett" }]), user("q2")],
      true,
    );

    expect(queued()).toEqual([
      "streamingStatus",
      "said: svar ett",
      "streamingStatus",
    ]);
  });

  it("keeps a notice caused by the reply behind the reply", () => {
    const { update } = setup([user("q")], false);
    update([user("q")], true);

    // A tool call during the turn makes suggestions available.
    announceFromElsewhere("1 förslag redo att granska.");
    expect(queued()).toEqual(["streamingStatus"]);

    update([user("q"), assistant([{ type: "text", text: "ifyllt" }])], false);
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(queued()).toEqual([
      "streamingStatus",
      "said: ifyllt",
      "1 förslag redo att granska.",
    ]);
  });

  it("releases the hold when a turn ends with nothing to say", () => {
    const { update } = setup([user("q")], false);
    update([user("q")], true);
    announceFromElsewhere("notis");

    // Aborted or tool-only: no assistant text ever arrives.
    update([user("q")], false);
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(queued()).toEqual(["streamingStatus", "notis"]);
  });
});
