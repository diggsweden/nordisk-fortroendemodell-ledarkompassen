# HCG-5 — Context-aware assistant heading

## Problem

The chat drawer header shows a fixed heading ("AI-assistent", `chat-drawer.tsx:105`, resolved
server-side from `chat.title`). On the wizard form the user moves through nine steps — an intro
page plus eight principles — with no signal in the assistant about which principle the help
applies to.

Separately, the step information the model receives is placed in the system prompt in a way that
defeats prompt caching, and it omits the substance of each principle.

## User story

> Som användare vill jag att assistentens rubrik visar vilken princip eller fråga konversationen
> just nu gäller, så att jag alltid vet i vilket sammanhang hjälpen ges.

## Acceptance criteria

1. The assistant heading updates from the active step / principle (e.g. "Princip 2 — …").
2. The heading updates on step change without losing conversation history.
3. A neutral default heading shows when no specific principle is active (intro step).
4. Headings come from the form's configuration / translations.
5. Verified that the assistant's answers guide from the same principle the heading shows — the
   context sent to the model contains the active step.

## Current state

What already exists:

- `useOptionalWizard()` exposes `pages` and `currentPage`. Each `WizardPage` carries `title`,
  `description`, `numberedIndex`, `numberedTotal` (`lib/form-wizard.ts`).
- `forms.numbering.principle` (`"Princip {index}"`) is already used by `WizardPageIndicator`
  (`components/form/wizard-nav.tsx:121`).
- `ChatProvider` sends `currentStep: wizard?.currentPage` on every request
  (`chat-provider.tsx:182`) → `route.ts:180` → `FormService.buildPromptContext`.
- `buildPagesContext` (`FormService.ts:139-179`) lists pages, marks `<- user is here`, prints
  `Current Page: N`, and carries six multi-page rules.
- `buildSchemaContext` already tags every field with `Page: N (title)`
  (`FormService.ts:62-65`), so the page block does not need per-page field lists.
- `ChatProvider` and `ChatDrawer` are siblings of `FormContent` (`page.tsx:112-125`); all wizard
  pages stay mounted and `goToPage` unmounts nothing. `conversationId` is a `useMemo` in
  `ChatProvider`. Conversation history therefore already survives step changes.

Gaps:

- No heading signal at all for the active principle.
- The model sees only the bare section title, never `WizardPage.description` — the paragraph that
  actually defines the principle and which users can already read via the section info button.
- The model sees `(step 2 of 8)` and page numbers, never the label "Principle 2" the user reads.
- The multi-page rules cover field targeting ("prefer fields on the current page"), not guidance
  framing.
- Prompt-cache hostile ordering, below.

## Prompt caching constraint

`AI_PROVIDER` is `mistral` or `openai` (`AIProviderConfig.ts`). Neither is given explicit
`cacheControl` anywhere in `src/`; both rely on automatic prefix caching, so the cache key is the
longest stable prefix of the request. Current system message order:

| # | Block | Volatility | Size |
|---|-------|-----------|------|
| 1 | base prompt (8 principles, sources, rules) | static | large |
| 2 | `## Form Information` (formId, locale) | static | small |
| 3 | `## Form Pages` (`<- user is here`, `Current Page: N`) | **volatile** | medium |
| 4 | `## Available Fields` (all fields, labels, options, aiHints) | static | large |
| 5 | `## Current Field State` | volatile | small–medium |

Block 3 breaks the prefix ahead of block 4, so a step change invalidates the entire field schema.
Adding per-page descriptions to block 3 as-is would make that worse.

## Design

### 1. Split the pages context into static and volatile blocks

`buildPagesContext` becomes two functions. The static one keeps the `## Form Pages` name and
position; the volatile one moves to the tail.

Static block — no step data, identical for every request on a given form + locale:

```
## Form Pages
This is a multi-step form with 9 pages:
- Page 1: Om ditt initiativ
- Page 2: Principle 1 — Sätt mänskliga behov och vardagsliv i centrum
    Covers: Utgå från människors situationer, inte från er organisationsstruktur…
- Page 3: Principle 2 — Kommunicera tydligt
    Covers: Gör det enkelt för människor att förstå rättigheter, skyldigheter och nästa steg…
…(through Page 9 / Principle 8)

### Multi-Page Rules
- (the six existing rules, unchanged)
- The user sees an assistant heading naming the active principle. Frame guidance around that
  principle, but answer questions about ANY part of the form when asked.
```

- `Principle N` comes from `numberedIndex`; unnumbered pages print the bare title.
- `Covers:` is `WizardPage.description`, already resolved from
  `sections.descriptions.prompt-N`. Omitted when a page has no description.
- The new rule is what satisfies AC 5's framing half: guidance follows the active principle
  without narrowing what the user may ask about.

Volatile block — new, emitted immediately before `## Current Field State`:

```
## Active Page
Current Page: 3 (Principle 2 — Kommunicera tydligt)
```

Step validation is unchanged from the existing implementation: a non-integer or out-of-range
`currentStep` is treated as unknown and prints `Current Page: unknown (assume page 1)`.

Resulting order — blocks 1–4 form one stable prefix, both volatile blocks sit at the tail:

```
base prompt → Form Information → Form Pages (static) → Available Fields → Active Page → Current Field State
```

Trade: eight description paragraphs are added once inside the cacheable prefix; a step change now
invalidates roughly twenty tokens of tail instead of the whole field schema.

### 2. Heading UI

New client component `components/chat/chat-drawer-heading.tsx`. `ChatDrawer` renders it in place
of the current static `<h2>` and keeps its `title` prop, which still supplies the
`<aside aria-label>` so the landmark name stays stable.

```
┌────────────────────────────────────┐
│ AI-assistent                    ✕  │   h2, text-base font-semibold (unchanged)
│ Princip 2 — Kommunicera tydligt    │   p,  text-sm font-normal text-white/80
└────────────────────────────────────┘
```

The `<h2>` stays the static neutral heading. The principle goes on a second line below it with
lighter weight and colour. The drawer header changes from a centred row to a stacked text column
with the close button aligned to the top.

| State | Renders |
|-------|---------|
| numbered page active | `AI-assistent` + `Princip 2 — Kommunicera tydligt` |
| intro / unnumbered page (`numberedIndex === null`) | `AI-assistent` only |
| no wizard (single-page form) | `AI-assistent` only |

- Reads `useOptionalWizard()` and `pages[currentPage - 1]`.
- Composes from existing translations: `forms.numbering.principle` for the label,
  `WizardPage.title` for the name — both already translated. One new key,
  `chat.contextHeading: "{label} — {title}"`, so translators own the separator rather than a
  hardcoded em dash. It goes in the global message files
  (`src/messages/{sv,en,da,no,is,fi}.json`) next to the existing `chat.title`, not in the
  per-form messages — `createFormTranslator` merges global under form messages, and no form
  currently defines a `chat` namespace.
- The neutral state omits the `<p>`; there is no second fallback string.
- No `aria-live`. The step change is user-initiated and the form's own heading changes at the same
  moment, so announcing it from the drawer too is redundant noise. The `<h2>` text is unchanged
  and only the `<p>` appears or updates.

### 3. Conversation history

No code change. `ChatProvider` and `ChatDrawer` live outside the paged content and nothing
unmounts on navigation, so history and `conversationId` already survive a step change. AC 2 is
covered by a test that locks the behaviour in.

## Testing

| Test | Location | Asserts |
|------|----------|---------|
| static page block | `lib/effect/services/FormService.pages.test.ts` (extend) | every page listed with `Principle N` label and its description; block contains no step data |
| active-page block | same | emitted after `Available Fields` and before `Current Field State`; invalid or missing step yields `unknown (assume page 1)` |
| cache-prefix guard | same | all system messages preceding the `## Active Page` block are identical for `currentStep: 2` and `currentStep: 7` |
| heading render | `components/chat/chat-drawer-heading.test.tsx` (new, vitest + RTL) | numbered page renders both lines; unnumbered page and no-wizard render the `h2` only |
| history survives step change | `tests/e2e/` (extend `wizard-validation.spec.ts` or a new spec) | after sending a message and advancing a step, the heading text changed and the earlier messages are still in the DOM |

The cache-prefix guard is the highest-value test: it protects the invariant this change buys, and
nothing else would catch a future block being inserted ahead of the static prefix.

## Out of scope

- Explicit `cacheControl` / provider cache configuration.
- Changing which fields or pages the assistant may act on — cross-page editing and navigation
  rules stay as they are.
- Any heading in the LiveKit voice UI.
- Section descriptions for the non-wizard `hcg-self-assessment` form, which has no `sections`
  definition and therefore no page block.
