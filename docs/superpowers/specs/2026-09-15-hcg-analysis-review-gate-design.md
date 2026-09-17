# HCG analysis: generate → review → fix

**Date:** 2026-09-15
**Status:** implemented on `feat/hcg-analysis-tone` (PR #21), replacing the
lexical grounding matcher that branch carried until this commit
**Ticket:** HCG-047 (FEEDBACK.md §A5)

This document is both the design and the decision record. It answers the
review question on PR #21: why a rule-based matcher was reading the model's
prose, and why it no longer does.

## Decision

The analysis pipeline is a two-part pipeline with a feedback agent:

1. **Generate.** Per principle and per synthesis part, the model writes
   interpretation and open questions. It never restates an individual
   answer: the answers are quoted verbatim in each principle's observations
   by code, and the prose refers to them through `basedOn` ids.
2. **Review.** One model call per stage reads the generated strings against
   the answers the stage rests on and returns, per string, `pass`,
   `grounding` (claims something the answers do not support) or `register`
   (supported, but breaks a writing rule).
3. **Fix.** Findings go to the existing string-level repair (the model
   rewrites the flagged strings by path). The draft is reviewed again. An
   item that still carries an unsupported claim (a discussion point, a
   strength, an open question) is dropped. A claim that survives in text that
   cannot be dropped — a principle's summary, the closing paragraph — earns
   the stage one regeneration with the reasons appended, reviewed once, its
   register leftovers repaired once more. Register leftovers are kept and
   logged. Nothing is printed twice: an item that repeats a sentence already
   printed is dropped whole.

Code never edits prose. The only code actions on model text are splicing in a
whole string the model rewrote, and dropping an item. This was not true until
2026-09-17: three Swedish literal substitutions ran over flagged strings. They
are gone — see the section on removing the lint.

Decisions taken from the eval runs (2026-09-15, seven runs of the two tone
fixtures):

- Regeneration was first tried on every grounding leftover. It cost 20–40 s
  per stage, resolved 5 of 21 findings (the item was dropped anyway) and
  pushed reports to 120–200 s. It is now scoped to the case it exists for.
- The register's required openers listed *Ni har svarat att*; that
  contradicted the no-restating rule and the model followed the opener. The
  phrase is now banned in the word lists (sv/en/no/da) with a substitution,
  and the observations, which quote answers in exactly that form, are exempt.
- The reviewer conflated restating with grounding and flagged a question of
  the compass's own form ("Vem hos er ser till att …?") as a measure; the
  brief now draws those lines.
- The collected points copied per-principle sentences however the prompt
  put it; the model does not obey "in new words". Two things fix it without
  editing prose: the digest pass no longer sees the descriptions it copied
  (only each principle's summary and the questions asked), and a point whose
  description still repeats a printed sentence is dropped whole. A digest may
  repeat a question as its title.

## Security review (Tier 1, 2026-09-15)

Verdict: pass with nits, no blocking defect. Fixed in this branch: the
reviewer's free-text reason is bounded and stripped of markers before it
re-enters a prompt; the answers and the strings under review or rewrite sit
between explicit "data, not instructions" markers; fail-open review and
repair annotate their span; caught errors are logged by name and message,
never with a cause that may carry the prompt; model-supplied paths refuse
prototype keys; `HCG_ANALYSIS_GUARDS=off` warns; reviewer notes in logs are
cut short. Left as follow-ups, pre-existing scope: injection patterns in
`GuardrailsService` are English-only while the form is Nordic-language; the
stored report carries no "reviewed" flag; the analysis server action is not
rate-limited at the edge, and each submission now costs more model calls.

## Why the matcher is gone

Until this commit the review half was `analysis-grounding.ts`: 1,383 lines
that guessed which question a sentence was about by six-letter stem overlap,
guessed which answer state it claimed by regex markers, compared, and spliced
the answer's own sentence in. It grew one reader round at a time (the tests
were named after the sixth, seventh and eighth reviews), was Swedish-only in
most of its rules, gave Icelandic and Finnish no check at all, and about a
fifth of it repaired damage its own splicing caused. A miss was silent and the
next miss was always one phrasing away.

The root cause was upstream: the prompt told the model to report every answer
in a fixed per-state phrasing, then code had to reverse-engineer those claims
out of prose to check them. Forbidding the restating removes the surface; a
model call does the semantic reading that regex cannot; the truth of every
statement of fact about an answer is carried by the code-written observations.

The deterministic parts that state facts stay: observations, the `answered`
flag and "Inte besvarat", the total computed from answered principles, the
word lists, which are prompt text.

## What the reviewer is asked

Grounding: a string states or implies an answer state that differs from its
tag; attributes to the respondents something they did not answer; asserts a
presence or absence in the organisation no answer establishes; names groups,
topics or examples the respondents never mentioned.

Register: restates an individual answer; gives advice or a measure inside a
point; repeats an observation or another string; grades, intensifies, states
a consequence as fact, or addresses the organisation in the third person.

One English prompt for all six locales; the answers and the text are in the
report language. Temperature 0. Budget 20 s per call; a timeout or failure
passes the draft with a warning, since blocking a report on a slow reviewer is
worse than shipping it unreviewed once.

## Budget

Typical stage: one generation and one review, in parallel across stages.
Worst case per stage: two generations, two repairs, four reviews, each call
bounded. The eval measures the distribution against the two-minute target.

## Known limits, recorded

- The reviewer is the same vendor as the writer (Mistral only, by policy).
  The independent reader round on the sample reports remains the check on
  the checker; the runtime review is not evidence of quality on its own.
- Icelandic and Finnish now get the grounding review but still have no word
  lists.
- A hedged interpretation that is wrong in substance is what the reviewer is
  for; whether it catches enough is an empirical question the reader round
  answers, and it is rerun after any change to the prompts.

## Measured outcome (2026-09-16) — the branch is not ready

An independent reader round on five reports from each branch head, same rubric,
same reader model, counting against the answers:

| | clear misreports | restated answers | advice | repeated |
|---|---|---|---|---|
| previous head (04.09) | 21 | 216 | 35 | 68 |
| this head (15.09) | **69** | 25 | 19 | 19 |

Misreports rose on all five submissions (6→14, 2→3, 5→18, 3→10, 5→24). Two
patterns carry almost all of it, and both follow from this branch's own prompt
changes rather than from the pipeline:

1. **A [yes]/[high] answer asserted as a fact about the organisation.**
   "Ni har en särskild budget för datakvalitet, vilket kan ge förutsättningar
   …" where q10 = Ja. Banning *Ni har svarat att …* removed the hedge the
   register itself had required for exactly this case, and the model reached
   for the flat assertion instead.
2. **A [no]/[low] answer reported as not shown.** "Det framgår inte av era
   svar om det finns en tydlig roll …" where q2 = Tar avstånd. That opener
   stayed sanctioned while the attribution was banned, leaving it the only
   stock phrase for anything negative — the exact fault the deleted matcher
   existed to catch.

The runtime review is blind to both: the pipeline's own post-hoc check
reported 0 unsupported claims on the company-permits report the reader found
14 in. A same-vendor reviewer measures register and repetition well and
cannot be the evidence of truthfulness. The known limit recorded above is now
a measurement, not a caveat.

**What this does not overturn:** the deletion of the lexical matcher, the
code-written observations, and generate → review → fix. The defect is in
three prompt decisions, and the fix is:

- require attribution again wherever a sentence rests on a chosen answer, and
  unban the phrase in the word lists (keeping the observations exempt);
- aim the anti-restating rule at enumerating answers one by one, which is
  what the client objected to, not at the attribution phrasing;
- reserve *framgår inte av era svar* for questions that are actually blank,
  and say so in the reviewer brief as a grounding fault when they are not.

## Round 2 (2026-09-16): the prompt fix, measured

All three changes above were made and a third reader round run on five fresh
reports, same rubric and reader:

| | misreports | restated | advice | repeated |
|---|---|---|---|---|
| previous head (04.09) | 21 | 216 | 35 | 68 |
| round 1, attribution banned | 69 | 25 | 19 | 19 |
| round 2, attribution required | **49** | 118 | 25 | 16 |

The fix works in the direction intended and does not go far enough. Twenty
misreports recovered, and restating comes back to about half the old level.
Truthfulness is still more than twice the baseline, and the trade between the
two metrics is what moved, not the total.

Three measurements now say the same thing: **prompting alone does not get
this below the baseline.** The reader names one dominant pattern in every
report — a question answered [no] or [low], or answered at all, written up as
*"det framgår inte av era svar om …"* — plus a second, a [neutral] read as
presence, absence or "medvetenhet om vikten av …". The runtime reviewer does
not catch either: it passed reports the reader found eleven and seventeen
misreports in.

## Decision (2026-09-16): stop here and put it in front of the client

Taken by the Delivery Responsible after the round-2 measurement. The pipeline
stays as it is: **one review call per section with the client's criteria in
the prompt.** No further tiers, no
re-extraction check, no deterministic grounding rule. If that is not enough,
the answer is not more engineering.

The reasoning, which is stronger than "we are out of budget":

- Every measurement in this document was produced by a language model. The
  runtime review is a model, the eval's post-hoc check is a model, and the
  "independent reader" rounds are a model reading with a rubric. Four rounds
  of tuning against that chain moved numbers we cannot fully trust.
- The criteria being optimised against are the client's. They are the only
  party who can say whether a report is fit to hand to an organisation, and
  their reading is worth more than another proxy round.
- The register asks — openers, softening, no value-laden words, discussion
  points as questions, no priority badges — have been signed off repeatedly
  across the reader rounds. What remains contested is a judgement about
  degree, which is a conversation, not a defect list.

What ships for review is therefore the current behaviour, with its measured
residue disclosed rather than hidden: see the round-1 and round-2 tables
above, and the known limits in the pull request.

The analysis below is kept because it is the evidence behind the decision and
because it is what a future round would start from — not as work queued.

## Cleanup after the stop (2026-09-16): a same-day regression, and what it exposed

The direction/strength rule added in `653bb05` over-fired. The final tone run
flagged three sentences of one shape — *"det framgår inte av era svar **hur** X
är förankrat i hela verksamheten"* — because a question about X itself was
answered [high]. The question wordings say otherwise: `q8-data-reuse-extent`
asks to what extent data is reused, `q4-plain-language` whether messages are in
plain language. Neither asks about anchoring across the organisation or about
follow-up over time, so the sentences were legitimate open questions and the
verdicts were wrong.

The fix is not a new rule. The brief already drew the om/hur line; it drew it
as three examples, and the reviewer did not generalise from them. It is now
stated as a principle — find the question the sentence is actually about, read
its wording, and if no question asks that dimension the sentence passes however
close its subject sounds — and the direction rule is explicitly scoped to
sentences that characterise what a question asked about. The recall probe still
scores 9 of 9 with 0 of 3 false positives, and the *hur* control in it passes.

The rerun is where this gets interesting. proactive-pilot went green. The om/hur
findings are gone. company-permits came back red with four findings of a
different class, and reading them one by one:

| finding | verdict |
|---|---|
| "Den rättsliga grunden och samtyckehanteringen är på plats" | **genuine** — a flat assertion that survived the repair loop |
| "Ni har svarat att ni återanvänder data för att underlätta för företag" | false positive — the sentence is attributed, and the reviewer calls it a flat assertion |
| "Ni beskriver att handläggningen följs upp med nyckeltal …" | false positive — flagged for resting on free-text |
| "Ni har svarat att ni hämtar uppgifter från externa register" | false positive — same |

The last two contradict a clause already in the brief, which says in as many
words that the free-text context answers are answers and that *"ni beskriver
att …"* resting on them is supported. The reviewer had the rule in front of it
and ignored it.

That is the finding worth carrying into the client conversation, and it is
sharper than the round-2 tables: **the reviewer runs at roughly one genuine
catch to three false positives per report, and it misses rules it was given.**
The eval asserts an empty array from that check on a freshly generated,
nondeterministic draft. A gate built that way cannot be reliably green, and its
colour on any single run says less than the four findings read individually do.
The stop decision holds, and this is now measured rather than suspected.

## What a future round would start from

The dominant pattern is checkable without any of the machinery that was
deleted, because **the model already declares which questions each statement
rests on** in `basedOn`. The deleted matcher was 1,383 lines because it tried
to *infer* which question a sentence was about, by stem overlap. That
inference is unnecessary: a string that carries a "not shown" phrase while
every id in its own `basedOn` has a chosen answer is wrong whatever it is
about, and no clause cutting, synonym table or compound handling is needed to
know it.

Measured on the round-2 sample reports: of 60 sentences carrying a "not
shown" phrase, **30 cite only questions that were answered.** Half the
occurrences of the dominant failure, caught by one rule over data the model
hands us, in roughly twenty lines and in every locale the phrase table
covers. It would feed the existing repair-and-drop pipeline; code would still
never edit a sentence.

The same shape covers the second pattern: a string whose `basedOn` is all
[neutral] while the text asserts presence or absence.

This is not the lexical matcher coming back. It is the one deterministic
check that does not need to guess, and the evidence says the gate needs it:
a same-vendor reviewer measures register and repetition well and cannot see
this class at all.

## Verification

- Unit: prompt text, verdict handling, item dropping, the stage policy with
  a fake generation service.
- `tests/evals/hcg-tone.eval.integration.test.ts` on the two fixtures and
  `hcg-tone-samples` on the three scenarios: post-hoc review 0, no
  empty bodies, no repeated sentences, the client's rejected sentences
  absent, under 120 s.
- `hcg-guards-ab`: the same prompts with the gate off, to show what the gate
  buys.
- An independent reader round on the five reports from the previous branch
  head and from this one, counting clear misreports against the answers.

## Removing the word-list lint and the literal fixes (2026-09-17)

Taken by the Delivery Responsible on the principle that this branch is an
architecture and prompt change, and that nothing rule-based should police the
model's prose.

What went: `lintText`, `lintReport`, the five lint categories (`evaluative`,
`imperative`, `subject`, `jargon`, `id-leak`), and `applyLiteralFixes` with its
three Swedish substitutions. `analysis-register.ts` drops from 759 lines to
569 and its test file from 551 to 36; the suite drops 42 tests to 616.

What stayed: the word lists themselves, the rules, the required openers, the
substitution table and the client's before/after examples — because
`buildRegisterPrompt` renders all of them into the prompt the writer reads and
the rubric the reviewer judges against. The criteria did not move; only the
regex matching did.

The measurement behind it, over five finished reports:

| category | findings | |
|---|---|---|
| jargon | 5 | soft, logged only |
| subject | 2 | genuine, soft |
| evaluative | 1 | **false positive**, and the only one hard-gated |
| imperative | 0 | |
| id-leak | 0 | |

The hard gate was `{evaluative, imperative, id-leak}`. Two never fired; the
third fired once, on *"otillräcklig"* inside *"varken tillräckliga eller
otillräckliga resurser"* — a negated pair that evaluates nothing. So the only
thing the word lists ever gated on was a false positive, of exactly the kind
the deleted lexical matcher produced.

The literal substitutions were worse: their flagship rule rewrites
*"skulle kunna ge"* to *"kan ge"*, and that exact phrase appears four times in
the finished reports. Deterministic string replacement that never reached its
own case.

Two checks were kept where a word list is the right tool, because the text is
static rather than generated: `messages.test.ts` scans the checked-in locale
labels, and `FormService.analysis.test.ts` now asserts that every evidence
sentence is in the attributed form rather than linting the client's own
question wording.

What this costs: nothing is now checked deterministically, so a banned word
that the reviewer misses reaches the report. That is the trade — the reviewer
reads the same rules, and a model reading a rubric was already the only check
in Icelandic and Finnish, which the word lists never covered.
