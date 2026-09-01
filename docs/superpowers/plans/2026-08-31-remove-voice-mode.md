# Remove Voice Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

> **Status:** complete on `chore/remove-voice-mode`, commits `0e83c1a..54c1a9e` (2026-08-31). This is a historical record of how the deletion was sequenced and gated — it is not to be re-executed.

**Goal:** Delete voice mode from FormSurf entirely — ~4,700 LOC across the `livekit-service` worker and the formsurf client, plus the deps, infra, i18n and docs that supported it.

**Architecture:** Unmount before delete. Task 1 stops `chat-widget.tsx` rendering voice, which makes every subsequent deletion provably unreferenced; the remaining tasks peel outward (client modules → deps → i18n → infra → docs). Because this is a removal, there is no new behavior to test-drive: **each task's gate is a grep proving no orphan references survive, followed by typecheck + lint + test.** Six tasks, one commit each, green at every commit.

**Tech Stack:** Next.js 16, TypeScript, Biome, Vitest, pnpm 11, Docker Compose, Upsun, GitHub Actions, next-intl.

**Spec:** [`docs/superpowers/specs/2026-08-31-remove-voice-mode-design.md`](../specs/2026-08-31-remove-voice-mode-design.md)

## Global Constraints

- **Branch:** `chore/remove-voice-mode`. Already created; the spec is committed on it (`20233a8`, `4018f7d`).
- **Package manager: pnpm 11+.** pnpm 10 reports `ERR_PNPM_BROKEN_LOCKFILE` against this repo — that is a version mismatch, not a damaged file. Never use `npm`.
- **Never run root `pnpm test:e2e`** — it tears down docker. Use `pnpm -C formsurf test:e2e:smoke`.
- **Do not add a compensating feature.** No Web Speech API, no dictation, no replacement affordance. Text-only is the end state.
- **Do not restyle surviving UI.** The paperclip button keeps its existing classes; `PromptInputTools` is a flex row and reflows on its own.
- **Three things that look like voice but stay:**
  - `OPENAI_API_KEY` + `@ai-sdk/openai` + `@chroma-core/openai` — OpenAI is a real alternate LLM/embedding provider (`AIOpenAiProvider.ts`, `EmbeddingProvider.ts`). Only its `.env.test.example` *label* is voice-specific.
  - `speech-recognition` in `forms/ai-risk-assessment/schema.ts:82` and its `fields.ai-system-type.options.speech-recognition` label — an AI-system-type option the user picks about their own system.
  - `cmdk` and `src/components/ui/command.tsx` — `ai-elements/prompt-input.tsx` uses them independently of the deleted `mic-selector.tsx`.
- **Leave the dead `loginPage` block** in the 7 locale files alone (mirror patch-set decision).
- **Out of repo scope entirely:** Upsun `variable:delete`, vendor key revocation, public-mirror sync. These are §9 handoffs — do not run them.

## Spec Coverage

Each task implements one section of the spec. If you are executing a single task, read that spec section too.

| Task | Spec section | Deliverable |
| --- | --- | --- |
| 1 | §1 (incl. the orphan-cascade amendment) | `chat-widget.tsx` renders no voice; three props and four orphaned bindings gone |
| 2 | Scope "Deleted outright" (client rows) + §2 | 3,000 LOC of client modules gone; info dialog at 5 tabs; `/about` at 5 processors |
| 3 | §3 + Scope "Dependencies removed" | Four LiveKit packages and the `@agents-ui` registry gone; lockfile pruned |
| 4 | §4 | Five keys × seven locales gone; locale key sets still aligned |
| 5 | §5 + §6 | `livekit-service/` gone; docker, Upsun, CI, env and the two test edits done |
| 6 | §7 | 14 doc files erased; `VOICE-INTEGRATION.md` deleted; the spec left as the sole record |

§8 (Verification) is distributed — every task ends with its own gate, and Task 6 Steps 9-10 are the full-repo pass. §9 (Handoff) is deliberately **not** implemented; see the closing section.

## File Structure

Nothing is created except this plan's commits. Files fall into three buckets:

**Deleted (whole files/directories):**
- `livekit-service/` — entire workspace (Task 5)
- `formsurf/src/components/livekit/` — 2 files (Task 2)
- `formsurf/src/components/agents-ui/` — 8 files (Task 2)
- `formsurf/src/hooks/agents-ui/` — 2 files (Task 2)
- `formsurf/src/hooks/{use-livekit-tools.tsx,use-livekit-message-sync.ts,use-voice-idle-timeout.ts}` (Task 2)
- `formsurf/src/lib/livekit/` — `actions.ts`, then the empty dir (Task 2)
- `formsurf/src/components/ai-elements/mic-selector.tsx` (Task 2)
- `formsurf/src/components/home/assets/voice.jpg` (Task 2)
- `docs/VOICE-INTEGRATION.md` (Task 6)

**Modified surgically:**
- `formsurf/src/components/chat/chat-widget.tsx` — the only file needing judgment (Task 1)
- `formsurf/src/components/home/info-dialog.tsx`, `formsurf/src/app/[locale]/about/page.tsx` (Task 2)
- `formsurf/package.json`, `formsurf/components.json`, `formsurf/pnpm-lock.yaml` (Task 3)
- `formsurf/src/messages/{sv,en,da,no,is,fi,lv}.json` (Task 4)
- `package.json`, `docker-compose.yml`, `.upsun/config.yaml`, `.github/workflows/ci.yml`, `.env.test.example`, `formsurf/.env.development`, `tests/smoke.test.ts`, `formsurf/src/proxy.test.ts` (Task 5)
- 12 doc files (Task 6)

---

### Task 1: Unmount voice mode from the composer

Nothing is deleted yet — this task only stops `chat-widget.tsx` referencing voice, so Task 2's deletions are provably safe. Line numbers are as of `9a6016e`; work top-down so earlier edits don't shift the lines you haven't done yet, or match on the code strings shown below.

**Files:**
- Modify: `formsurf/src/components/chat/chat-widget.tsx`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `ChatInputWithUpload` with an 8-key prop object — `{ conversationId: string, onSubmit: (message: PromptInputMessage, uploadedUrls: Map<string, string>) => void, input: string, setInput: (value: string) => void, status: ReturnType<typeof useFormChat>["status"], stop: ReturnType<typeof useFormChat>["stop"], chatError: string | null, clearChatError: () => void }`. Task 2 relies on `components/livekit/*` having zero importers after this task.

- [x] **Step 1: Establish the baseline — confirm the file currently references voice**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
grep -c -i -E 'voiceMode|LiveKitProvider|VoiceSession|MicIcon' src/components/chat/chat-widget.tsx
```

Expected: `27` (verified against `9a6016e`). If the count differs, the file has moved on — re-read it and match on the code strings below rather than trusting the line numbers.

- [x] **Step 2: Drop `MicIcon` from the lucide import**

At line 3-12, remove the `MicIcon,` line:

```tsx
import {
  AlertCircleIcon,
  CopyIcon,
  PaperclipIcon,
  RefreshCcwIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
```

- [x] **Step 3: Drop `useMemo` from the React import and `useFieldHandlers` entirely**

Line 15 becomes:

```tsx
import { useCallback, useEffect, useRef, useState } from "react";
```

Delete line 65 outright:

```tsx
import { useFieldHandlers } from "@/hooks/use-field-handlers";
```

Both become unused once Step 7 lands. The `useFieldHandlers` **hook itself stays** — `chat-provider.tsx`, `form-content.tsx`, `field-state-devtool.tsx`, `use-field-state.tsx` and `use-suggestion-review.tsx` still use it. Only this file's edge to it goes.

- [x] **Step 4: Delete the two voice imports**

Remove lines 69-70:

```tsx
import { LiveKitProvider } from "../livekit/livekit-provider";
import { VoiceSession } from "../livekit/voice-session";
```

- [x] **Step 5: Remove the three props from `ChatInputWithUpload`**

The destructure (lines 233-245) and its type (lines 246-260) both lose `voiceMode`, `setVoiceMode`, `tVoiceMode`:

```tsx
const ChatInputWithUpload = ({
  conversationId,
  onSubmit,
  input,
  setInput,
  status,
  stop,
  chatError,
  clearChatError,
}: {
  conversationId: string;
  onSubmit: (
    message: PromptInputMessage,
    uploadedUrls: Map<string, string>,
  ) => void;
  input: string;
  setInput: (value: string) => void;
  status: ReturnType<typeof useFormChat>["status"];
  stop: ReturnType<typeof useFormChat>["stop"];
  chatError: string | null;
  clearChatError: () => void;
}) => {
```

- [x] **Step 6: Delete the mic button from the composer footer**

Remove the entire second `PromptInputButton` (lines 434-451), leaving the paperclip alone in `PromptInputTools`:

```tsx
        <PromptInputFooter>
          <PromptInputTools>
            <PromptInputButton
              onClick={() => attachments.openFileDialog()}
              title={t("addAttachment")}
              className="text-digg-brown-50 hover:text-brown-800"
            >
              <PaperclipIcon size={16} />
              <span className="sr-only">{t("addAttachment")}</span>
            </PromptInputButton>
          </PromptInputTools>
```

Do **not** touch `PromptInputSubmit` or add spacing classes.

- [x] **Step 7: Remove the orphaned state and bindings from `ChatWidget`**

Four separate removals in the `ChatWidget` body. Delete lines 475-476:

```tsx
  const tVoiceMode = useTranslations("chat.voiceMode");
  const [voiceMode, setVoiceMode] = useState(false);
```

Drop `setMessages,` from the `useFormChat()` destructure (line 480) — it was referenced only by `<VoiceSession>`. **Keep `messages`**, which has six other uses:

```tsx
  const {
    messages,
    sendMessage,
    stop,
    status,
    regenerate,
    suggestions,
    conversationId,
    chatError,
    clearChatError,
  } = useFormChat();
```

Delete line 489 and the `availableFields` memo at line 494 (with its comment), both of which fed only `<LiveKitProvider>`:

```tsx
  const { getAllFieldIds } = useFieldHandlers();
```

```tsx
  // TODO: This will be a stable ref forever, so i dunno how we handle changes.
  const availableFields = useMemo(() => getAllFieldIds(), [getAllFieldIds]);
```

Delete `handleVoiceDisconnect` (lines 529-534) including its commented-out toast TODO:

```tsx
  const handleVoiceDisconnect = useCallback(() => {
    setVoiceMode(false);
    // TODO: Notify in a toast that the voice session was ended due to inactivity.
    // If using sonner, we could use:
    // toast.info(t("voiceMode.status.idleDisconnected"));
  }, []);
```

- [x] **Step 8: Collapse the composer ternary**

Replace lines 695-725 (the whole `{voiceMode ? (…) : (…)}` expression) with just the text branch:

```tsx
        <div className="w-full">
          <PromptInputProvider>
            <ChatInputWithUpload
              conversationId={conversationId}
              onSubmit={handleSubmit}
              input={input}
              setInput={setInput}
              status={status}
              stop={stop}
              chatError={chatError}
              clearChatError={clearChatError}
            />
          </PromptInputProvider>
        </div>
```

Keep the enclosing `<div className="grid shrink-0 gap-4 …" data-testid="chat-composer">` exactly as it is — including the `pb-[max(0.75rem,env(safe-area-inset-bottom))]` iOS inset, which mobile chat depends on.

- [x] **Step 9: Verify the file is voice-free and nothing is orphaned**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
grep -n -i -E 'voice|livekit|MicIcon|setMessages|availableFields|getAllFieldIds|useMemo|useFieldHandlers' src/components/chat/chat-widget.tsx
```

Expected: **no output.** Any hit means a binding or import survived.

- [x] **Step 10: Verify the app still compiles and passes**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
pnpm typecheck && pnpm lint:check && pnpm test
```

Expected: all three PASS. `typecheck` is the real gate here — it catches any binding removed in Step 7 that was still referenced, and any prop dropped in Step 5 that a caller still passes.

- [x] **Step 11: Commit**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
git add formsurf/src/components/chat/chat-widget.tsx
git commit -m "$(cat <<'EOF'
refactor(chat): unmount voice mode from the composer

Stop rendering LiveKitProvider/VoiceSession and drop the mic toggle. Also
removes the bindings voice was the only consumer of: setMessages,
availableFields, getAllFieldIds/useFieldHandlers, and the useMemo import.
ChatInputWithUpload loses three props.

The voice modules are now unreferenced; they are deleted in the next commit.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Delete the voice client modules

Every target here is now a leaf. The grep in Step 1 is what proves it — run it before deleting anything.

**Files:**
- Delete: `formsurf/src/components/livekit/` (2 files, 277 LOC)
- Delete: `formsurf/src/components/agents-ui/` (8 files, 1,436 LOC)
- Delete: `formsurf/src/hooks/agents-ui/` (2 files, 249 LOC)
- Delete: `formsurf/src/hooks/use-livekit-tools.tsx` (279), `use-livekit-message-sync.ts` (167), `use-voice-idle-timeout.ts` (116)
- Delete: `formsurf/src/lib/livekit/actions.ts` (88) and the then-empty `src/lib/livekit/`
- Delete: `formsurf/src/components/ai-elements/mic-selector.tsx` (368)
- Delete: `formsurf/src/components/home/assets/voice.jpg`
- Modify: `formsurf/src/components/home/info-dialog.tsx`
- Modify: `formsurf/src/app/[locale]/about/page.tsx:79`

**Interfaces:**
- Consumes: Task 1's guarantee that `chat-widget.tsx` no longer imports `components/livekit/*`.
- Produces: no importable surface. `livekit-client`, `@livekit/components-react`, `@livekit/protocol` and `livekit-server-sdk` have zero importers after this task — that is what Task 3 depends on.

- [x] **Step 1: Prove every deletion target is unreferenced from outside itself**

Match on **symbol names**, not import paths — `chat-widget.tsx` imported these relatively (`"../livekit/livekit-provider"`), so a path-based grep passes vacuously and proves nothing:

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
grep -rn -E "LiveKitProvider|VoiceSession|useLiveKitTools|useLiveKitMessageSync|useVoiceIdleTimeout|generateLiveKitToken|MicSelector|Agent(ControlBar|SessionProvider|ChatTranscript|AudioVisualizerBar|TrackControl|TrackToggle|DisconnectButton|ChatIndicator)|agents-ui|livekit/|mic-selector" src tests \
  --include='*.ts' --include='*.tsx' \
  | grep -v '^src/components/livekit/' \
  | grep -v '^src/components/agents-ui/' \
  | grep -v '^src/hooks/agents-ui/' \
  | grep -v '^src/hooks/use-livekit' \
  | grep -v '^src/hooks/use-voice-idle' \
  | grep -v '^src/components/ai-elements/mic-selector.tsx' \
  | grep -v '^src/lib/livekit/'
```

Expected: **exactly one line** —

```
src/proxy.test.ts:181:      it("POST with next-action header (generateLiveKitToken)", async () => {
```

That one is a test *description string*, not an import, and Task 5 Step 8 retargets it. **Anything else means a real importer survived — stop and resolve it before deleting.**

Sanity note: run this same command before starting Task 1 and it returns six lines (the two `chat-widget.tsx` imports, three JSX usages, and the proxy string). If it returns one line now, Task 1 did its job.

- [x] **Step 2: Delete the directories and files**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
git rm -r src/components/livekit src/components/agents-ui src/hooks/agents-ui src/lib/livekit
git rm src/hooks/use-livekit-tools.tsx src/hooks/use-livekit-message-sync.ts src/hooks/use-voice-idle-timeout.ts
git rm src/components/ai-elements/mic-selector.tsx
git rm src/components/home/assets/voice.jpg
```

`mic-selector.tsx` is vendored `ai-elements` scaffolding that **nothing imports even today** — it is dead code independent of voice, and it goes with the rest.

- [x] **Step 3: Remove the voice tab from the info dialog**

In `src/components/home/info-dialog.tsx`, delete the image import at line 24:

```tsx
import voiceImage from "./assets/voice.jpg";
```

Narrow the `TabId` union at line 26 from six ids to five:

```tsx
type TabId = "ask" | "highlight" | "fill-in" | "upload" | "language";
```

And delete the tab object at lines 67-71, so `upload` is followed directly by `language`:

```tsx
  {
    id: "voice",
    labelKey: "tabVoice",
    image: voiceImage,
    titleKey: "voice.title",
    descKey: "voice.description",
  },
```

`tabContent` is data-driven — the tab list and carousel derive from the array, so no layout edit is needed.

- [x] **Step 4: Remove the LiveKit item from the /about processor list**

In `src/app/[locale]/about/page.tsx`, delete line 79 from the "Third-party services" `<ul>`:

```tsx
              <li>{t("sections.thirdParties.items.livekit")}</li>
```

The five siblings stay in order: `aiProvider`, `embeddings`, `chroma`, `rateLimitStore`, `matomo`. The matching locale key is removed in Task 4 — between this task and that one the key is orphaned but unrendered, which is harmless.

- [x] **Step 5: Verify no orphan references anywhere in the app**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
grep -rn -i -E 'livekit|voiceMode|mic-selector|agents-ui' src tests --include='*.ts' --include='*.tsx'
```

Expected: **exactly two lines**, both in `src/proxy.test.ts` —

```
src/proxy.test.ts:181:      it("POST with next-action header (generateLiveKitToken)", async () => {
src/proxy.test.ts:185:            headers: { "next-action": "livekit-token-action" },
```

Those are the test description and header string retargeted by Task 5 Step 8. **Any third line is a miss** — in particular `about/page.tsx:79` appearing here means Step 4 was skipped.

- [x] **Step 6: Verify compile, lint and tests**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
pnpm typecheck && pnpm lint:check && pnpm test
```

Expected: all three PASS.

- [x] **Step 7: Commit**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
git add -A formsurf/src
git commit -m "$(cat <<'EOF'
chore: delete voice mode client modules

Removes components/livekit, components/agents-ui, hooks/agents-ui, the
three voice hooks, the LiveKit token Server Action, the voice.jpg asset,
and the already-unused vendored mic-selector. Drops the voice tab from the
home info dialog and the LiveKit item from the /about processor list.

~3,000 LOC.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Drop the LiveKit dependencies

**Files:**
- Modify: `formsurf/package.json`
- Modify: `formsurf/components.json:22`
- Modify: `formsurf/pnpm-lock.yaml` (regenerated, not hand-edited)

**Interfaces:**
- Consumes: Task 2's guarantee that no source file imports any `livekit*` package.
- Produces: a `formsurf/package.json` with no LiveKit dependency and no `voice` keyword.

- [x] **Step 1: Confirm the packages have no importers left**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
grep -rn -E "from \"(livekit-client|livekit-server-sdk|@livekit/[a-z-]+)\"|require\(\"@?livekit" src scripts tests --include='*.ts' --include='*.tsx' --include='*.mjs'
```

Expected: **no output.**

- [x] **Step 2: Remove the four dependencies and the `voice` keyword**

In `formsurf/package.json`, delete these four `dependencies` lines:

```json
    "@livekit/components-react": "^2.9.24",
    "@livekit/protocol": "^1.50.4",
    "livekit-client": "^2.20.1",
    "livekit-server-sdk": "^2.17.0",
```

`@livekit/protocol` is an explicit dependency nothing ever imported — it goes too. And trim `keywords` from six entries to five by removing `"voice"`:

```json
  "keywords": [
    "formsurf",
    "forms",
    "ai",
    "nextjs",
    "rag",
    "effect-ts"
  ],
```

Leave `cmdk` and `motion` alone — `ai-elements/prompt-input.tsx` needs `cmdk` via `ui/command.tsx`, and four unrelated modules use `motion`.

- [x] **Step 3: Remove the `@agents-ui` shadcn registry**

In `formsurf/components.json`, delete the registry entry at line 22:

```json
    "@agents-ui": "https://livekit.io/ui/r/{name}.json",
```

Watch the trailing comma on the entry above it if `@agents-ui` was last in the object.

- [x] **Step 4: Regenerate the lockfile with pnpm 11**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
pnpm --version   # must be >= 11
pnpm install
```

Expected: install succeeds and `pnpm-lock.yaml` shrinks. If you see `ERR_PNPM_BROKEN_LOCKFILE`, you are on pnpm 10 — upgrade rather than deleting the lockfile.

- [x] **Step 5: Verify the lockfile actually dropped LiveKit**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
grep -c -i 'livekit' pnpm-lock.yaml package.json components.json
```

Expected: `0` for all three files.

- [x] **Step 6: Verify compile, lint and tests against the pruned tree**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
pnpm typecheck && pnpm lint:check && pnpm test
```

Expected: all three PASS. This is the step that catches a package still needed transitively.

- [x] **Step 7: Commit**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
git add formsurf/package.json formsurf/components.json formsurf/pnpm-lock.yaml
git commit -m "$(cat <<'EOF'
chore(deps): drop LiveKit client and server SDKs

Removes @livekit/components-react, @livekit/protocol, livekit-client and
livekit-server-sdk, the voice keyword, and the @agents-ui shadcn registry.
Lockfile regenerated with pnpm 11.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Remove the voice i18n strings

Five removals per file, in all seven locales. **Edit by hand, one file at a time — do not script this.** The values differ per language and a blind transform risks collateral damage in neighbouring keys.

**Files:**
- Modify: `formsurf/src/messages/sv.json`, `en.json`, `da.json`, `no.json`, `is.json`, `fi.json`, `lv.json`

**Interfaces:**
- Consumes: Tasks 1-2 removed every `useTranslations` call and `t()` lookup for these keys.
- Produces: seven locale files with no voice keys. No later task reads them.

- [x] **Step 1: List the exact keys to remove, per file**

The five targets, with line numbers for the six files that share a layout (`sv`, `en`, `da`, `no`, `is`, `fi`) and then for `lv`, which is offset ~15 lines earlier:

| Key | Shape | Line (6 locales) | Line (`lv`) |
| --- | --- | --- | --- |
| `chat.voiceMode` | block (`title`, `ariaLabel`, `busyTitle`) | 68 | 66 |
| `home.info.tabVoice` | string | 240 | 225 |
| `home.info.voice` | block (`title`, `description`) | 258 | 243 |
| `about.sections.thirdParties.items.livekit` | string | 314 | 299 |
| `voiceMode` (top level) | block (incl. `toggleMicrophone`) | 329 | 314 |

Confirm they are all present before starting:

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
for f in src/messages/*.json; do echo -n "$f: "; grep -c -E '"voiceMode"|"tabVoice"|"voice"|"livekit"' "$f"; done
```

Expected: `5` for every one of the seven files.

- [x] **Step 2: Edit each locale file**

For each of the seven files, remove the five keys. Two are whole blocks and two are single lines; watch JSON commas — removing the **last** key in an object means the preceding key loses its trailing comma.

Using `sv.json` as the worked example, `chat.voiceMode` looks like:

```json
    "voiceMode": {
      "title": "Byt till röstläge",
      "ariaLabel": "Röstläge",
      "busyTitle": "Assistenten är upptagen"
    },
```

`home.info.voice`:

```json
      "voice": {
        "title": "Röstläge",
        "description": "…"
      },
```

The two single-line keys:

```json
      "tabVoice": "Röstläge",
```

```json
          "livekit": "Röstläge: om aktiverat används LiveKit och ElevenLabs för realtidsröstsessioner.",
```

And the top-level block, whose exact keys vary slightly by locale — remove the whole object including `toggleMicrophone`:

```json
  "voiceMode": {
    …
    "toggleMicrophone": "Växla mikrofon"
  },
```

**Leave the dead `loginPage` block alone** in all seven files — it is intentionally retained for the public-mirror patch set.

- [x] **Step 3: Verify all seven files are voice-free and still valid JSON**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
for f in src/messages/*.json; do
  node -e "JSON.parse(require('fs').readFileSync('$f','utf8')); console.log('$f OK')"
done
grep -rn -i -E 'voice|livekit|mikrofon|microphone' src/messages/
```

Expected: seven `OK` lines, then **no grep output.** A `SyntaxError` means a comma is wrong.

- [x] **Step 4: Verify the locales are structurally identical to each other**

next-intl resolves keys per locale, so a key removed from six files but not the seventh is a runtime `MISSING_MESSAGE` in one language only. Compare the key sets:

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
node -e "
const fs = require('fs');
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) =>
  v && typeof v === 'object' && !Array.isArray(v) ? flat(v, p + k + '.') : [p + k]);
const base = new Set(flat(JSON.parse(fs.readFileSync('src/messages/sv.json', 'utf8'))));
for (const l of ['en','da','no','is','fi','lv']) {
  const keys = new Set(flat(JSON.parse(fs.readFileSync('src/messages/' + l + '.json', 'utf8'))));
  const extra = [...keys].filter(k => !base.has(k));
  const missing = [...base].filter(k => !keys.has(k));
  const voice = [...keys].filter(k => /voice|livekit/i.test(k));
  console.log(l, '| extra vs sv:', extra.length, '| missing vs sv:', missing.length, '| voice keys:', voice.length);
  if (voice.length) console.log('   !!', voice);
}
"
```

Expected: `voice keys: 0` on every line. Pre-existing `extra`/`missing` counts may be non-zero — this repo's locales are not perfectly aligned — so compare against the same command run on `main` if a number looks surprising; only the `voice keys: 0` assertion is a hard gate.

- [x] **Step 5: Verify tests still pass**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
pnpm typecheck && pnpm lint:check && pnpm test
```

Expected: all three PASS. Biome also formats JSON, so `lint:check` catches indentation drift from the hand edits.

- [x] **Step 6: Commit**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
git add formsurf/src/messages
git commit -m "$(cat <<'EOF'
chore(i18n): remove voice mode strings

Drops chat.voiceMode, home.info.tabVoice, home.info.voice, the LiveKit
third-party item, and the top-level voiceMode block from all 7 locales.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Delete the voice agent workspace and its infrastructure

The largest task by file count, but every edit is mechanical. This is where `livekit-service/` finally goes.

**Files:**
- Delete: `livekit-service/` (entire workspace, ~1,700 LOC)
- Modify: `package.json` (root)
- Modify: `docker-compose.yml`
- Modify: `.upsun/config.yaml`
- Modify: `.github/workflows/ci.yml`
- Modify: `.env.test.example`
- Modify: `formsurf/.env.development`
- Modify: `tests/smoke.test.ts`
- Modify: `formsurf/src/proxy.test.ts:181-188`

**Interfaces:**
- Consumes: nothing — `livekit-service/` was always a separate workspace with its own lockfile, reaching formsurf only over HTTP.
- Produces: a single-workspace repo. Root scripts reference only `formsurf`.

- [x] **Step 1: Delete the workspace**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
git rm -r livekit-service
```

That removes 5 src modules, 5 test modules, `Dockerfile`, `.dockerignore`, `biome.json`, `tsconfig.json`, `package.json`, its own `pnpm-lock.yaml` + `pnpm-workspace.yaml`, `LICENSE`, `README.md`, `.env*` and `.environment`. It never appeared in a root workspace file (there is no root `pnpm-workspace.yaml`), so nothing else needs updating for the install to work.

- [x] **Step 2: Clean the root `package.json`**

`dev` drops to two commands; `dev:livekit`, and the `livekit-service` halves of `lint`, `install:all` and `typecheck` go; `lint-staged` loses a glob; `keywords` loses `livekit`:

```json
  "keywords": [
    "formsurf",
    "forms",
    "ai",
    "nextjs",
    "rag",
    "effect-ts"
  ],
  "scripts": {
    "prepare": "husky",
    "dev": "concurrently \"pnpm -C formsurf dev\" \"pnpm -C formsurf ai-devtools\"",
    "dev:formsurf": "pnpm -C formsurf dev",
    "lint": "pnpm -C formsurf lint",
    "install:all": "pnpm -C formsurf install",
    "typecheck": "pnpm -C formsurf typecheck",
    "test:services:up": "docker compose --profile test up -d --wait --build",
    "test:services:down": "docker compose --profile test down",
    "test:smoke": "pnpm test:services:up && node --test tests/smoke.test.ts; EXIT=$?; pnpm test:services:down; exit $EXIT",
    "test:smoke:run": "node --test tests/smoke.test.ts",
    "test:e2e": "pnpm test:services:up && PLAYWRIGHT_BASE_URL=http://localhost:3100 pnpm -C formsurf test:e2e; EXIT=$?; pnpm test:services:down; exit $EXIT"
  },
```

And in `lint-staged`, delete the `livekit-service/**` line, leaving:

```json
  "lint-staged": {
    "formsurf/**/*.{js,jsx,ts,tsx,json,jsonc}": "pnpm -C formsurf lint"
  },
```

- [x] **Step 3: Clean `docker-compose.yml`**

Three deletions and a comment rewrite.

Delete the whole `livekit` service block (the `# ===` header through its `start_period: 10s`) — ports 7880/7881/7882, `LIVEKIT_KEYS`, healthcheck and the local-dev-credentials warning comment.

Delete the whole `agent-test` service block (its `# Voice Agent —` comment through `condition: service_healthy` for `formsurf-test`).

From `formsurf-test`, delete these three env lines:

```yaml
      - LIVEKIT_URL=ws://livekit:7880
      - LIVEKIT_API_KEY=devkey
      - LIVEKIT_API_SECRET=secret
```

and this `depends_on` entry:

```yaml
      livekit:
        condition: service_healthy
```

In the header comment block, delete the `docker compose up livekit` usage line and the entire `# LiveKit (local dev):` credentials paragraph, and reword the test-stack line so it no longer promises a voice agent:

```yaml
# Integration test stack (formsurf + backing services), gated behind the
# `test` profile so it never starts during normal dev use:
```

Also fix the line that reads "The test app containers REUSE the dev chroma/valkey/livekit containers" → `chroma/valkey`.

- [x] **Step 4: Clean `.upsun/config.yaml`**

Delete line 6 from the header comment:

```yaml
# - livekit-agent: Voice AI agent (livekit-service/)
```

Then delete the entire `livekit-agent` app — lines 175-213, i.e. the `# ====` banner through `LOG_LEVEL: debug` and its trailing blank line. Keep the blank line at 174 as the separator before the Jaeger banner. Removing this frees a `HIGH_MEMORY` container allocation.

Verify the file is still valid YAML:

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
node -e "
const fs=require('fs');
const t=fs.readFileSync('.upsun/config.yaml','utf8');
if (/livekit/i.test(t)) { console.error('FAIL: livekit still present'); process.exit(1); }
console.log('no livekit refs; apps:', [...t.matchAll(/^  ([a-z][a-z0-9-]*):/gm)].map(m=>m[1]).join(', '));
"
```

Expected: no livekit refs, and the app list shows `frontend`, `chroma`, `jaeger` (plus any top-level keys) — **not** `livekit-agent`.

- [x] **Step 5: Clean `.github/workflows/ci.yml`**

Three deletions, bottom-up so the line numbers hold:

1. Delete lines 85-119 — the whole `livekit-service:` job through the end of the file (`- name: Test` / `run: pnpm test`). Nothing `needs:` it, so no gate job breaks.
2. Delete lines 35-36 — the path filter:

```yaml
            livekit:
              - 'livekit-service/**'
```

3. Delete line 23 — the `changes` job output:

```yaml
      livekit: ${{ steps.filter.outputs.livekit }}
```

- [x] **Step 6: Clean the env files**

In `.env.test.example`, delete the ElevenLabs entry entirely and **relabel** the OpenAI one — OpenAI is still a real alternate provider, so the key stays with an honest comment:

```
# Required — Mistral AI (LLM + embeddings + moderation)
MISTRAL_API_KEY=

# Optional — OpenAI, only if AI_PROVIDER/embeddings are switched away from Mistral
OPENAI_API_KEY=
```

Also fix the header comment that says the test stack reuses the dev `chroma/valkey/livekit` containers → `chroma/valkey`.

In `formsurf/.env.development`, delete the three LiveKit lines:

```
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
LIVEKIT_URL=ws://localhost:7880
```

No other env file in the repo mentions LiveKit or ElevenLabs — verified across all 12.

- [x] **Step 7: Remove the LiveKit smoke assertion**

In `tests/smoke.test.ts`, delete the constant at line 23:

```ts
const LIVEKIT_URL = process.env.LIVEKIT_URL ?? "http://localhost:7880";
```

and the test case at lines 53-55:

```ts
  it("LiveKit server is reachable", { timeout: 5_000 }, async () => {
    const res = await fetch(LIVEKIT_URL);
    assert.ok(res.status < 500, `LiveKit returned ${String(res.status)}`);
  });
```

- [x] **Step 8: Retarget the proxy test case — do not delete it**

`formsurf/src/proxy.test.ts:181-188` is named after `generateLiveKitToken` but actually tests **proxy** behavior: it sits beside a `submitAndAnalyze` case and exists to show that *any* action id gets a 401 when unauthenticated, not just one. Losing it would lose real coverage, so point it at a surviving action (`uploadFile`, from `src/app/actions/upload.ts`):

```ts
      it("POST with next-action header (uploadFile)", async () => {
        const res = await proxy(
          createRequest("/en/form/hcg", {
            method: "POST",
            headers: { "next-action": "upload-action" },
          }),
        );
        expect(res.status).toBe(401);
      });
```

- [x] **Step 9: Verify the whole repo is voice-free**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
grep -ril -E 'livekit|eleven_api|voicemode' \
  --include='*.ts' --include='*.tsx' --include='*.json' --include='*.yaml' --include='*.yml' \
  --include='*.mjs' --include='*.js' --include='*.sh' --include='.env*' --include='Dockerfile*' . \
  | grep -v node_modules | grep -v '\.next/' | grep -v '^\./\.git/' | grep -v '^\./docs/' | grep -v '\.plans/'
```

Expected: **exactly two lines** —

```
./.github/ISSUE_TEMPLATE/feature_request.yml
./.github/ISSUE_TEMPLATE/bug_report.yml
```

Those two carry a `- livekit-service` dropdown option and are Task 6's (they are `.yml`, so unlike the other doc files they are not filtered out by the `--include` list). **Anything else is a miss.** Note that `*.md` is deliberately absent from `--include`, so the doc files Task 6 handles do not appear here.

- [x] **Step 10: Verify formsurf still builds and both test suites pass**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
pnpm typecheck && pnpm lint:check && pnpm test
```

Expected: all three PASS, including the retargeted `proxy.test.ts` case.

- [x] **Step 11: Verify the docker test stack still comes up with one app instead of two**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
docker compose config --quiet && echo "compose config valid"
docker compose --profile test config --services
```

Expected: `compose config valid`, and the service list contains `formsurf-test` but **neither** `livekit` **nor** `agent-test`.

Those two assertions are the ones that actually prove the services are gone, and they need no secrets.

The end-to-end smoke run is **conditional**. `docker-compose.yml` declares `.env.test` as `required: true`, and this repo has only `.env.test.example` at the root — no `.env.test`. Do **not** create one: it needs a live `MISTRAL_API_KEY`, and you must never fabricate a secret.

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
if [ -f .env.test ]; then pnpm test:smoke; else echo "SKIPPED: no root .env.test (requires a live MISTRAL_API_KEY)"; fi
```

Expected: either PASS with no LiveKit case in the output, or the `SKIPPED` line. **If it skips, say so explicitly in your report** — it is a real gap in verification, not a pass.

- [x] **Step 12: Commit**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
# Explicit paths, NOT `git add -A` — an untracked client document
# ("Pasnovertejuma veidlapa.docx") sits at the repo root and must never be committed.
git add -u livekit-service
git add package.json docker-compose.yml .upsun/config.yaml .env.test.example \
        .github/workflows/ci.yml formsurf/.env.development tests/smoke.test.ts \
        formsurf/src/proxy.test.ts
git status --short   # confirm the .docx is still listed as untracked (??), not staged
git commit -m "$(cat <<'EOF'
chore: delete the voice agent workspace and its infra

Removes livekit-service/ entirely (~1,700 LOC), the livekit and agent-test
docker services, the livekit-agent Upsun app (freeing a HIGH_MEMORY
container), the livekit-service CI job and path filter, the LIVEKIT_* and
ELEVEN_API_KEY env entries, and the LiveKit smoke assertion. Root scripts
now reference only formsurf.

OPENAI_API_KEY is kept and relabelled — OpenAI remains an alternate LLM and
embedding provider. The proxy.test.ts server-action case is retargeted at
uploadFile rather than deleted; it tests proxy 401 behaviour, not voice.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Remove voice from the documentation

Erase, per the spec's decision: living docs read as though voice was never in scope. The spec at `docs/superpowers/specs/2026-08-31-remove-voice-mode-design.md` is the **only** record and stays exactly as it is.

**Files:**
- Delete: `docs/VOICE-INTEGRATION.md`
- Modify: `docs/ACCESSIBILITY.md`, `docs/ARCHITECTURE.md`, `docs/deploy/upsun.md`, `docs/PRD.md`, `README.md`, `formsurf/README.md`, `formsurf/docs/architecture.md`, `CLAUDE.md`
- Modify: `.github/ISSUE_TEMPLATE/bug_report.yml:55`, `.github/ISSUE_TEMPLATE/feature_request.yml:42`, `.github/PULL_REQUEST_TEMPLATE.md:7,22`
- Modify: **`NOTICE`** and **`.github/CODEOWNERS`** — added mid-execution (2026-08-31) after the Task 5 review found them. Both are **extensionless**, so every `--include`-filtered grep in this plan was structurally blind to them. See Step 6b.
- **DO NOT TOUCH** (false positives — the spec's §7 table listed these in error, corrected 2026-08-31):
  - `FEEDBACK.md:323` — the only hit is inside a completed **HCG-044 changelog row** ("chat voice-tab description"). It is a historical record of work already shipped; rewriting it would falsify the changelog. Leave it verbatim.
  - `.claude/commands/new-prd.md:14,252` — "Let the user's **voice** dominate the document" / "capture the user's voice and language". That is *voice* as authorial tone. Nothing to do with voice mode.

**Interfaces:**
- Consumes: nothing.
- Produces: nothing. Terminal task.

- [x] **Step 1: Delete the voice integration doc**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
git rm docs/VOICE-INTEGRATION.md
```

Then remove the two links that pointed at it: `docs/ARCHITECTURE.md:7` and `docs/deploy/upsun.md:482`.

- [x] **Step 2: Rewrite `docs/ACCESSIBILITY.md` — the one needing judgment**

22 hits. Removals:

- Line 3 — the framing sentence "**Target:** WCAG 2.1 Level AA. Voice and chat are additive — every form…". Keep the WCAG target, drop the voice clause.
- Lines 48-49 — two rows of the keyboard table ("Voice mode | Activate mic toggle", "Voice mode | `Esc`").
- Lines 89-93 — step 6 of the **macOS/VoiceOver** walkthrough (the VoiceOver-vs-agent audio conflict). Renumber any following steps.
- Lines 111-113 — step 6 of the **NVDA** walkthrough. Renumber following steps.
- Lines 166-182 — the entire `## Voice mode accessibility` section.
- Line 200 — the review-checklist mention of "the drawer and the voice session" → just the drawer.

**Make no compensating claim.** The doc already stated voice was never the only path to anything, so removing it is not a WCAG regression and nothing needs to be added in its place. Do not invent a new accessibility statement.

Note the surviving `VoiceOver` mentions are the **macOS screen reader** and must stay — lines 63, 65 and the section heading are not voice mode.

- [x] **Step 3: Rewrite `docs/ARCHITECTURE.md`**

29 hits:

- Line 7 — the VOICE-INTEGRATION link (done in Step 1).
- Lines 15-16, 25-27, 33 — the mermaid diagram's `Voice` and `LiveKit` nodes and their edges (`User -- WebRTC mic / speaker -->`, `LiveKit -- audio frames -->`, `Voice -- HTTP POST /api/chat -->`, `Voice -- STT / TTS -->`).
- Lines 37-38 — the counts. **"two apps … and five backing services (ChromaDB, Valkey, Tika, LiveKit, Jaeger)" becomes one app and four backing services.** Get this arithmetic right.
- Lines 45-52 — the `livekit-service` row and the `livekit` backing-service row of the workspace table; and in the `formsurf` row's dependency list, drop `LiveKit (token mint)`. Delete the "The voice agent never speaks to ChromaDB or Valkey directly…" paragraph.
- Lines 121-131 — the entire `## Voice mode` section.
- Lines 145-147 — the `livekit-agent` bullet in the Upsun app list.
- Line 156 — the docker-compose service list: drop `LiveKit (--dev)`.
- Lines 191-201 — the logging paragraph's voice-agent sentences (pino via `@livekit/agents`, the `[VoiceProxy]` prefix note, and "the voice agent" in the unhandled-rejection list).

- [x] **Step 4: Rewrite `docs/deploy/upsun.md`**

24 hits:

- Line 13 — the `livekit-agent` bullet in the app list.
- Line 56 — the whole `### livekit-agent (Node.js, worker)` section.
- Lines 223-244 — the `# === LiveKit connection ===` `upsun variable:create` block, the `# Voice pipeline (livekit-agent only)` block with `ELEVEN_API_KEY`, and the `# === Voice agent → frontend wiring ===` block with `FORMSURF_API_URL`.
- Lines 255-258 — the `STT_BASE_URL`/`STT_MODEL`/`TTS_MODEL`/`TTS_VOICE_ID` reference and the link to the now-deleted `livekit-service/.env.example`.
- Line 271 — the relationship-env sentence's "the voice agent reaches the frontend through the…" clause.
- Lines 295-312 — the entire `## Voice agent on Upsun` section.
- Lines 457-459 — the "Voice agent loops without producing audio" troubleshooting entry.
- Line 482 — the VOICE-INTEGRATION link (done in Step 1).

- [x] **Step 5: Rewrite `docs/PRD.md`**

- Line 15 — drop "voice interactions" from the goal sentence.
- Line 34 — "Supports voice-based form filling via LiveKit" bullet.
- Line 52 — "Voice input option for accessibility/convenience" bullet.
- Lines 102-109 — the whole `### 3.3 Voice Interactions (FR-VOICE)` section including FR-VOICE-01 through FR-VOICE-04. Renumber later sections if they are numbered sequentially.
- Line 217 — the `| LiveKit | Voice | Medium (integration complexity) |` row of the tech-risk table.

- [x] **Step 6: Rewrite the remaining docs**

`README.md` (16 hits): the intro sentence's "voice mode", the setup instruction about running "the voice agent together", and the line-85 note "If you only want the app (no voice agent, no devtools)" — which now describes the default, so reword rather than just deleting.

`formsurf/docs/architecture.md`: line 22 (the Server Actions comment "e.g. LiveKit token generation" — pick a surviving example or drop the parenthetical), lines 150-156 (the "or the voice agent" note and the mermaid participant `Client as Browser / voice agent`), lines 197-214 (the whole `## Voice integration (at-a-glance)` section), and the `agents-ui/` and `livekit/` entries in the directory tree at lines 224 and 230.

`formsurf/README.md` — three hits, all straightforward: line 4 ("guidance, voice mode, and a RAG-backed knowledge layer"), line 10 ("the voice agent together"), and line 85 ("If you only want the app (no voice agent, no devtools)") which now describes the default, so reword rather than delete.

Do **not** edit `FEEDBACK.md` or `.claude/commands/new-prd.md` — see the false-positive note in this task's **Files** block.

`CLAUDE.md`: drop `LiveKit (voice)` from the **AI** row of the Quick Reference table, and the `docs/VOICE-INTEGRATION.md` row from the Documentation table.

`.github/ISSUE_TEMPLATE/bug_report.yml:55` and `feature_request.yml:42`: remove the `- livekit-service` option from both component dropdowns.

`.github/PULL_REQUEST_TEMPLATE.md`: line 7 — the grouping hint "(formsurf / livekit-service / repo-root)" → "(formsurf / repo-root)"; line 22 — delete the `pnpm -C livekit-service test` checklist row.

- [x] **Step 6b: `NOTICE` and `.github/CODEOWNERS` — the two extensionless files**

**`NOTICE` is a legal attribution file. Read all 22 lines before editing.** Its *entire* attribution body exists only for LiveKit: lines 9-15 attribute Apache-2.0 code derived from LiveKit Agents in `livekit-service/src/tts-transforms.ts` (deleted in Task 5), and lines 19-22 note the LiveKit SDKs as runtime property of LiveKit Inc.

Both obligations attached to code this branch no longer contains or ships, so both blocks come out — along with the two `-----` separators and the now-dangling `Notable attributions:` enumeration. Do not invent replacement attributions for other dependencies; that is a separate audit, not this task. The file must remain (it is a companion to `LICENSE`), reduced to:

```
FormSurf
Copyright 2026 Digitalist Open Tech AB and contributors

This product includes software developed by third parties under
permissive open-source licenses.
```

**`.github/CODEOWNERS`** line 6 — drop the middle clause only, leaving the rest of the sentence and the whole DRAFT preamble intact:

```
# formsurf/ workspace, governance docs,
```

- [x] **Step 7: Verify no voice references survive anywhere in the repo**

Match on bare `voice`, not just `livekit` — a narrower pattern misses phrases like "the voice agent" and "voice mode" spelled without either keyword. The exclusions below are all legitimate survivors, each verified 2026-08-31:

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
# NO --include filters: NOTICE and .github/CODEOWNERS are extensionless, and an
# --include list is structurally blind to them. This is how they were missed until
# the Task 5 review caught them.
grep -rin -E '\bvoice|livekit|elevenlabs|eleven_api|röstläge' . \
  | grep -v node_modules | grep -v '\.next/' | grep -v '^\./\.git/' \
  | grep -v '\.superpowers/' | grep -v 'pnpm-lock' | grep -v 'test-results/' \
  | grep -v -i 'voiceover' \
  | grep -v '/knowledge/' \
  | grep -v 'docs/superpowers/' | grep -v '\.plans/' \
  | grep -v '^\./FEEDBACK.md' \
  | grep -v '^\./\.claude/commands/new-prd.md' \
  | grep -v 'tests/evals/\.output/' \
  | grep -v 'speech-recognition'
```

Expected: **no output.**

Why each exclusion is there — do not widen the grep by removing them:

| Exclusion | Reason |
| --- | --- |
| `voiceover` | The macOS **screen reader**. Must survive in `docs/ACCESSIBILITY.md`. |
| `/knowledge/` | RAG corpus — the EU AI Act text and the Digdir/DIGG documents mention speech and voice in their own right. Never edit ingested knowledge. |
| `docs/superpowers/`, `.plans/` | The spec and this plan are the deliberate record. Also catches the older specs and `formsurf/docs/superpowers/plans/`. |
| `FEEDBACK.md` | HCG-044 changelog row — historical, see the Files block. |
| `.claude/commands/new-prd.md` | "the user's voice" = authorial tone. |
| `tests/evals/.output/` | Generated eval output, gitignored. |
| `speech-recognition` | The `ai-risk-assessment` AI-system-type option, which stays per Global Constraints. |

Then confirm nothing links to the deleted doc:

```bash
grep -rn 'VOICE-INTEGRATION' . --include='*.md' | grep -v node_modules | grep -v 'docs/superpowers/'
```

Expected: **no output.**

- [x] **Step 8: Sanity-check the surviving screen-reader references**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
grep -rn 'VoiceOver' docs/ACCESSIBILITY.md
```

Expected: **several hits, all about the macOS screen reader** (`Cmd+F5`, the `### macOS — VoiceOver` heading, the JAWS-coverage note). These are correct and must survive — if this returns nothing, Step 2 over-deleted.

- [x] **Step 9: Final full verification**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
pnpm typecheck && pnpm lint:check && pnpm test && pnpm test:e2e:smoke
```

Expected: all four PASS. Do **not** run root `pnpm test:e2e` — it tears down docker.

- [x] **Step 10: Prove the app builds and real page loads still work**

A production build catches anything the unit suite cannot — a missing module, a broken import graph, a server-component error on the pages that lost markup:

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms/formsurf
pnpm build
```

Expected: build succeeds. Report any `next-intl` `MISSING_MESSAGE` warning in the output even if the build passes — that means Task 4 removed a key still being read.

Do **not** try to drive a browser or start `pnpm dev` and eyeball it. The three visual confirmations below are the user's to make, and they are reported as a residual rather than claimed as done:

1. A form page's chat composer shows **one** tool button (paperclip), no mic.
2. The home info dialog shows **5** tabs, no "Röstläge"/"Voice Mode".
3. `/about` → Third-party services lists **5** items, no LiveKit/ElevenLabs.

- [x] **Step 11: Commit**

```bash
cd /Users/vilgotstjarnborg/Documents/Digitalist/digg-ai-forms
# Explicit paths, NOT `git add -A` — see the note in Task 5 Step 12.
git add -u docs
git add docs/ACCESSIBILITY.md docs/ARCHITECTURE.md docs/deploy/upsun.md docs/PRD.md \
        README.md formsurf/README.md formsurf/docs/architecture.md CLAUDE.md \
        .github/ISSUE_TEMPLATE/bug_report.yml .github/ISSUE_TEMPLATE/feature_request.yml \
        .github/PULL_REQUEST_TEMPLATE.md NOTICE .github/CODEOWNERS
git status --short   # confirm the .docx is still untracked (??), not staged
git commit -m "$(cat <<'EOF'
docs: remove voice mode

Deletes docs/VOICE-INTEGRATION.md and erases voice from ACCESSIBILITY,
ARCHITECTURE, PRD, deploy/upsun, both READMEs, formsurf/docs/architecture,
CLAUDE.md, FEEDBACK.md, the issue/PR templates and new-prd.

The dated spec at docs/superpowers/specs/2026-08-31-remove-voice-mode-design.md
is the only remaining record, by design.

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Post-plan handoff (do NOT run — §9 of the spec)

These are outward-facing and one-way. Report them to the user; do not execute them:

1. `upsun variable:delete` for `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `ELEVEN_API_KEY`, and `FORMSURF_API_URL` if it existed only for the agent. Keep `OPENAI_API_KEY` if OpenAI is still wanted as an alternate provider. Confirm Upsun reaps the removed `livekit-agent` container on the first deploy after merge.
2. Revoke the LiveKit (Cloud or self-hosted) and ElevenLabs keys on the vendor side.
3. Re-run the public-mirror sync against `nordisk-fortroendemodell` and update the 7-file patch set and its memory entry — this change rewrites `README.md` and all 7 locale files, both of which the patch set covers.
