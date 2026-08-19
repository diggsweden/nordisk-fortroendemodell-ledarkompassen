import type { Page } from "@playwright/test";

/** Keep in sync with `ASSISTANT_INTRO_STORAGE_KEY` in lib/chat/intro-session. */
const ASSISTANT_INTRO_STORAGE_KEY = "formsurf:ai-intro-seen";

/** Skip the first-visit intro so existing journeys see the docked drawer. */
export async function skipAssistantIntro(page: Page) {
  await page.addInitScript((key: string) => {
    sessionStorage.setItem(key, "1");
  }, ASSISTANT_INTRO_STORAGE_KEY);
}
