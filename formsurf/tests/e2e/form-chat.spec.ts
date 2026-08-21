import { expect, test } from "@playwright/test";
import { skipAssistantIntro } from "./helpers/assistant-intro";
import { gotoHydrated } from "./helpers/hydration";

/**
 * E2E: Chat interaction on the AI risk assessment form.
 *
 * Journey: load form → chat drawer is open → send message → receive AI response
 *
 * DOM structure (from source):
 *   - Chat drawer: <aside id="chat-drawer" data-open="true">
 *   - Textarea: [data-slot="input-group-control"] (InputGroupTextarea inside PromptInput)
 *   - Submit button: button[type="submit"] inside the PromptInput footer
 *   - Messages: div[data-role="assistant"] containing div[data-slot="message"]
 *   - FAB to reopen: button[data-testid="chat-fab"] (locale-independent selector;
 *     its aria-label is localized via the next-intl catalog)
 */
test.describe("Chat interaction on AI risk assessment form", () => {
  test("can send a message and receive an AI response", async ({ page }) => {
    await skipAssistantIntro(page);
    // Navigate to the English form page
    await gotoHydrated(page, "/en/form/ai-risk-assessment/form");

    // The chat drawer opens by default (isOpen starts true)
    const drawer = page.locator("#chat-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("data-open", "true");

    // Find the chat textarea via its data-slot attribute
    const textarea = drawer.locator('[data-slot="input-group-control"]');
    await expect(textarea).toBeVisible();

    // Type a message
    await textarea.fill("What is the EU AI Act?");

    // Submit by pressing Enter (PromptInputTextarea submits on Enter without shift)
    await textarea.press("Enter");

    // The user message should appear in the conversation
    const userMessage = page.locator('[data-role="user"]').first();
    await expect(userMessage).toBeVisible({ timeout: 10_000 });

    // Wait for assistant response - may take time for streaming
    // Look for a div with data-role="assistant" containing a message slot
    const assistantMessage = page.locator('[data-role="assistant"]').first();
    await expect(assistantMessage).toBeVisible({ timeout: 30_000 });

    // Verify the assistant message contains non-empty text
    const messageContent = assistantMessage.locator('[data-slot="message"]');
    await expect(messageContent).toBeVisible({ timeout: 30_000 });
    // Response streams in token-by-token; a single textContent() snapshot can
    // catch it mid-stream ("The"). Poll until it settles at >10 chars.
    await expect(messageContent).toHaveText(/\S[\s\S]{10,}/, {
      timeout: 30_000,
    });
  });

  test("FAB reopens chat drawer after closing", async ({ page }) => {
    await skipAssistantIntro(page);
    await gotoHydrated(page, "/en/form/ai-risk-assessment/form");

    const drawer = page.locator("#chat-drawer");
    await expect(drawer).toHaveAttribute("data-open", "true");

    // data-testid, not the first labelled button: the header also carries the
    // sheet's expand toggle, and not a positional guess at which is which.
    await drawer.getByTestId("chat-close").click();

    // Drawer should now be closed
    await expect(drawer).toHaveAttribute("data-open", "false");

    // FAB should become visible and clickable
    // Use data-testid so the selector is stable across all supported locales.
    const fab = page.locator('button[data-testid="chat-fab"]');
    await expect(fab).toBeVisible({ timeout: 5_000 });

    // Click FAB to reopen
    await fab.click();
    await expect(drawer).toHaveAttribute("data-open", "true");
  });
});
