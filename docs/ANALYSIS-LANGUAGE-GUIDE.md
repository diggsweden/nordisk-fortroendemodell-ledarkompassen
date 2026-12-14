# Language guide for the Compass analysis report

> Språkguide för analysrapporten i Människocentrerade kompassen. Draft for
> Digg/Digdir review, 2 September 2026. English with Swedish examples; the
> word lists cover Swedish, Norwegian, Danish and English.

This guide says how the AI-generated analysis report is allowed to speak. The
analysis system prompt is built from it and an automated check reads every
generated report against it, so a change agreed here changes the product. The
machine-readable version is
`formsurf/src/forms/hcg-self-assessment/analysis-register.ts`.

## What the report is

The report is material for a discussion inside the organisation that filled
in the self-assessment. It reflects on what the respondents answered. It does
not state how things are in the organisation, it does not grade, and it does
not instruct.

The one rule everything else follows from:

> **Precise about the answers, humble about the world.** Name the concrete
> answer and the concrete topic. Hedge only the step from answer to reality.

Careful must not mean vague. "Era svar tyder på att ni inte har en avsatt
budget för användarinvolvering (fråga 1)" is careful and precise. "Det kan
finnas utvecklingsområden" is careful and useless.

## Rules

1. **Address.** Second person plural throughout: *ni, er, era svar*
   (Norwegian *dere*, Danish *I/jeres*, English *you*). The subject of a claim
   is the answers or the self-assessment, never "organisationen" in the third
   person, never "man", never "du".

2. **Evidence first.** Every statement about the organisation opens with
   where it comes from: *Era svar tyder på att …*, *Er självskattning visar
   att …*, *Ni har svarat att …*, *Det framgår inte av era svar om …*. Free-text
   answers are *er beskrivning*.

3. **Consequences are possibilities.** *kan ge*, *kan i sin tur*, *kan göra
   det svårare att*. Never *skapar*, *leder till*, *innebär*.

4. **Absence is not deficit.** Say what the answers do not show, or which
   questions were left blank. Never *saknas*, *bristande*, *otillräcklig*.

5. **Discussion points are questions.** They follow the pattern of the
   compass's own challenge prompts: *Vem hos er …?*, *Hur skulle ni …?*, or
   *Ni kan vilja diskutera …*. No sentence opens with an imperative verb, and
   nothing is an instruction. The heading is *Punkter att diskutera i er
   organisation*.

6. **No intensifiers, grades or jargon.** No *betydande*, *kritisk*, *stark*.
   No *god praxis* or *etablerad praxis*. No management or English loan words
   in Nordic text (*approach*, *ansats*, *skala upp*).

7. **Sources stay guiding.** *Inspiration kan hämtas från …*, *För vidare
   läsning, se …*. Never quotations.

8. **A self-rating is a self-rating.** A high answer on the scale means the
   respondents rated themselves high. The report says so; it does not turn
   the rating into a fact. "Vet inte" carries no information about practice
   and is treated as unanswered. "Inte relevant" is an answer — the question
   does not apply to the respondents — and is reported as such, never as a
   gap.

9. **Each answer state has one phrasing.** The model sees every answer with
   a state tag, and the tag decides the sentence:

   | Answer | Phrasing |
   |---|---|
   | Left blank, "Vet inte" | *Det framgår inte av era svar om …* |
   | "Inte relevant" | *Ni har svarat att frågan inte är relevant för er* (never "framgår inte") |
   | Nej / Tar avstånd | *Ni har svarat att … inte …* (never "framgår inte") |
   | Varken instämmer eller tar avstånd | *Ni har svarat varken instämmer eller tar avstånd på …* (never presence or absence) |
   | Ja / Instämmer | *Ni har svarat att …* (never a fact, never "kommit långt") |

   Each answer is reported to the question as asked: a compound statement is
   never split or generalised, and a conclusion from one question is never
   carried into a claim about another. Where two answers point in different
   directions, the report says so. To make this mechanical, the model is
   handed a ready-made sentence for every answer that quotes the option and
   the question verbatim, *Ni har svarat ”Nej” på frågan ”Har ni byggt in
   mänskliga kontroller …?”*, and every sentence that reports an answer
   starts from it. The observations listed under each principle are exactly
   these sentences, one per question, blanks included (*Ni har inte besvarat
   frågan ”…”* for a question, *Ni har inte tagit ställning till påståendet
   ”…”* for a statement): they are written by the system from the answers, not
   by the model, so that part of the report can never misreport what was
   answered.

10. **Nothing the respondents did not say.** No groups, topics, policies or
    examples beyond the respondents' own words, and the report's own inference
    is never attributed to them (*vilket kan …*, never *vilket enligt era svar
    kan …*). A principle whose questions were all left blank says so.

## Before and after

The first three pairs are from the client's ticket and are the only examples
the model sees; it is told they come from another organisation's report and
must never be copied. The others are from a report generated on 14 August
2026 with the previous prompt.

| Now | Proposed |
|---|---|
| Datadriven beslutsfattning och återanvändning av data är etablerade praxis, vilket skapar förutsättningar för effektiva och sömlösa processer. | Er självskattning tyder på att datadrivet beslutsfattande och återanvändning av data förekommer, vilket i sin tur kan ge förutsättningar för mer effektiva och sömlösa processer. |
| Tjänsten är tydligt riktad mot företag, men det saknas information om hur andra berörda gruppers behov har identifierats och vägts in i utformningen. | Era svar tyder på att tjänsten kanske främst är riktad mot en grupp, exempelvis företag, men informationen kan behöva utformas utifrån behoven hos andra berörda grupper. |
| Bedömningen visar att … | Er självskattning visar att ni kan ha börjat ett arbete med att sätta människors behov i centrum, men att det finns osäkerheter kring … |
| Organisationen visar en medveten och strukturerad ansats för att sätta människors behov i centrum genom proaktiva tjänster och scenariobaserat arbete. | Er beskrivning tyder på att ni arbetar med att utgå från människors situationer, bland annat genom proaktiva utskick och scenarioarbete. Ni har inte svarat på frågorna om budget och ansvar för hela användarresan (fråga 1 och 2), så hur det arbetet är förankrat framgår inte. |
| Säkerställ långsiktigt ägarskap för framsynsarbetet. Utse en tydlig ägare för framsyn och proaktivitet som har mandat att driva frågan över tid. | Att diskutera: Vem äger framsynsarbetet hos er när piloten är avslutad, och vilket mandat och vilka resurser har den personen? |
| Dataminimering och transparens i hanteringen av personuppgifter är tydligt integrerat i pilotens design, vilket bidrar till en respektfull och ansvarsfull hantering av invånarnas data. | Ni beskriver att piloten bara hämtar de uppgifter som behövs och förklarar varför personen kontaktas. Det kan ge invånarna bättre insyn i hur deras uppgifter används. |

## Words the report does not use

Matched in any inflection. The automated check fails a report on any hit.

| | Svenska | Norsk | Dansk | English |
|---|---|---|---|---|
| Intensifiers and grades | betydande, avsevärd, omfattande, kritisk, stark, lovande, god praxis, etablerad praxis, har etablerat, bristande, otillräcklig, svag, solid, robust, excellent, avancerad, kommit långt, kommit en bit på väg, väl integrerad, goda exempel, god grund, goda förutsättningar, hög grad, avgörande, mest utsatta, tvingas, trots att, prioriteras inte, human-centrisk, human-centrerad, mänskligt centrerad, enligt era svar kan, väl etablerad, stor betydelse, vara/är centralt, särskilt viktig, en styrka | betydelig, kritisk, sterk, god praksis, etablert praksis, utilstrekkelig, svak, solid, robust, avansert | betydelig, kritisk, stærk, god praksis, etableret praksis, utilstrækkelig, svag, solid, robust, avanceret | significant, substantial, critical, strong, robust, solid, excellent, excels, exemplary, impressive, extraordinary, best practice, demonstrates, lacks, insufficient, mature, advanced, come a long way, well-established |
| Deficit framing | det saknas, saknas information, saknas svar, saknas uppgifter, ni saknar | det mangler, mangler informasjon, mangler svar, dere mangler | der mangler, mangler information, mangler svar, I mangler | lacks, lacking |
| Imperatives at the start of a sentence | Säkerställ, Inför, Utse, Utveckla, Etablera, Implementera, Skapa, Stärk, Systematisera, Genomför, Ta fram, Se till, Definiera, Tydliggör, Prioritera, Överväg | Sikre, Sørg, Innfør, Etabler, Utvikle, Opprett, Styrk, Utpek, Implementer, Definer, Gjennomfør, Vurder | Sikr, Sørg, Indfør, Etabler, Udvikl, Opret, Styrk, Udpeg, Implementer, Definer, Gennemfør, Overvej | Ensure, Establish, Appoint, Implement, Develop, Create, Strengthen, Introduce, Define, Assign, Adopt, Formalise, Consider |
| Third-person openers | Organisationen visar / Bedömningen visar / Analysen visar | Organisasjonen viser / Vurderingen viser | Organisationen viser / Vurderingen viser | The organisation shows / The assessment shows |
| Jargon, calques and disguised advice | approach, ansats, institutionalisera, skala upp, best practice, hur kan ni säkerställa, till exempel genom att, mellan stolarna, eftertanke, adressera, påbörjat ett arbete, ni kan vilja, tar avstånd från att | approach, institusjonalisere, skalere opp, best practice | approach, institutionalisere, skalere op, best practice | — |

Two deliberate exceptions: *väsentlig* is not banned, because the compass's
own question wording uses it ("de väsentliga stegen"), and *saknas* is banned
only in the deficit patterns above, not in a hypothetical about the service
("om sådana vägar saknas"). Question ids such as `q16-innovation-function`
never appear in the prose; the check treats one as a violation.

### Write this, not that

The model reads these pairs at the end of every generation prompt, where they
carry most weight.

| Not | But |
|---|---|
| det saknas / saknas information | det framgår inte av era svar |
| kritisk / centralt / särskilt viktigt | stryk ordet — säg vad som står på spel i stället |
| institutionalisera | bli en del av ordinarie verksamhet |
| skala upp | använda arbetssättet i fler delar av verksamheten |
| Hur kan ni säkerställa att …? | Vem hos er …? / Hur ser ni på …? / Vad skulle krävas för att …? |
| funktionsnedsatta | personer med funktionsnedsättning |
| vilket enligt era svar kan … | vilket kan … |
| Ni har svarat att … / Era svar visar att ni har … | Era svar tyder på att … — or what the answer leaves open; the observations already quote the answer |
| Ni har inte svarat på … / Självskattningen frågar inte om … (something the form never asked) | leave it out |
| Ni kan vilja diskutera | Det kan vara värt att diskutera |
| etablerad praxis | förekommer, enligt era svar |
| betydande / avsevärd / kritisk | stryk förstärkningsordet |
| lovande / stark eller tydlig ambition | beskriv vad ni svarat, utan värdering |

Finnish and Icelandic have no word lists yet. Reports in those languages get
the rules and the English list, and a model-based review instead of the exact
word check. Native review of the two lists is welcome.

## Required openers

| Svenska | Norsk | Dansk | English |
|---|---|---|---|
| Era svar tyder på att | Svarene deres tyder på at | Jeres svar tyder på, at | Your answers suggest that |
| Er självskattning visar att | Egenvurderingen deres viser at | Jeres selvevaluering viser, at | Your self-assessment indicates that |
| Det framgår inte av era svar om | Svarene deres viser ikke om | Det fremgår ikke af jeres svar, om | Your answers do not show whether |
| Det kan vara värt att diskutera | Det kan være verdt å diskutere | Det kan være værd at drøfte | It may be worth discussing |

*Ni har svarat att …* is not an opener for the model's prose: every answer is
quoted in that form, verbatim, in the principle's observations, which code
writes. The prose interprets across the answers. It may say what they leave
open and is never required to: a required "what is left open" makes the
writer speculate when every question was answered.

## What stays as it is

By the client's decision the percentage scores, the four practice levels and
the per-principle risk level remain in the report. They are estimates from the
answers. The prose never comments on them.

One exception follows from the rule above about not claiming what the answers
do not carry: a principle where **no** question was answered has nothing to
estimate from, so the report shows *Inte besvarat* in place of its level, risk
and score, and the total score carries the line *"Totalpoängen bygger på de N
av 8 områden ni har besvarat."* For that line to be true, the total and the
overall level are taken from the answered principles only — an unanswered
principle is scored low, and averaging those in would make the headline figure
a claim about questions nobody answered. Where every principle is answered the
figures are exactly what they were; where none is, the report shows no total at
all.

## Labels in the report

| Before | After |
|---|---|
| Främsta rekommendationer | Punkter att diskutera i er organisation |
| Implementeringsrekommendationer | Samlade punkter att diskutera |
| Kritisk / Hög / Medel / Låg (priority on each recommendation) | removed |
| I slutet av denna analys hittar du ytterligare implementeringsrekommendationer för ditt initiativ. | I slutet av analysen finns samlade punkter att diskutera i er organisation. |

## How this is enforced

- The system prompt for the analysis is generated from the register module,
  so the rules, openers, word lists and examples above reach the model
  verbatim, and the "write this, not that" pairs close every generation
  prompt.
- Every statement of fact about an answer is written by code, not by the
  model: each principle's observations quote every answer verbatim, with the
  question, or say that it was left blank. The model writes only the
  interpretation around them — what the answers, taken together, suggest,
  and where it chooses to, what they leave open — and is told never to
  restate an individual answer.
- Every generated section then passes a review before it is kept. A model
  call reads the section against the answers and returns, per string, whether
  it may be shown. A string that claims something the answers do not support
  — an answer reported differently from what was given, a presence or an
  absence no answer establishes, a group or a topic the respondents never
  mentioned — is a grounding finding. A string that is supported but restates
  an answer, gives advice inside a point, repeats another string, grades, or
  states a consequence as a fact is a register finding. The word lists above
  are checked by code alongside.
- A second model call beside that review reads the same strings sentence by
  sentence and says what each sentence does: reports an answer, interprets,
  asks, invites a discussion, or proposes a measure. A string with a sentence
  that proposes a measure, or that adds a way of doing something to a
  question, is a register finding whatever the review decided. The review
  alone let most advice through: it gives one verdict per string and read a
  hedged suggestion as an interpretation.
- Findings go back to the model as a rewrite of the flagged strings only, and
  the section is reviewed again. A discussion point, a strength or an open
  question that still claims something the answers do not support is
  removed. A summary cannot be removed, so a claim that survives there earns
  the section one new draft, reviewed once more. A point that repeats a
  sentence already printed is removed too. Nothing flagged ships silently.
  Every review and rewrite has a time budget, so a slow model never costs the
  analysis its time target.
- A principle nobody answered is shown as *Inte besvarat* instead of a level,
  a risk and a score, and the total score is computed by code from the
  answered principles only, with a line under it saying so.
- `formsurf/tests/evals/hcg-tone.eval.integration.test.ts` runs a real
  analysis on two fixtures (one of them the client's fictitious case) and
  fails on any banned word, imperative opener or third-person subject, on the
  two sentences the client quoted, on any statement that cites a question id
  which does not exist in the form, on an empty discussion point and on a
  sentence printed twice. It also scores each report with a sentence grader
  (`formsurf/tests/evals/hcg-sentence-grader.ts`) on a model other than the
  writer's: how many sentences misreport an answer, claim a gap the form
  never asked about, or propose a measure. Those counts are measured, and
  only the misreport count is gated: the eval fails when a report has more
  such sentences than a ceiling set just above the worst graded report of
  that case (25 for the permit case, 10 for the proactive-services case).
  The ceiling catches a clear regression, not a small change.
- The grader is checked against a reference set
  (`formsurf/tests/evals/fixtures/hcg-reference`): 44 generated reports in
  Swedish and Norwegian, read sentence by sentence by independent readers.
  On the 20 validation reports it flags 88 % of the sentences the readers
  marked (76 % of the misreported answers, every gap the form never asked
  about, 98 % of the advice), and half of what it flags carries a reader's
  mark. On 19 reports held back and graded once, after the grader's
  instructions were final, it flags 84 % (76 %, 98 % and 80 %): misreports
  and gaps hold, advice is weaker than the validation part suggested. Those
  readings, not the runtime review, are the evidence of quality. What the
  grader is known to miss is listed at the top of `hcg-sentence-grader.ts`:
  a middle answer read as uncertainty, a gap that another answer fills, and
  a limit moved from one answer to another.
- `formsurf/tests/evals/hcg-review.eval.integration.test.ts` measures the
  runtime reviewer on the same set: it is shown the unreviewed drafts, the
  way the pipeline shows them, and scored on how many of the strings with a
  marked sentence it fails. On the 20 validation drafts that is 40 % (44 %
  of the misreported answers, 46 % of the gaps, 18 % of the advice).
  That figure is the review call alone. With the sentence reading beside it,
  measured on the four drafts used to write its brief, the two together fail
  six of the seven strings the readers marked as advice, where the review
  alone failed none. In 18 generated reports (both cases, Swedish and
  Norwegian) the grader then counted 32 advice sentences where it had counted
  91 without the sentence reading, with misreports and gaps no higher.
  These counts move between runs of the same code: a second set of 18
  reports is needed before a difference of a third in either direction
  means anything. Graded twice, the same six reports gave 49 and 46
  misreports and 7 and 12 advice sentences, while the gap count for one
  report went from 12 to 40, so gaps are compared across a whole set and
  never report by report. What the sentence reading still lets through is a
  measure written as a consequence ("a clear owner can make X easier").
  Three wordings were tried after it and taken out again, because 18 reports
  with them held more misreports (122 and 152 against 97) and more advice
  (38 and 65 against 32): the open part made optional in a discussion
  point's description and in the Swedish word-list reminder, and the reader
  told that a question naming a role or a budget is no measure. A fourth,
  telling the reader that a stated need is an interpretation, made it pass
  plain measures in collected points.
  `hcg-guards-ab` generates the same submissions with and without the
  review and has the grader count both.
- A unit test lints the report labels in all six locales against the same
  lists.
