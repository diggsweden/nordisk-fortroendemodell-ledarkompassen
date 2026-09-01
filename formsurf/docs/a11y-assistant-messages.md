# Assistant replies: how to demo, and what we are betting on

The assistant's reply is written into a `role="log"` token by token.
`role="log"` implies `aria-live="polite"`, so every mutation became its own
utterance and a screen reader read the first syllable of each word before
the next token interrupted it — 172 mutations over 8 seconds in the
original report, and intermittently nothing at all.

## What shipped

The story's first two acceptance criteria, as written:

```tsx
<Conversation
  aria-atomic="false"
  aria-busy={isStreaming}
  aria-label={t("conversation.ariaLabel")}
>
```

`role="log"` comes from the ai-elements component. `aria-atomic="false"`
is the default but explicit, because an atomic region would re-read the
whole conversation on every update. `aria-busy` is the load-bearing part:
it is set while the reply streams and cleared when the turn is complete,
and the intent is that a screen reader holds the updates and speaks them
as one unit when it clears.

Two supporting pieces:

- **The wait is announced from outside the log.** The "Tänker …" indicator
  lives inside the transcript, so while `aria-busy` is true its arrival is
  held back along with everything else — and by the time busy clears, the
  indicator is gone. It would never be spoken. A small `aria-live="polite"`
  paragraph outside the transcript carries that label instead, so the user
  hears something between sending the question and getting the reply. The
  indicator's animated dots are `aria-hidden`; the label is the text
  alternative, which follows Gerard K. Cohen's advice to put loading status
  on the indicator rather than pushing it through the transcript's own live
  region.
- **Messages are navigable.** Each carries a visually hidden `h3` naming
  the speaker and sits in an `<article>`, so a user who misses an
  announcement can find the reply with heading navigation. Markdown
  headings inside a reply render as `h4`/`h5` so they nest under it, which
  also fixed a pre-existing outline break: any reply containing `#` emitted
  a real `h1` inside a drawer whose own heading is an `h2`.

## The bet, stated plainly

`aria-busy` is optional. Verbatim from the ARIA editor's draft, assistive
technologies "**could** wait until the modifications are complete"; they
"**can** ignore changes […] and then process all changes made during the
busy period as a single, atomic update when `aria-busy` becomes false";
authors "**MAY** set `aria-busy` to true while the changes are being
made". A screen reader that ignores it is conformant, and one that honours
it today is not obliged to keep doing so.

What the vendors' own trackers say:

| Where | State |
| ----- | ----- |
| JAWS | [Vispero standards-support #257](https://github.com/FreedomScientific/standards-support/issues/257), "aria-busy does not work in live region": filed 2019, tracked internally as ADO 68617, closed as fixed **2026-07-08** in JAWS 2026.2606.132. Broken for seven years, fixed weeks ago — the installed base will lag, and JAWS upgrades are procurement events. |
| NVDA | [nvaccess/nvda #2640](https://github.com/nvaccess/nvda/issues/2640), `aria-atomic` and `aria-busy` support for Firefox: closed as completed in 2015. Nothing open about it since. |
| Firefox | [Mozilla 1682985](https://bugzilla.mozilla.org/show_bug.cgi?id=1682985), `AXElementBusy` / `AXElementBusyChanged` on macOS: RESOLVED FIXED in Firefox 86. Its parent [1682063](https://bugzilla.mozilla.org/show_bug.cgi?id=1682063) is still UNCONFIRMED but was superseded by that fix — not current evidence. |
| Chrome | Exposes `aria-busy` to the platform correctly; observed directly as `STATE-CHANGE:BUSY:TRUE` / `:FALSE` in a recorded event log. |

Current screen reader *behaviour* is disputed. Cohen's
[aria-busy is not your friend](https://gerardkcohen.me/writing/2025/aria-busy-not-your-friend.html)
(2025) reports one person's testing: NVDA with Firefox 143 announced
nothing when busy cleared, JAWS with Chrome 140 ignored the attribute
entirely, iOS VoiceOver and TalkBack broke the region, and only VoiceOver
with Safari on macOS behaved as specified. Against that, Steve Faulkner on
Vispero #257 in January 2024: JAWS 2024 "does not work as expected, works
as expected with **NVDA**". One of them is wrong about NVDA, and neither
is something we have verified ourselves.

The one support matrix that exists is
[a11ysupport.io's aria-busy page](https://a11ysupport.io/tech/aria/aria-busy_attribute),
and it reports **MUST: partial (14/22)**:

| Screen reader | Result |
| ------------- | ------ |
| JAWS (Chrome, Edge, Firefox) | supported |
| NVDA (Chrome, Edge, Firefox) | none |
| Narrator, Orca, TalkBack | none |
| VoiceOver iOS, VoiceOver macOS | none |

"none" there means only the expectations for a feature *not* being exposed
passed, which the site reads as no support at all. Read the dates before
leaning on it, though: the underlying test data
(`data/tests/tech/aria/aria-busy.json`) is from 2019-09-04 to 2021-07-15,
on JAWS 2020/2021, NVDA 2020.4/2021.1, VoiceOver macOS 11.2.2, iOS 14.4,
TalkBack 9.1 and Orca 3.38. The page itself warns that failing results may
be out of date.

So all three sources point the same general way — most readers do not
honour `aria-busy` — while contradicting each other on specifics:

| | a11ysupport (2020–21) | Cohen (2025) |
| --- | --- | --- |
| JAWS | supported | ignores the attribute |
| NVDA | none | holds, then drops the flush |
| VoiceOver macOS | none | works as specified |

The reader a11ysupport lists as supported is the one Vispero's own tracker
says was broken until July 2026. The public
[aria-at](https://github.com/w3c-cg/aria-at) project has no coverage that
would settle it.

So the screen reader test below is not a formality. It is the only thing
standing between this implementation and shipping the original bug back.

## How to demo it

### With a screen reader — the actual test

NVDA is closest to what this audience uses, and its **Speech Viewer**
prints everything it would say as text, so the result is a transcript for
the ticket rather than "it sounded right".

1. Windows in a VM (`virt-manager` + `qemu-desktop`; the Windows 11
   Enterprise evaluation ISO is free for 90 days), or any Windows machine
   on the same network.
2. In Windows, download the NVDA **portable** build — no install needed.
3. On the dev machine: `pnpm dev -H 0.0.0.0`.
4. In Windows, open
   `http://<dev-machine>:3000/sv/form/hcg-self-assessment/form`
   (`10.0.2.2` is the host under QEMU user-mode networking).
5. Start NVDA, then **NVDA menu → Tools → Speech Viewer**.
6. Ask a question and don't touch anything until the reply finishes.

**A pass:** "Tänker" while waiting, then the reply spoken once as
continuous prose after it completes.

**The two failures the vendor history predicts:**

- Partial words, or text read repeatedly as it streams — the reader is
  ignoring `aria-busy`. This is the original bug, unchanged.
- Silence: the reply is never spoken at all — the reader honoured the hold
  and then dropped the updates instead of speaking them when busy cleared.
  ("Tänker" will still be announced, since that region sits outside the
  transcript; the missing part is the reply itself.)

Either failure means this approach cannot work on that reader. See the
fallback below.

Then four cases worth checking:

| Do this | Expected |
| --- | --- |
| Ask something that fills in a field | The reply and the "N förslag redo att granska" notice are both spoken and do not talk over each other |
| Press stop mid-reply | No half-written reply is presented as the answer |
| Ask a second question the moment a reply lands | The second reply is announced too |
| Arrow through the transcript | Each message announces as an article with a heading, "Du sa" or "Assistenten sa", and `h` jumps between them |

Repeat with JAWS if available, recording the version — anything before
2026.2606 is expected to fail the first way. iOS VoiceOver and TalkBack are
worth a pass if the service is used on mobile.

Better than any of this: forty minutes from someone who uses a screen
reader daily.

### Without a screen reader

`chrome://accessibility` with `--force-renderer-accessibility` records
platform events per page: start recording on the form page, ask a question,
stop, and read the log. Expect `STATE-CHANGE:BUSY:TRUE`, the streamed text
arriving as many `TEXT-INSERT` events, and `STATE-CHANGE:BUSY:FALSE`.

That confirms the browser exposes everything correctly. It cannot tell you
what a screen reader does with it — collapsing those inserts into one
utterance is entirely the reader's choice, which is the whole question. A
clean event log is not a pass.

## If the screen reader test fails

An alternative implementation exists in this repository's history: the
transcript is not a live region at all, and a separate off-screen region
announces the finished reply once — the "live region twin" split from
Microsoft's BotFramework-WebChat
([issue #3236](https://github.com/microsoft/BotFramework-WebChat/issues/3236),
and their `docs/ACCESSIBILITY.md`). It relies only on live-region behaviour
that is universally supported: text inserted into a region already present
in the DOM. Recorded at the accessibility-API layer, the reply arrived as a
single 571-character `TEXT-INSERT` instead of one per token.

It is not shipped because it satisfies neither of the story's accepted
options, and it carries a real cost: what gets announced is an inert copy,
so links in a reply are not actionable from the announcement — you hear it,
then navigate to the message to use them.

To bring it back, revert the commit that removed it. It included a shared
announcement queue, a per-turn hold so a notice caused by a reply is spoken
after it, turn-end detection from the chat's `finishReason` rather than a
timer, and the reply rendered through Streamdown so the spoken text matched
the screen. Worth reading before rebuilding any of it by hand.
