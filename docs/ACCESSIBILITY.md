# Accessibility

**Target:** WCAG 2.1 Level AA. Voice and chat are additive — every form
must be fully usable with keyboard + screen reader, with no audio or
mouse.

Field-level ARIA wiring lives in
[`FieldWrapper`](../formsurf/src/components/fields/shared/field-wrapper.tsx).
This document is the contract: what we promise, how to verify it, and
what is currently broken.

---

## Rules

- Prefer native HTML elements over ARIA roles (`<button>`, not
  `<div role="button">`).
- Use ARIA only when native HTML lacks the semantics needed (e.g.
  `aria-live` regions for streaming AI responses).
- Never remove focus outlines — customise via `:focus-visible`. The
  shadcn primitives ship with focus rings; do not turn them off.
- Don't rely on colour alone for state: errors carry icon + colour +
  text; AI highlights carry an icon and a status message.
- Use `sr-only` for skip links, status announcements, and visually
  redundant labels that screen readers still need.
- No `dark:` Tailwind classes — the design system does not yet provide
  WCAG-AA-validated dark-mode tokens.

---

## Keyboard navigation map

| Surface             | Key                  | Action                                                              |
| ------------------- | -------------------- | ------------------------------------------------------------------- |
| Whole page          | `Tab` / `Shift+Tab`  | Move focus through interactive elements in source order.            |
| Whole page          | `Skip to content`    | First focusable element on each page; jumps to `<main>`.            |
| Form field          | `Tab`                | Advance to next field; field labels and `aiHint` are announced.    |
| Form field (radio)  | `↑` / `↓`            | Move within a radio group (native `<fieldset>` semantics).         |
| Suggestion review   | `Enter`              | Accept the AI suggestion (focus stays on field).                    |
| Suggestion review   | `Esc`                | Reject the AI suggestion (focus returns to field).                  |
| Multi-step form     | `Tab` to "Next"      | Advance to next step. Step changes announced via `aria-live`.       |
| Assistant intro     | First visit          | Modal dialog; focus moves to the dialog. Tab cycles its controls.   |
| Assistant intro     | `Esc` or Close       | Dismisses the intro; it does not return in this session. FAB stays. |
| Assistant intro     | Activate "Let's go"  | Dialog becomes the chat drawer; focus moves to the chat input.      |
| Chat drawer         | Activate chat toggle | Opens drawer; focus moves to the chat input.                        |
| Chat drawer         | `Esc`                | Close drawer; focus returns to the trigger.                         |
| Chat input          | `Enter`              | Send message. `Shift+Enter` inserts a newline.                      |
| Voice mode          | Activate mic toggle  | Connects voice session; an `aria-live` region announces state.      |
| Voice mode          | `Esc`                | Disconnects voice session; focus returns to the trigger.            |

Tab order on the form pages is: skip link → header (logo, locale,
navigation) → form section nav → form fields in source order → submit
controls → chat trigger. Keep this contract when you add UI;
out-of-order tabbing is a regression.

---

## Screen-reader walkthroughs

The patterns below assume a US keyboard layout. Substitute the modifier
appropriate for your reader if needed.

### macOS — VoiceOver (Safari, latest)

1. Activate VoiceOver: `Cmd+F5`. The first announcement should be the
   page title plus the language tag (e.g. "FormSurf, English"). If the
   language is wrong, the `lang` attribute on `<html>` is missing —
   that's a regression.
2. **Home page.** Press `VO+→` (Control+Option+Right) to advance.
   Expect: skip link, site logo (link), language switcher (button),
   navigation, hero heading (`<h1>`), form description, "Start form"
   call-to-action.
3. **Starting a form.** Activate the CTA (`VO+Space`). On a first visit
   in the session an AI assistant introduction dialog opens and takes
   focus. It announces the dialog title and what the assistant can do.
   Activate "Let's go" to move into the chat drawer, or `Esc` to dismiss
   (the assistant stays available via the chat toggle). After the intro,
   the form page announces its `<h1>`, then the section heading, then the
   first field. Each field is announced as
   `<label>, <input type>, <required?>, <aiHint description>`.
4. **Filling a field.** Type your value. Errors are announced live
   through `role="alert"` on the field's error region. Suggestions
   from the AI are announced through `role="status"` (polite) so they
   don't interrupt typing.
5. **Chat drawer.** Open with `VO+Space` on the chat toggle. Focus
   moves into the drawer; the drawer is a focus trap until you press
   `Esc`. Streaming AI responses are announced incrementally via an
   `aria-live="polite"` region.
6. **Voice mode.** Open the mic toggle. VoiceOver and the voice agent
   may both try to use the speakers — VoiceOver wins on macOS, so the
   agent's audio interleaves with VoiceOver speech. Voice mode is
   strictly **additive**; the text input is always available
   (see "Voice mode accessibility" below).

### Windows — NVDA (Firefox or Chrome, latest)

1. Activate NVDA. Open the home page. NVDA should announce the page
   title and language; if it falls back to the system language, fix
   the `lang` attribute.
2. **Home page.** Press `Down Arrow` in browse mode to read top-down.
   Expect heading levels 1 → 2, lists, links, and the CTA in source
   order. `H` jumps between headings; `B` jumps between buttons.
3. **Starting a form.** Activate the CTA (`Enter`). Press `F` to jump
   between form fields. Each field announces label, type, required
   state, and the `aiHint`.
4. **Filling a field.** Switch to focus mode (`NVDA+Space`) and type.
   Validation errors announce via `role="alert"`; AI suggestions
   announce via the polite live region.
5. **Chat drawer.** Activate the chat toggle. NVDA enters focus mode
   inside the drawer. `Esc` closes the drawer and restores focus.
6. **Voice mode.** Activate the mic toggle. The voice session UI
   announces "connecting", "listening", and "speaking" via
   `aria-live`. Voice transcriptions sync into the chat history so the
   text rendering is always available to the screen reader.

### Windows — JAWS (Chrome / Edge, latest supported)

JAWS uses the same browse-mode patterns as NVDA. Quick navigation:
`H` for headings, `F` for form fields, `B` for buttons, `R` for
regions. We test JAWS less frequently than NVDA; report any divergence
as a bug.

---

## Forms accessibility

- **Labels.** Every input has a programmatic label (`<label for="…">`
  for inputs / selects / textareas; `<legend>` inside `<fieldset>` for
  radio groups; `aria-labelledby` only when the label cannot live in
  source order).
- **Required fields.** Required inputs carry both a visible asterisk
  and `aria-required="true"`. The required indicator is announced once
  per field, not for every value.
- **Error association.** Errors render in a `role="alert"` element
  with an `id`, and the input's `aria-describedby` includes that id.
  When an error appears live, screen readers interrupt to read it.
- **Descriptions and `aiHint`.** Field hints (`description`, `aiHint`)
  are referenced through `aria-describedby`. The AI assistant uses the
  same `aiHint` text in its prompt, so what the screen reader hears is
  what the model considers when filling that field.
- **Fieldsets.** Grouped controls (radio groups, related checkboxes)
  use `<fieldset>` with a `<legend>`. The `FieldWrapper` `fieldset`
  variant wires this up; do not roll your own.
- **Layout vs. semantics.** `gridColumn`, `optionsColumns`, and
  `sectionKey` only affect visual layout; they do not change the
  announced order. If you reorder fields visually, update the schema
  source order to match — never reorder via CSS alone.

---

## Color contrast

- **Target.** WCAG 2.1 AA: 4.5:1 for normal text, 3:1 for large text
  (≥18 pt or ≥14 pt bold) and UI components / focus indicators.
- **Verification.** Run axe DevTools (browser extension) on every page.
  In CI, run Playwright tests with axe assertions (see "Testing"
  below). For one-off checks, the
  [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/)
  is the canonical reference.
- **No dark mode.** We do not ship a dark theme yet; do not add
  `dark:` Tailwind classes. Adding one without an audited dark-mode
  token palette will fail contrast targets.

---

## Voice mode accessibility

Voice mode is **never** the only way to do something. The text input,
chat drawer, and form fields remain the primary interface; voice is an
optional accelerator.

- **Equivalent text path.** Anything the user can do with voice
  ("fill in my name as John") can be done by typing the same instruction
  in the chat drawer or by typing the value directly.
- **Transcription.** Voice transcriptions are synced into the chat
  message history with the `livekit-` prefix on message IDs, so a user
  who cannot use audio still sees the same conversation rendered as
  text.
- **No mic permission required to use the form.** The mic toggle is
  visible but optional; the form page works in browsers without
  microphone access.
- **Audio output is announced.** The voice session UI uses
  `aria-live` to announce "connecting", "listening", "speaking", and
  "disconnected" so screen-reader users know the session state without
  hearing the audio.
- **Reduced motion.** Audio visualisations honour
  `prefers-reduced-motion: reduce` (no looping waveforms). Verify with
  the OS-level setting.

---

## Testing

- **Manual.**
  - [ ] Tab through every page; focus is always visible and never
        traps unexpectedly.
  - [ ] Use the form with VoiceOver and NVDA at least once before
        merging UI changes.
  - [ ] Verify focus returns to the trigger after closing the chat
        drawer and the voice session.
  - [ ] Test with 200% browser zoom; layout must reflow without
        horizontal scrolling.
  - [ ] Test with `prefers-reduced-motion: reduce` enabled; no
        looping animations should remain.
  - [ ] Test with `forced-colors: active` (Windows High Contrast); UI
        chrome must remain identifiable.
- **Automated.**
  - Tier 1 (`pnpm -C formsurf test`) and Tier 3 (`pnpm -C formsurf test:e2e`)
    are the right home for accessibility assertions. Today the suite
    is light on dedicated a11y tests — adding axe-core via
    `@axe-core/playwright` is on the backlog (see "Known gaps" below).
  - Use the axe DevTools browser extension on each page during
    development; commit any rule exceptions you have to make.

---

## Known gaps

These are tracked here so contributors don't rediscover them.

- **No automated a11y CI gate.** We don't yet run `@axe-core/playwright`
  or equivalent in Tier 3. A regression that introduces a missing label
  will only be caught by manual review or screen-reader testing.
- **Dark mode is intentionally absent.** Until the design system ships
  audited dark tokens, we will not match common OS-level "dark mode"
  preferences. The light theme is contrast-validated; switching half
  the surface to dark would not be.
- **JAWS coverage is thin.** We exercise VoiceOver and NVDA every
  release; JAWS is checked less often. Report JAWS-specific bugs and
  we will prioritise.
- **High-contrast mode (Windows).** Some shadcn primitives (notably
  toggles and the chat drawer scrim) need verification under
  `forced-colors: active`. Treat any "invisible button" reports in
  that mode as a P1.
- **Streaming announcements.** Long AI responses can flood the live
  region. We rate-limit announcements at the chunk boundary, but very
  fast token streams may still feel chatty in some readers. If this
  bites you, file an issue with the reader version.

---

## Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/TR/WCAG21/)
- [axe-core](https://github.com/dequelabs/axe-core) and
  [`@axe-core/playwright`](https://www.npmjs.com/package/@axe-core/playwright)
- [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/)
- [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/)
- [Inclusive Components](https://inclusive-components.design/) — pattern reference
