# Remove voice mode

**Date:** 2026-08-31
**Status:** implemented on `chore/remove-voice-mode`, commits `0e83c1a..54c1a9e` (2026-08-31)

This document is both the design for the removal and the decision record for it.
Per the brainstorming decisions below, no other trace of voice mode is left in the
living documentation.

## Decision

Voice mode is revoked. It is removed from the product by **hard deletion** —
git history is the archive. If voice ever returns it is recovered from the
commits on this branch, not from dead code, feature flags, or an archived
workspace.

Decisions taken during brainstorming (2026-08-31):

1. **Hard delete.** No feature flag, no archive repo, no retained `livekit-service/`.
2. **Erase from docs, keep one decision record** — this file. Living docs read as
   though voice was never in scope.
3. **Repo only.** Upsun secret retirement, vendor-side key revocation and the public
   mirror sync are written handoffs (§9), not part of this change. They are
   outward-facing and one-way.
4. **No replacement.** Text-only is the end state. No Web Speech API dictation, no
   substitute hands-free path.

## Why this is a clean deletion

Voice was well quarantined. Verified 2026-08-31:

- `/api/chat` has **no** voice-specific branch. The voice agent was an ordinary HTTP
  client of the same endpoint the browser uses (`livekit-service/src/formsurf-llm.ts`
  POSTs UIMessage payloads to `${FORMSURF_API_URL}/api/chat`).
- No Effect service references voice or LiveKit — not `AIService`, `GuardrailsService`,
  `ConversationService`, `ContextBudgetService`, `AnalysisStorageService`, nor any other.
- The `livekit-` message-ID prefix convention is read **only** inside
  `hooks/use-livekit-message-sync.ts`. Nothing in chat state, persistence, or
  truncation branches on it.
- There is no CSP or `Permissions-Policy` header anywhere in the app, so no
  `microphone=` / `connect-src wss:` directive to unwind. `next.config.ts` and
  `src/proxy.ts` are clean.
- `formsurf/Dockerfile`, `.gitignore`, `biome.json` and `tsconfig.json` are clean.

Consequence: every deletion below is a leaf once `chat-widget.tsx` stops rendering
voice. There is no server-side refactor.

## Scope

### Deleted outright (~4,700 LOC)

| Target | Size |
| --- | --- |
| `livekit-service/` — the entire workspace: 5 src modules + 5 test modules (~1,700 LOC), `Dockerfile`, `.dockerignore`, `biome.json`, `tsconfig.json`, `package.json`, its own `pnpm-lock.yaml` + `pnpm-workspace.yaml`, `LICENSE`, `README.md`, `.env*`, `.environment` | ~1,700 |
| `formsurf/src/components/agents-ui/` — 8 files (`agent-audio-visualizer-bar`, `agent-chat-indicator`, `agent-chat-transcript`, `agent-control-bar`, `agent-disconnect-button`, `agent-session-provider`, `agent-track-control`, `agent-track-toggle`) | 1,436 |
| `formsurf/src/components/livekit/` — `livekit-provider.tsx`, `voice-session.tsx` | 277 |
| `formsurf/src/hooks/use-livekit-tools.tsx` (279), `use-livekit-message-sync.ts` (167), `use-voice-idle-timeout.ts` (116) | 562 |
| `formsurf/src/hooks/agents-ui/` — `use-agent-audio-visualizer-bar.ts`, `use-agent-control-bar.ts` | 249 |
| `formsurf/src/components/ai-elements/mic-selector.tsx` — vendored, **already unused today**; nothing imports it | 368 |
| `formsurf/src/lib/livekit/actions.ts` — `generateLiveKitToken` Server Action | 88 |
| `formsurf/src/components/home/assets/voice.jpg` (17 KB) | — |
| `docs/VOICE-INTEGRATION.md` | — |

### Dependencies removed

`formsurf/package.json`: `@livekit/components-react`, `@livekit/protocol`,
`livekit-client`, `livekit-server-sdk`. Also the `voice` entry in `keywords`.

`@livekit/protocol` is an explicit dependency that nothing imports — it goes with
the rest.

**Kept:** `cmdk` and `src/components/ui/command.tsx` — `ai-elements/prompt-input.tsx`
uses them independently of `mic-selector.tsx`. `motion` is used by four unrelated
modules.

### Out of scope — deliberately kept

- **`OPENAI_API_KEY` and the OpenAI packages.** OpenAI is a real alternate LLM and
  embedding provider (`AIOpenAiProvider.ts`, `EmbeddingProvider.ts` via
  `@chroma-core/openai`). Only its *label* in `.env.test.example` is voice-specific
  ("Whisper STT") and gets rewritten. `ELEVEN_API_KEY` is deleted outright.
- **`speech-recognition`** in `forms/ai-risk-assessment/schema.ts:82` and its
  `fields.ai-system-type.options.speech-recognition` label. That is an AI-system-type
  option the *user* selects when describing their own system. Unrelated to voice mode.
- The dead `loginPage` block in the 7 locale files (left alone per the mirror patch set).

## Commit sequence

Six commits on `chore/remove-voice-mode`, ordered so that
`pnpm -C formsurf typecheck && pnpm -C formsurf lint:check && pnpm -C formsurf test`
passes at **every** commit. Unmount before delete, so each deletion is provably
unreferenced when it happens.

| # | Commit | Contents |
| --- | --- | --- |
| 1 | `refactor(chat): unmount voice mode from the composer` | `chat-widget.tsx` only (§1). Voice modules become orphaned but still present. |
| 2 | `chore: delete voice mode client modules` | Everything in "Deleted outright" except `livekit-service/` (commit 5) and `docs/VOICE-INTEGRATION.md` (commit 6), plus `info-dialog.tsx` and `about/page.tsx` (§2). |
| 3 | `chore(deps): drop LiveKit client and server SDKs` | 4 deps, `voice` keyword, `components.json` registry; lockfile regenerated (§3). |
| 4 | `chore(i18n): remove voice mode strings` | 7 locale files (§4). |
| 5 | `chore: delete the voice agent workspace and its infra` | `livekit-service/`, root `package.json`, `docker-compose.yml`, `.upsun/config.yaml`, CI, env files, the two test edits (§5, §6). |
| 6 | `docs: remove voice mode; record the decision` | 12 doc files + this record (§7). |

## §1 The one non-mechanical rework

`formsurf/src/components/chat/chat-widget.tsx` is the only file needing judgment.
Current voice surface (line numbers as of 9a6016e):

- `69-70` — imports of `LiveKitProvider`, `VoiceSession`.
- `7` — `MicIcon` in the lucide import.
- `240-242`, `255-257` — `voiceMode`, `setVoiceMode`, `tVoiceMode` on
  `ChatInputWithUpload`'s props and its type.
- `434-451` — the mic `PromptInputButton` (a `disabled={status !== "ready"}` toggle
  with a `busyTitle`/`title` swap and an `sr-only` label).
- `475-476` — `useTranslations("chat.voiceMode")` and `useState(false)`.
- `529-533` — `handleVoiceDisconnect` (including a commented-out toast TODO).
- `695-725` — the `voiceMode ? <LiveKitProvider><VoiceSession/></LiveKitProvider> : <PromptInputProvider>…` ternary.
- `717-719` — the three props passed down.

Result: `ChatInputWithUpload`'s signature loses three props, the composer's
`PromptInputTools` keeps the paperclip button alone, and the ternary collapses to the
`PromptInputProvider` branch — removing one level of nesting inside the
`data-testid="chat-composer"` div. `MicIcon` drops from the lucide import.

**Orphan cascade (amendment, 2026-08-31).** Voice was the *only* consumer of three
more bindings in this file. Removing the ternary orphans them, and biome/`tsc` will
fail on the unused values, so they come out in the same commit:

- `setMessages` — destructured from `useFormChat()` at `480`, referenced only at
  `700` (`<VoiceSession setMessages=…>`). `messages` itself stays; it has six other
  uses.
- `availableFields` — `useMemo` at `494`, referenced only at `697`
  (`<LiveKitProvider availableFields=…>`).
- `getAllFieldIds` / `useFieldHandlers()` — destructured at `489`, feeding only
  `availableFields`. This makes the `@/hooks/use-field-handlers` import at `65`
  unused, so **`chat-widget.tsx` stops depending on `useFieldHandlers` entirely.**
- `useMemo` in the React import at `15` — line `494` is its only use in the file.

The `useFieldHandlers` hook itself survives untouched: `chat-provider.tsx`,
`form-content.tsx`, `field-state-devtool.tsx`, `use-field-state.tsx` and
`use-suggestion-review.tsx` all still use it. Only this file's edge to it goes.

No layout work is required: `PromptInputTools` is a flex row and reflows. Do **not**
re-center or restyle the remaining button; the paperclip keeps its existing classes.

## §2 Other component edits (same commit as the deletions)

- `formsurf/src/components/home/info-dialog.tsx` — 6 feature tabs → 5. Remove
  `voiceImage` import (line 24), `"voice"` from the `TabId` union (line 26), and the
  tab object at lines 67-71. The tab list is data-driven, so no layout edit.
- `formsurf/src/app/[locale]/about/page.tsx:79` — remove the
  `sections.thirdParties.items.livekit` list item from the "Third-party services"
  processor list, leaving the other five (`aiProvider`, `embeddings`, `chroma`,
  `rateLimitStore`, `matomo`). Correct once neither vendor receives anything. The
  matching locale key goes in §4.

## §3 Config and dependency edits

- `formsurf/package.json` — 4 deps, `voice` keyword.
- `formsurf/components.json:22` — the `@agents-ui` registry entry
  (`https://livekit.io/ui/r/{name}.json`).
- Lockfile: regenerate with **pnpm 11**. pnpm 10 reports
  `ERR_PNPM_BROKEN_LOCKFILE` against this repo, which is a version mismatch, not
  a damaged file.

## §4 i18n

Five removals per locale, in all 7 files (`src/messages/{sv,en,da,no,is,fi,lv}.json`):

1. `chat.voiceMode` (block — `title`, `ariaLabel`, `busyTitle`)
2. `home.info.tabVoice`
3. `home.info.voice` (block — `title`, `description`)
4. `about.sections.thirdParties.items.livekit`
5. top-level `voiceMode` (block — includes `toggleMicrophone`)

All 7 locales carry all 5 blocks, at the same nesting (`lv.json` is offset by ~15
lines from the others). Edit by hand per file rather than scripting — the values
differ and a blind transform risks collateral damage in neighbouring keys.

Verify afterwards that no `next-intl` missing-key warning appears when loading the
form page and the about page in at least `sv` and `en`.

## §5 Infrastructure

- **`docker-compose.yml`** — delete the `livekit` service (ports 7880/7881/7882,
  `LIVEKIT_KEYS`, healthcheck), delete the `agent-test` service, and from
  `formsurf-test` delete the three `LIVEKIT_*` env lines and the `livekit`
  `depends_on` entry. Rewrite the header comment block: drop the `docker compose up
  livekit` usage line, the "LiveKit (local dev)" credentials block, and reword
  "(formsurf + voice agent + backing services)" to drop the voice agent. The
  `--profile test` stack now builds one app image, not two.
- **`.upsun/config.yaml`** — delete the whole `livekit-agent` app (lines ~176-211:
  `type`, `container_profile: HIGH_MEMORY`, `source.root: livekit-service`, build
  hooks incl. `pnpm download-files`, the `agent` worker, the
  `formsurf: "frontend:http"` relationship, and the env-var comment) plus its
  header-comment line 6. This frees a HIGH_MEMORY container allocation.
- **`.github/workflows/ci.yml`** — delete the `livekit-service` job (lines 85+), the
  `livekit` path filter (lines 35-36) and the `livekit` output on the `changes` job
  (line 23).
- **`.env.test.example`** — delete `ELEVEN_API_KEY`. **Relabel** `OPENAI_API_KEY`
  from "Required for voice pipeline tests — OpenAI Whisper (STT)" to an optional
  alternate-provider key. Update the header comment that says the test stack reuses
  the dev `livekit` container.
- **`formsurf/.env.development`** — delete `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`,
  `LIVEKIT_URL`. No other env file in the repo mentions LiveKit or ElevenLabs.
- **root `package.json`** — `dev` (concurrently 3 commands → 2), delete
  `dev:livekit`, `lint` (drop the `-C livekit-service` half), `install:all`,
  `typecheck`, the `lint-staged` glob for `livekit-service/**`, and the `livekit`
  keyword.

## §6 Test edits

- `tests/smoke.test.ts` — delete the `LIVEKIT_URL` constant (line 23) and the
  "LiveKit server is reachable" case (lines 53-55).
- `formsurf/src/proxy.test.ts:181-188` — this case is
  `POST with next-action header (generateLiveKitToken)` with
  `"next-action": "livekit-token-action"`. It tests **proxy** behaviour for Server
  Action requests, not voice: it sits beside a `submitAndAnalyze` case and exists to
  show that *any* action id gets a 401 when unauthenticated, not just one.
  **Retarget it, do not delete it** — point the description and header value at
  `uploadFile` (`src/app/actions/upload.ts`), which survives. Surviving actions to
  choose from: `app/actions/upload.ts`, `app/[locale]/form/[formId]/actions.ts`,
  `app/[locale]/login/actions.ts`.

## §7 Documentation

Erase; this file is the only record.

| File | What comes out |
| --- | --- |
| `docs/VOICE-INTEGRATION.md` | Deleted entirely. |
| `docs/ACCESSIBILITY.md` | 22 hits, the most care needed: the line-3 framing ("Voice and chat are additive…"), two keyboard-table rows (48-49), step 6 of **both** the VoiceOver (89-93) and NVDA (111-113) walkthroughs, the entire "Voice mode accessibility" section (166-182), and the review-checklist mention (200). Re-anchor the doc on keyboard + screen-reader coverage. Removing voice is **not** a WCAG regression — the doc already states voice was never the only path — so make no compensating claim. |
| `docs/ARCHITECTURE.md` | 29 hits: the VOICE-INTEGRATION link (7), the mermaid diagram nodes/edges (15-16, 25-27, 33), the "two apps / five backing services" counts (37-38), two rows of the workspace table and the `livekit` backing-service row (45-52), the whole "Voice mode" section (121-131), the `livekit-agent` Upsun bullet (145-147), the docker-compose list (156), and the voice-agent logging paragraph (191-201). |
| `docs/deploy/upsun.md` | 24 hits: the app list (13), the `livekit-agent` section (56), the LiveKit/voice `upsun variable:create` blocks (223-244), the STT/TTS env reference (255-258), the relationship-env note (271), the whole "Voice agent on Upsun" section (295-312), the troubleshooting entry (457-459), and the VOICE-INTEGRATION link (482). |
| `README.md` | 16 hits incl. the intro sentence, the "run the voice agent together" instruction, and the "no voice agent" variant at line 85. |
| `docs/PRD.md` | §3.3 "Voice Interactions (FR-VOICE)" with FR-VOICE-01..04 (102-109), the goal sentence (15), scope bullets (34, 52), and the LiveKit row in the tech-risk table (217). |
| `formsurf/docs/architecture.md` | The Server Actions comment (22), the voice-agent request note (150-156), the whole "Voice integration (at-a-glance)" section (197-214), and the `agents-ui/` + `livekit/` directory-tree entries (224, 230). |
| `formsurf/README.md` | 3 hits. |
| `CLAUDE.md` | The LiveKit entry in the Quick Reference **AI** row, and the `docs/VOICE-INTEGRATION.md` row of the Documentation table. |
| `.github/ISSUE_TEMPLATE/bug_report.yml:55`, `feature_request.yml:42` | The `livekit-service` option in both component dropdowns. |
| `.github/PULL_REQUEST_TEMPLATE.md:7,22` | The workspace-grouping hint and the `pnpm -C livekit-service test` checklist row. |

**Correction (2026-08-31).** Two files were listed here in error and must be left
untouched — both are false positives of a `voice` grep:

- `FEEDBACK.md:323` — the hit sits inside a **completed HCG-044 changelog row**
  ("chat voice-tab description"), recording work already shipped. Editing it would
  falsify a historical record.
- `.claude/commands/new-prd.md:14,252` — "Let the user's **voice** dominate the
  document" / "capture the user's voice and language". That is *voice* as authorial
  tone, unrelated to voice mode.

Historical plan documents under `docs/superpowers/plans/` and
`formsurf/docs/superpowers/plans/` — including
`formsurf/docs/superpowers/plans/2026-04-09-comprehensive-live-test-suite.md` and
`formsurf/docs/superpowers/plans/2026-07-13-multi-step-form-wizard.md`, which still
describe `livekit-service` — are left verbatim for the same reason as `FEEDBACK.md`:
they are archives of already-completed work, and editing them would falsify the
historical record rather than clean it up. They were never in scope; the grep gate
excluded `docs/superpowers/` by construction, not by an unstated choice.

Also never edit `src/forms/*/knowledge/**` — the ingested EU AI Act and Digdir/DIGG
corpus discusses speech and voice on its own terms — and keep every `VoiceOver`
mention in `ACCESSIBILITY.md`, which is the macOS screen reader.

## §8 Verification

Run, in order, and paste real output rather than asserting success:

1. `pnpm -C formsurf typecheck`
2. `pnpm -C formsurf lint:check`
3. `pnpm -C formsurf test`
4. `pnpm test:smoke` (test profile now builds one app image)
5. `pnpm -C formsurf test:e2e:smoke`
6. Manual: load a form page in `sv` and `en`, open the chat composer (one tool button,
   no mic), open the home info dialog (5 tabs), open `/about` (no LiveKit bullet).
   Watch the console for `next-intl` missing-key warnings.

Root `pnpm test:e2e` is **not** run by default — it tears down docker.

## §9 Handoff — outward-facing, not part of this change

1. **Upsun secrets.** `upsun variable:delete` for `LIVEKIT_URL`, `LIVEKIT_API_KEY`,
   `LIVEKIT_API_SECRET`, `ELEVEN_API_KEY`, and `FORMSURF_API_URL` if it existed only
   for the agent. Keep `OPENAI_API_KEY` if OpenAI is still wanted as an alternate
   provider; delete it if voice was its only reason. Confirm Upsun actually reaps the
   removed `livekit-agent` container on the first deploy after this merge.
2. **Vendor accounts.** Revoke the LiveKit Cloud / self-hosted LiveKit keys and the
   ElevenLabs key on the provider side.
3. **Public mirror.** Re-run the sync recipe against `nordisk-fortroendemodell`, then
   update the 7-file patch set and its memory entry — this change rewrites
   `README.md` and all 7 locale files, both of which the patch set covers.
