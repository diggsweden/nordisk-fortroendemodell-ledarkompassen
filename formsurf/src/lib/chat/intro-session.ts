/**
 * Session-scoped flag for the first-visit AI assistant introduction.
 *
 * sessionStorage so a new browser session sees the intro again, but
 * reloads / in-form navigation within the same tab do not.
 */

export const ASSISTANT_INTRO_STORAGE_KEY = "formsurf:ai-intro-seen";

export function hasSeenAssistantIntro(): boolean {
  try {
    return sessionStorage.getItem(ASSISTANT_INTRO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markAssistantIntroSeen(): void {
  try {
    sessionStorage.setItem(ASSISTANT_INTRO_STORAGE_KEY, "1");
  } catch {
    // Private mode / blocked storage — intro may reappear; not fatal.
  }
}
