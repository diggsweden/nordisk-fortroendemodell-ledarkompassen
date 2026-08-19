import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ASSISTANT_INTRO_STORAGE_KEY,
  hasSeenAssistantIntro,
  markAssistantIntroSeen,
} from "./intro-session";

describe("intro-session", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("is unseen before the flag is written", () => {
    expect(hasSeenAssistantIntro()).toBe(false);
  });

  it("remembers the intro after it is marked seen", () => {
    markAssistantIntroSeen();
    expect(hasSeenAssistantIntro()).toBe(true);
    expect(sessionStorage.getItem(ASSISTANT_INTRO_STORAGE_KEY)).toBe("1");
  });

  it("treats storage failures as unseen / no-ops", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });

    expect(hasSeenAssistantIntro()).toBe(false);
    expect(() => markAssistantIntroSeen()).not.toThrow();
  });
});
