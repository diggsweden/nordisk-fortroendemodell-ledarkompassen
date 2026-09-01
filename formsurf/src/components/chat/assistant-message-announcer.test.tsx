import { act, render } from "@testing-library/react";
import type { UIMessage } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PoliteAnnouncerProvider,
  usePoliteAnnouncer,
} from "@/components/a11y/polite-announcer";
import { AssistantMessageAnnouncer } from "./assistant-message-announcer";
import type { ChatTurnEnd } from "./chat-provider";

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

/** A turn that ended normally. */
const ended = (sequence: number): ChatTurnEnd => ({
  sequence,
  finishReason: "stop",
  wasInterrupted: false,
});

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

type State = {
  messages: UIMessage[];
  isStreaming: boolean;
  turnEnd: ChatTurnEnd | null;
};

function setup(initial: State) {
  const tree = ({ messages, isStreaming, turnEnd }: State) => (
    <PoliteAnnouncerProvider>
      <Bystander />
      <AssistantMessageAnnouncer
        isStreaming={isStreaming}
        messages={messages}
        turnEnd={turnEnd}
      />
    </PoliteAnnouncerProvider>
  );

  const view = render(tree(initial));

  return {
    update: (next: State) => act(() => view.rerender(tree(next))),
  };
}

describe("AssistantMessageAnnouncer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces a status when generation starts", () => {
    const { update } = setup({
      messages: [user("q")],
      isStreaming: false,
      turnEnd: null,
    });

    update({ messages: [user("q")], isStreaming: true, turnEnd: null });

    expect(queued()).toEqual(["streamingStatus"]);
  });

  it("announces the reply when the turn ends", () => {
    const { update } = setup({
      messages: [user("q")],
      isStreaming: false,
      turnEnd: null,
    });
    update({ messages: [user("q")], isStreaming: true, turnEnd: null });

    const messages = [user("q"), assistant([{ type: "text", text: "svaret" }])];
    update({ messages, isStreaming: false, turnEnd: ended(1) });

    expect(queued()).toEqual(["streamingStatus", "said: svaret"]);
  });

  it("says nothing while a reply pauses between tool steps", () => {
    const { update } = setup({
      messages: [user("q")],
      isStreaming: false,
      turnEnd: null,
    });
    update({ messages: [user("q")], isStreaming: true, turnEnd: null });

    // Step one ends with a tool call: no turnEnd, because the chat knows it is
    // about to resubmit. The stream pausing must not announce anything.
    update({
      messages: [user("q"), toolCall],
      isStreaming: false,
      turnEnd: null,
    });
    expect(queued()).toEqual(["streamingStatus"]);

    // Same turn resumes — no second status.
    update({
      messages: [user("q"), toolCall],
      isStreaming: true,
      turnEnd: null,
    });
    expect(queued()).toEqual(["streamingStatus"]);

    const messages = [user("q"), assistant([{ type: "text", text: "klart" }])];
    update({ messages, isStreaming: false, turnEnd: ended(1) });

    expect(queued()).toEqual(["streamingStatus", "said: klart"]);
  });

  it("does not announce prose written before a tool call twice", () => {
    const partial = [
      user("q"),
      assistant([{ type: "text", text: "första delen" }]),
    ];
    const { update } = setup({
      messages: [user("q")],
      isStreaming: false,
      turnEnd: null,
    });
    update({ messages: [user("q")], isStreaming: true, turnEnd: null });

    // Prose, then a tool call: the stream pauses with text already present,
    // for however long the next request takes to start.
    update({ messages: partial, isStreaming: false, turnEnd: null });
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    // The status has aged out of the region by now, and no reply was ever
    // announced — the pause alone never announces anything.
    expect(queued()).toEqual([]);

    update({ messages: partial, isStreaming: true, turnEnd: null });
    const full = [
      user("q"),
      assistant([{ type: "text", text: "första delen och resten" }]),
    ];
    update({ messages: full, isStreaming: false, turnEnd: ended(1) });

    expect(queued()).toEqual(["said: första delen och resten"]);
  });

  it("announces each turn of a conversation", () => {
    const first = [user("q1"), assistant([{ type: "text", text: "svar ett" }])];
    const { update } = setup({
      messages: [user("q1")],
      isStreaming: false,
      turnEnd: null,
    });
    update({ messages: [user("q1")], isStreaming: true, turnEnd: null });
    update({ messages: first, isStreaming: false, turnEnd: ended(1) });

    const asked = [...first, user("q2")];
    update({ messages: asked, isStreaming: true, turnEnd: ended(1) });
    const second = [
      ...asked,
      {
        id: "a2",
        role: "assistant",
        parts: [{ type: "text", text: "svar två" }],
      } as UIMessage,
    ];
    update({ messages: second, isStreaming: false, turnEnd: ended(2) });

    expect(queued()).toEqual([
      "streamingStatus",
      "said: svar ett",
      "streamingStatus",
      "said: svar två",
    ]);
  });

  it("keeps a notice caused by the reply behind the reply", () => {
    const { update } = setup({
      messages: [user("q")],
      isStreaming: false,
      turnEnd: null,
    });
    update({ messages: [user("q")], isStreaming: true, turnEnd: null });

    // A tool call during the turn makes suggestions available.
    announceFromElsewhere("1 förslag redo att granska.");
    expect(queued()).toEqual(["streamingStatus"]);

    const messages = [user("q"), assistant([{ type: "text", text: "ifyllt" }])];
    update({ messages, isStreaming: false, turnEnd: ended(1) });

    expect(queued()).toEqual([
      "streamingStatus",
      "said: ifyllt",
      "1 förslag redo att granska.",
    ]);
  });

  it("stays quiet about an interrupted reply but releases the queue", () => {
    const { update } = setup({
      messages: [user("q")],
      isStreaming: false,
      turnEnd: null,
    });
    update({ messages: [user("q")], isStreaming: true, turnEnd: null });
    announceFromElsewhere("notis");

    const messages = [user("q"), assistant([{ type: "text", text: "halva" }])];
    update({
      messages,
      isStreaming: false,
      turnEnd: { sequence: 1, wasInterrupted: true },
    });

    expect(queued()).toEqual(["streamingStatus", "notis"]);
  });

  it("releases the queue when a turn ends with nothing to say", () => {
    const { update } = setup({
      messages: [user("q")],
      isStreaming: false,
      turnEnd: null,
    });
    update({ messages: [user("q")], isStreaming: true, turnEnd: null });
    announceFromElsewhere("notis");

    update({ messages: [user("q")], isStreaming: false, turnEnd: ended(1) });

    expect(queued()).toEqual(["streamingStatus", "notis"]);
  });
});
