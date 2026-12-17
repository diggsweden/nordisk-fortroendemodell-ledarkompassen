import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The analysis behind this modal runs for over a minute. What has to hold is
 * that the live region announcing progress is registered with assistive tech
 * BEFORE any status text is written into it: a region inserted into the DOM
 * together with its content is never announced, which is how the whole wait
 * passed in silence.
 *
 * So the assertion is about the identity of the <output> node, not its text —
 * the same element has to survive every status change.
 */

const STATUS_LINES = ["one", "two", "three", "four", "five"];

// The shared setup stubs useTranslations as a bare key-returning function,
// but this component reads its status lines through `t.raw`.
vi.mock("next-intl", () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.raw = () => STATUS_LINES;
    return t;
  },
}));

import { SubmissionProgressModal } from "./submission-progress-modal";

/** The component's own upper bound between status changes. */
const STATUS_INTERVAL_MS = 15_000;

const liveRegions = () => document.querySelectorAll("output[aria-live]");

const liveRegion = () => {
  const region = liveRegions()[0];
  if (!region) throw new Error("No live region rendered");
  return region;
};

describe("SubmissionProgressModal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps one live region mounted across status changes", () => {
    render(<SubmissionProgressModal pendingOpen={true} />);

    const initial = liveRegion();
    const seen = new Set([initial.textContent]);

    for (let tick = 0; tick < 8; tick++) {
      act(() => {
        vi.advanceTimersByTime(STATUS_INTERVAL_MS);
      });
      expect(liveRegions()).toHaveLength(1);
      // Same node, not a replacement: a remounted region announces nothing.
      expect(liveRegion()).toBe(initial);
      seen.add(liveRegion().textContent);
    }

    // Guards the guard: if the status text never changed, node identity would
    // hold trivially and this test would prove nothing.
    expect(seen.size).toBeGreaterThan(1);
  });

  it("announces politely and as a whole", () => {
    render(<SubmissionProgressModal pendingOpen={true} />);

    expect(liveRegion()).toHaveAttribute("aria-live", "polite");
    // The line is replaced wholesale rather than appended to, so a partial
    // read would be a fragment of the previous message.
    expect(liveRegion()).toHaveAttribute("aria-atomic", "true");
  });

  it("renders nothing while the submission is not pending", () => {
    render(<SubmissionProgressModal pendingOpen={false} />);

    expect(liveRegions()).toHaveLength(0);
  });
});
