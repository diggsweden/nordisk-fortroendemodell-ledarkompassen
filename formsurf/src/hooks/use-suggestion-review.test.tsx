import { act, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FieldHandlersProvider } from "./use-field-handlers";
import {
  SuggestionReviewProvider,
  useSuggestionReview,
} from "./use-suggestion-review";

// Stub next-intl with a stable translator (referential stability matters for
// the provider's memoized callbacks).
const t = (key: string) => key;
vi.mock("next-intl", () => ({ useTranslations: () => t }));

// Run rAF synchronously so focus side effects land immediately (deterministic,
// no frame-timing flake).
beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  // happy-dom/jsdom don't lay out; scrollIntoView is a no-op we don't assert.
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

let ctx: ReturnType<typeof useSuggestionReview> | null = null;
function Probe() {
  ctx = useSuggestionReview();
  return null;
}

/**
 * Tree with two suggestions on the visible page (visA, visB) and one on a
 * hidden wizard page (hiddenC) — mirrors inactive pages carrying `hidden`.
 */
function renderTree() {
  function Tree({ children }: { children: ReactNode }) {
    return (
      <FieldHandlersProvider>
        <SuggestionReviewProvider>
          {children}
          <textarea data-slot="input-group-control" defaultValue="" />
          <div data-field-name="visA">
            <section data-suggestion tabIndex={-1}>
              A
            </section>
          </div>
          <div data-field-name="visB">
            <section data-suggestion tabIndex={-1}>
              B
            </section>
          </div>
          <section hidden>
            <div data-field-name="hiddenC">
              <section data-suggestion tabIndex={-1}>
                C
              </section>
            </div>
          </section>
        </SuggestionReviewProvider>
      </FieldHandlersProvider>
    );
  }
  return render(<Tree>{<Probe />}</Tree>);
}

function suggestionEl(fieldId: string) {
  return document.querySelector(
    `[data-field-name="${fieldId}"] [data-suggestion]`,
  );
}

function chatTextarea() {
  return document.querySelector<HTMLTextAreaElement>(
    '[data-slot="input-group-control"]',
  );
}

function pressTab(shiftKey = false) {
  act(() => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true }),
    );
  });
}

afterEach(() => {
  ctx = null;
});

describe("SuggestionReviewProvider — current-page scoping", () => {
  it("cycles only the current page's suggestions and skips hidden ones", () => {
    renderTree();
    act(() => {
      ctx?.addPending("visA");
      ctx?.addPending("hiddenC");
      ctx?.addPending("visB");
    });

    // Enter review from the chat textarea.
    act(() => chatTextarea()?.focus());
    pressTab();
    expect(ctx?.isReviewActive).toBe(true);
    expect(document.activeElement).toBe(suggestionEl("visA"));

    // Tab advances to the next VISIBLE suggestion (hiddenC is skipped).
    pressTab();
    expect(document.activeElement).toBe(suggestionEl("visB"));

    // Tab past the last visible suggestion exits review, back to chat.
    pressTab();
    expect(ctx?.isReviewActive).toBe(false);
    expect(document.activeElement).toBe(chatTextarea());

    // The hidden-page suggestion was never focused.
    expect(document.activeElement).not.toBe(suggestionEl("hiddenC"));
  });

  it("does not enter review when the current page has no suggestions", () => {
    renderTree();
    act(() => {
      ctx?.addPending("hiddenC"); // only an off-page suggestion is pending
    });

    act(() => chatTextarea()?.focus());
    pressTab();

    expect(ctx?.isReviewActive).toBe(false);
    expect(document.activeElement).toBe(chatTextarea());
  });

  it("auto-advances within the page on resolve and exits when the page is done, even if other pages still have suggestions", () => {
    renderTree();
    act(() => {
      ctx?.addPending("visA");
      ctx?.addPending("visB");
      ctx?.addPending("hiddenC");
    });

    act(() => chatTextarea()?.focus());
    pressTab();
    expect(document.activeElement).toBe(suggestionEl("visA"));

    // Resolving visA advances to visB (next on the current page).
    act(() => ctx?.removePending("visA"));
    expect(ctx?.isReviewActive).toBe(true);
    expect(document.activeElement).toBe(suggestionEl("visB"));

    // Resolving visB leaves only the off-page hiddenC → review ends, back to
    // chat (hiddenC does NOT keep review open).
    act(() => ctx?.removePending("visB"));
    expect(ctx?.isReviewActive).toBe(false);
    expect(document.activeElement).toBe(chatTextarea());
    // hiddenC is still pending (its page will show it when navigated to).
    expect(ctx?.pendingFieldIds).toContain("hiddenC");
  });
});
