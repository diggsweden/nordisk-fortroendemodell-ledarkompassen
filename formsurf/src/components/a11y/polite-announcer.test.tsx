import { act, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PoliteAnnouncerProvider,
  usePoliteAnnouncer,
} from "./polite-announcer";

function region(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[aria-live="polite"]');
  if (!element) {
    throw new Error("live region not rendered");
  }
  return element;
}

/** Announcements in DOM order — the order a screen reader narrates them. */
function queued(): string[] {
  return [...region().children].map((child) => child.textContent ?? "");
}

/** Runs a script against the announcer once, on mount. */
function Harness({
  script,
}: {
  script: (a: NonNullable<ReturnType<typeof usePoliteAnnouncer>>) => void;
}) {
  const announcer = usePoliteAnnouncer();

  useEffect(() => {
    if (announcer) {
      script(announcer);
    }
  }, [announcer, script]);

  return null;
}

function renderWithScript(
  script: (a: NonNullable<ReturnType<typeof usePoliteAnnouncer>>) => void,
) {
  return render(
    <PoliteAnnouncerProvider>
      <Harness script={script} />
    </PoliteAnnouncerProvider>,
  );
}

describe("PoliteAnnouncerProvider", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("mounts the live region before anything is announced", () => {
    render(
      <PoliteAnnouncerProvider>
        <span />
      </PoliteAnnouncerProvider>,
    );

    // Screen readers only watch regions they already know about.
    expect(region()).toHaveAttribute("aria-live", "polite");
    expect(region().children).toHaveLength(0);
  });

  it("appends announcements as separate atomic children, in order", () => {
    renderWithScript((a) => {
      a.announce("first");
      a.announce("second");
    });

    expect(queued()).toEqual(["first", "second"]);
    // Atomic per child, not on the container: an addition is read on its own
    // instead of dragging the rest of the queue with it.
    expect(region()).not.toHaveAttribute("aria-atomic");
    for (const child of region().children) {
      expect(child).toHaveAttribute("aria-atomic", "true");
    }
  });

  it("keeps repeated identical text as two announcements", () => {
    renderWithScript((a) => {
      a.announce("same");
      a.announce("same");
    });

    expect(queued()).toEqual(["same", "same"]);
  });

  it("ignores empty text", () => {
    renderWithScript((a) => {
      a.announce("");
    });

    expect(queued()).toEqual([]);
  });

  it("removes an announcement once the screen reader has had it", () => {
    renderWithScript((a) => {
      a.announce("transient");
    });

    expect(queued()).toEqual(["transient"]);

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(queued()).toEqual([]);
  });

  it("holds announcements from other sources until released", () => {
    let release: (() => void) | undefined;

    renderWithScript((a) => {
      release = a.hold();
      a.announce("deferred");
    });

    expect(queued()).toEqual([]);

    act(() => {
      release?.();
    });

    expect(queued()).toEqual(["deferred"]);
  });

  it("lets the holder write past its own hold, ahead of what waits behind", () => {
    let release: (() => void) | undefined;

    renderWithScript((a) => {
      release = a.hold();
      a.announce("notice from elsewhere");
      a.announce("the reply", { bypassHold: true });
    });

    expect(queued()).toEqual(["the reply"]);

    act(() => {
      release?.();
    });

    expect(queued()).toEqual(["the reply", "notice from elsewhere"]);
  });

  it("resumes only once every hold is released", () => {
    let releaseOuter: (() => void) | undefined;
    let releaseInner: (() => void) | undefined;

    renderWithScript((a) => {
      releaseOuter = a.hold();
      releaseInner = a.hold();
      a.announce("deferred");
    });

    act(() => {
      releaseInner?.();
    });
    expect(queued()).toEqual([]);

    act(() => {
      releaseOuter?.();
    });
    expect(queued()).toEqual(["deferred"]);
  });

  it("treats a repeated release as a no-op", () => {
    let release: (() => void) | undefined;

    renderWithScript((a) => {
      release = a.hold();
      a.announce("deferred");
    });

    act(() => {
      release?.();
      release?.();
    });

    // A double release must not drop the hold count below zero, which would
    // leave the next hold unable to defer anything.
    expect(queued()).toEqual(["deferred"]);
  });
});
