# Assistant replies: how to demo, and why it was built this way

The assistant's reply used to be written into a `role="log"` token by
token. `role="log"` implies `aria-live="polite"`, so every mutation became
its own utterance and a screen reader read the first syllable of each word
before the next token interrupted it.

Now the transcript announces nothing — it is a labelled `role="group"`
with `aria-busy`, and no live region. A separate off-screen region
announces the finished reply once. Branch `fix/assistant-message-aria`,
commits `7f47dcb`, `440aaf0`, `be2412d`, `3a0fdfb`.

## How to demo it

### With a screen reader — the real test

NVDA is closest to what the audience uses, and its **Speech Viewer**
prints everything it would say as text, so the result is a transcript you
can paste into the ticket instead of "it sounded right". Nothing needs to
be installed on the dev machine.

1. Windows in a VM (`virt-manager` + `qemu-desktop`; Windows 11 Enterprise
   evaluation ISO is free for 90 days), or any Windows machine on the same
   network.
2. In Windows, download the NVDA **portable** build — no install.
3. On the dev machine: `pnpm dev -H 0.0.0.0`.
4. In Windows, open `http://<dev-machine>:3000/sv/form/hcg-self-assessment/form`
   (`10.0.2.2` is the host under QEMU user-mode networking).
5. Start NVDA, then **NVDA menu → Tools → Speech Viewer**.
6. Open the assistant, ask a question, and don't touch anything until the
   reply finishes.

A pass looks like exactly two entries, in this order, with nothing between
them:

```
Assistenten skriver ett svar…
Assistenten sa: <hela svaret, i ett stycke>
```

Any partial words, repeated fragments, or silence after the status line is
a failure.

Then four cases worth demoing, because they are the ones that were
actually broken during development:

| Do this | Expected |
| --- | --- |
| Ask something that fills in a field ("fyll i fältet om vad initiativet handlar om") | The reply is read **first**, then "N förslag redo att granska". Not the other way round. |
| Press the stop button mid-reply | Nothing is read out — a half-written reply is never presented as the answer. |
| Ask a second question the moment the first reply lands | The first reply is still read out; it is not cut off. |
| Browse the transcript with arrow keys after a few messages | Each message announces as "artikel" with a heading, "Du sa" or "Assistenten sa", and is reachable with heading navigation (`h` in NVDA). |

Better than any of the above: forty minutes from someone who uses a screen
reader daily. They also answer the question tooling cannot — whether a
long reply as a single utterance is usable, or whether it needs to be
navigable in chunks.

### Without a screen reader — five minutes, any machine

This shows what the browser hands to assistive tech, one layer below the
DOM. It does not prove how a screen reader speaks it.

1. Start Chrome with `--force-renderer-accessibility`.
2. Open `chrome://accessibility` in a second tab. Confirm the **Screen
   reader** mode box is ticked.
3. Find the form page under "Pages:" and click **Start recording**.
4. In the app tab, ask a question and let the reply finish.
5. Back on `chrome://accessibility`, click **Stop recording** and read the
   event log.

The complete log for one reply should be:

```
STATE-CHANGE:BUSY:TRUE   role=ROLE_PANEL name='Konversation med assistenten'
CHILDREN-CHANGED:ADD index:0  CHILD:(role=ROLE_ARTICLE)
TEXT-INSERT (start=0 length=29  'Assistenten skriver ett svar…')
CHILDREN-CHANGED:ADD index:1  CHILD:(role=ROLE_ARTICLE)
TEXT-INSERT (start=0 length=571 'Assistenten sa: Princip 1 — Sätt mänskliga …')
STATE-CHANGE:BUSY:FALSE  role=ROLE_PANEL name='Konversation med assistenten'
```

The point is the single `TEXT-INSERT` carrying the whole reply. Before this
work there would be one per token. The streaming transcript itself
produces no text events at all.

(No `LIVE-REGION-CHANGED` lines appear on Linux — that event name comes
from Chrome's macOS and Windows recorders. Not a gap.)

## Why not acceptance criteria 1 + 2

> `role="log"` får ett aria-label
> `aria-busy="true"` sätts när svaret börjar strömma och false när meddelandet är komplett

Keeping `role="log"` keeps `aria-live="polite"`, so this approach rests
entirely on `aria-busy` suppressing announcements while the text streams
and releasing them when it clears. That is what the specification says
should happen. Screen readers do not do it:

- **NVDA** ignores a busy live region and then says *nothing* when busy
  clears. The changes are dropped, not queued.
- **VoiceOver** does not register that `aria-busy` was removed —
  [Mozilla bug 1682063](https://bugzilla.mozilla.org/show_bug.cgi?id=1682063),
  still open.
- It appears in no support matrix:
  [a11ysupport.io](https://a11ysupport.io/tech/aria/aria-live_attribute) has
  no data for it, and Adrian Roselli's
  [January 2026 live region testing](https://adrianroselli.com/2026/01/live-region-support.html)
  covers `aria-live="polite"`, `assertive`, `role="alert"`, `<output>` and
  `aria-describedby` — `aria-busy` is not among the features considered
  worth testing.

Built as written, this would most likely have produced the *"vid vissa
tillfällen annonserades ingenting alls"* already in the bug report — every
time rather than sometimes. `aria-busy` is still set and does toggle as the
criterion asks; it is simply not what makes the fix work.

`aria-label` is in place. It sits on a `role="group"`, because the log role
is gone along with its implicit live region.

## Why not acceptance criterion 3

> rendera den strömmande texten i en region med `aria-hidden="true"` och
> exponera det färdiga meddelandet i loggen när det är klart

Two problems.

`aria-hidden` on the streaming text removes it from assistive tech
entirely, not just from the announcements. A screen reader or braille user
who wants to follow along, or read what has arrived so far, cannot — the
reply does not exist for them until it is finished. Our version removes
the *announcing*, not the content: the transcript stays readable the whole
time.

Exposing the finished message "in the log" then depends on a screen reader
announcing content that becomes relevant when `aria-hidden` is removed.
That is the same class of under-supported behaviour as `aria-busy` — it
works in some readers, silently does nothing in others.

## Why a separate region instead

Nothing is announced while the reply streams, and when the turn ends the
finished reply is written — once, whole — into a dedicated off-screen
polite region. Same outcome the story wanted, using only the live-region
behaviour that is universally supported: text inserted into a region that
was already in the DOM.

This is the "live region twin" pattern from Microsoft's
BotFramework-WebChat, the only chat UI surveyed that had solved this. Their
reasoning is public in
[issue #3236](https://github.com/microsoft/BotFramework-WebChat/issues/3236)
and their `docs/ACCESSIBILITY.md`. Notably, their design predates LLM
streaming — it was driven by browser and screen reader live-region bugs —
and needed no change when they added streaming, precisely because the
transcript was never the live region. For contrast, `vercel/ai-elements`,
where our chat components come from, ships bare `role="log"` and contains
no `aria-live` or `aria-busy` anywhere in the repository; `assistant-ui`
and `vercel/ai-chatbot` put no live region over messages at all.

Two things fall out of owning the announcements rather than letting the DOM
drive them:

- **Order can be controlled.** The "N förslag redo att granska" notice used
  to live in its own *assertive* region and fired ~19 ms before the reply
  was announced, cutting it off. Both now queue through the same region,
  and the reply is held ahead of the notice that depends on it.
- **A turn is a turn.** Completion comes from the chat's own finish reason,
  so a reply that calls a tool — which pauses and resumes as several
  requests — is announced once at the end rather than once per step, and a
  stopped reply is not read out as though it were the answer.

The cost: the shipped markup matches neither option in the story. The
`role="log"` is gone, and the finished message is announced somewhere other
than the log. That is the deviation to record on the ticket.
