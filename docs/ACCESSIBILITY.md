# Accessibility

**Target:** WCAG 2.1 Level AA. Chat is additive — every form must be
fully usable with keyboard + screen reader, with no mouse.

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
4. **Filling a field.** Type your value. Leaving a field that fails
   validation is announced politely as `<question text>: <message>`
   from one status region at the form root; the message is also
   linked through `aria-describedby`, so it is read again whenever the
   field has focus. A refused Next or submit moves focus to the error
   summary, which lists every missing answer. Suggestions from the AI
   are announced through `role="status"` (polite) so they don't
   interrupt typing.
5. **Chat drawer.** Open with `VO+Space` on the chat toggle. Focus
   moves into the drawer; the drawer is a focus trap until you press
   `Esc`. Streaming AI responses are announced incrementally via an
   `aria-live="polite"` region.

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
   Leaving an invalid field announces `<question text>: <message>`
   politely; error messages are also read with the field
   (`aria-describedby`); a refused Next or submit focuses the error
   summary. AI suggestions announce via the polite live region.
5. **Chat drawer.** Activate the chat toggle. NVDA enters focus mode
   inside the drawer. `Esc` closes the drawer and restores focus.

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
- **Error association.** Errors render in an element with an `id`, and
  the input's `aria-describedby` includes that id, so the message is
  read with the field. The message is deliberately NOT a live region:
  one `role="alert"` per rejected field fired in the same millisecond,
  none naming its field, and competed with the error summary's focus
  announcement. The summary is the single announcer for a rejection.
- **Blur-time validation (WCAG 4.1.3).** Validation runs when the user
  leaves a field (`mode: "onTouched"`), so a message appears under a
  field they have already left — a status message in WCAG's sense: a
  content change that takes no focus, which must still reach assistive
  tech. One polite `role="status"` region at the form root
  (`FieldErrorAnnouncer`) speaks for all fields: `<question text>:
  <message>`, written after the field's validation settles and emptied
  on every leave, so the same error is announced again the next time
  the field is left. It stays quiet when focus moves within the same
  field (arrowing through a radio group), when focus leaves the form (a
  select's portaled list, a popover, the chat drawer), and when a
  refusal was published — the summary takes focus and names the field,
  and one announcer per event is the point. Sufficient technique:
  ARIA19.
- **Refused navigation and rejected submits.** When the wizard's forward
  gate refuses to open a step, or a submit is rejected (by the client
  resolver or by the server), focus moves to the error summary above the
  fields (`WizardErrorSummary`): a `<section>` named by its heading and
  described by its count line. It names the step that would not open (or
  says the form could not be submitted), says how many answers are
  missing, and links each one by its question text — prefixed with its
  step when the list spans pages. A form-level failure with no rejected
  field (the analysis or the store failing after the answers were
  accepted) gets no count line: the failure's own message describes the
  region, so nobody is sent hunting for a bad answer. Following a link opens that field's
  page if it is hidden and focuses the control. The list is derived from
  live errors, so an answer given after the refusal drops off at once.
  It is deliberately NOT a live region — a live region announces
  changes, and the second refusal renders exactly what the first one
  did, so it would be silent. Focus is the announcement, and adding
  `role="alert"` on top of it reads the panel twice in some readers.
- **Stepper reach.** A page is opened by advancing onto it: the stepper
  offers only pages already reached. Steps ahead are content, not
  controls — plain text with a dashed ring and the sr-only status "not
  yet reached", neither `disabled` nor `aria-disabled` (both would claim
  a control that is merely unavailable), so keyboard users get no inert
  tab stops. This is the GOV.UK task-list shape ("Cannot start yet" is
  text, not a disabled link). Forward moves — Next, or a stepper revisit — validate the
  page being left, so no page below the current one is ever unvalidated.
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
- **Verification.** Text contrast is axe's `color-contrast` rule in
  `tests/e2e/axe.spec.ts`, on every product route and state. Focus
  rings and control borders (1.4.11) are `tests/e2e/focus-contrast.spec.ts`:
  axe has no automated rule for them, so that spec drives keyboard
  focus, reads the ring that actually paints, and checks each token
  against every page background it can land on. For one-off checks, the
  [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/)
  is the canonical reference.
- **Three backgrounds, not one.** The app paints `--white`,
  `--digg-bg` (`#FBF4F3`, the form) and `--digg-background`
  (`#F3F3F3`, the info pages). A colour must clear its threshold on
  every background it can land on — the tinted ones cost about 0.05
  against white, which is enough to move a borderline value under.
- **Opacity before hue.** A translucent focus ring cannot be rescued by
  picking a darker colour: at `ring-ring/50` even pure black composites
  to 3.00 / 2.95 / 2.92 and fails two of the three backgrounds. Keep
  focus indicators and error indicators fully opaque.
- **Two usable steps.** On our light grounds, AA leaves roughly two
  usable brown steps (`--digg-brown-100` and darker). Build hierarchy
  from size and weight rather than lightness; a third, lighter "muted"
  tone will not pass.
- **No dark mode.** We do not ship a dark theme yet; do not add
  `dark:` Tailwind classes. Adding one without an audited dark-mode
  token palette will fail contrast targets.

---

## Testing

- **Manual.**
  - [ ] Tab through every page; focus is always visible and never
        traps unexpectedly.
  - [ ] Use the form with VoiceOver and NVDA at least once before
        merging UI changes.
  - [ ] Verify focus returns to the trigger after closing the chat
        drawer.
  - [ ] Test with 200% browser zoom; layout must reflow without
        horizontal scrolling.
  - [ ] Test with `prefers-reduced-motion: reduce` enabled; no
        looping animations should remain.
  - [ ] Test with `forced-colors: active` (Windows High Contrast); UI
        chrome must remain identifiable.
- **Automated.**
  - Tier 1 (`pnpm -C formsurf test`) and Tier 3 (`pnpm -C formsurf test:e2e`)
    are the right home for accessibility assertions.
  - Focus-ring and control-border contrast (1.4.11) is
    `tests/e2e/focus-contrast.spec.ts`: keyboard-driven ring
    measurement plus token-level assertions for the ring, the border
    and error text on every background.
  - Everything axe can automate (text contrast, names, roles,
    landmarks, ARIA validity, structure) is `tests/e2e/axe.spec.ts`, which
    runs `@axe-core/playwright` on the same route list plus the wizard
    in its validation-error state and each form's analysis report. Add a
    route to `tests/e2e/helpers/product-pages.ts` and the axe spec picks
    it up; `focus-contrast.spec.ts` drives one wizard page, since the ring
    and border tokens are the same on every route. Reports render through
    the dev preview from committed fixtures in `tests/e2e/fixtures/`, one
    per form, listed in `tests/e2e/helpers/report-preview.ts`. Shape a
    fixture so every status, risk, priority and score band appears at
    least once, since axe only measures what is on the page; a field that
    holds one value per report (an overall level, a risk category) gets a
    `variants` entry there instead, one patched rendering per remaining
    enum member.
    axe runs on its defaults (WCAG A/AA and Deque best-practice rules,
    no tag or rule allowlist), with one tightening: symbol-only text such
    as a ✓ bullet is measured as text instead of being filed as
    incomplete (`COLOR_CONTRAST_OPTIONS` in `helpers/axe.ts`). A rule that
    has to be disabled goes
    through `disableRules` in `helpers/axe.ts` with a comment saying
    why, and fixing the page is preferred. axe "incomplete" results
    are not failures: each is an `axe-incomplete` test annotation and a
    line on stdout, which on GitHub Actions is a `::notice` job
    annotation.
  - Use the axe DevTools browser extension for states the specs do not
    drive (open chat, later wizard pages, mobile viewport).

---

## Known gaps

These are tracked here so contributors don't rediscover them.

- **The automated gate only sees the states it drives.** The `@a11y`
  suite (`axe.spec.ts`, `focus-contrast.spec.ts`) covers the first
  wizard page, its validation errors, the info pages and the report,
  and runs in CI on every pull request. Later wizard pages, the open
  chat drawer and the mobile viewport are still manual.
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
