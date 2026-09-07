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
   the rating into a fact. "Vet inte" and "Inte relevant" carry no information
   about practice and are treated as unanswered.

9. **Each answer state has one phrasing.** The model sees every answer with
   a state tag, and the tag decides the sentence:

   | Answer | Phrasing |
   |---|---|
   | Left blank, "Vet inte", "Inte relevant" | *Det framgår inte av era svar om …* |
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
| Era svar visar att ni har … | Ni har svarat att … |
| Ni har inte svarat på … (something the form never asked) | Självskattningen frågar inte om … |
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
| Er självskattning visar att | Selvevalueringen deres viser at | Jeres selvevaluering viser, at | Your self-assessment indicates that |
| Ni har svarat att | Dere har svart at | I har svaret, at | You have answered that |
| Det framgår inte av era svar om | Det går ikke fram av svarene deres om | Det fremgår ikke af jeres svar, om | Your answers do not show whether |
| Ni har svarat att ni varken instämmer eller tar avstånd på | — | — | — |
| Det kan vara värt att diskutera | Det kan være verdt å diskutere | Det kan være værd at drøfte | It may be worth discussing |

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
- Every generated section is checked against the word lists before it is
  kept. On a hit, only the flagged sentences are sent back to the model, one
  small call per principle as soon as that principle's text lands, and one
  each for the summary and the collected points, and the rewrites are spliced
  into the report by position; nothing else can change. The call has a
  20-second budget, so a slow model never costs the analysis its time target.
  A phrase that survives the attempt is logged, never silently shipped.
- Every generated sentence is also checked against the answers. A sentence
  that claims an answer state — *det framgår inte av era svar om …* (blank),
  *varken instämmer eller tar avstånd* (neutral), *inte / saknar* (no or
  disagree), *Ni har svarat att …* (a chosen answer) — is matched to the
  question it is about by the words it shares with that answer's own
  sentence, option text included; a consequence hung on the claim (*…, vilket
  kan göra det svårare …*) is ignored for the matching, and *om X eller Y*
  is read as two claims. When the claimed state disagrees with the
  actual answer, code replaces the sentence with the answer's own sentence
  (*Ni har svarat ”Nej” på frågan ”…”*, *Ni har inte tagit ställning till
  påståendet ”…”*). An open question about an aspect the form does not ask
  about matches no question and passes. *Ni har svarat att …* that matches no
  question is the report's own synthesis and becomes *Era svar tyder på att
  …*; resting only on free text it becomes *Ni beskriver att …*.
  *Självskattningen frågar inte om X* is replaced by the answer when the form
  does ask X, and otherwise reworded as *det framgår inte av era svar*. A
  quoted answer is inserted at most once per paragraph and only where that
  answer belongs (the principle's or the point's own questions); a misreport
  that cannot be corrected in place is deleted, since the observations already
  quote every answer, and never where the text already reports that answer
  correctly; the consequence sentence that hung on a corrected misreport
  (*Detta kan göra det svårt …*) goes with it. Whole sentences of advice
  inside a point (*Att göra X kan …*, *En sådan X skulle kunna …*, *Utan en
  sådan X kan …*, *Organisationen skulle kunna …*) are removed.
  Discussion-point titles are never rewritten by code; a title that
  misreports, or that re-asks an answered question in its own words rather
  than opening with *vad, hur, vem …*, goes to the repair as a question to
  rewrite. A named
  group the respondents never mentioned (*personer med funktionsnedsättning*,
  *äldre*, *nyanlända*, …) is flagged for the repair. What code cannot settle
  goes through the same repair as the word lists.
- A sentence that asserts an absence — *ännu inte*, *verkar inte*, *inte
  finns*, *är osäkert*, *Utan …*, *Om X inte …* — is checked the same way. When
  it is about no question at all, no answer establishes it: it goes to the
  repair as a sentence to turn into what the answers leave open, and if it
  survives the repair it is removed, unless it is all its text has. Statements
  about the evidence itself (*självskattningen kan inte visa …*, *det framgår
  inte av era svar …*) and open questions (*det kan vara värt att diskutera
  …*, *… är en öppen fråga*) are the sanctioned register and are never
  touched. A consequence hung on a blank (*det framgår inte …, vilket kan göra
  det svårare att …*) loses the consequence: a question nobody answered cannot
  make anything harder.
- No sentence is shipped that cannot stand on its own: one cut off mid-clause
  (*"…, eller om det är."*) and one that opens by pointing back (*"Det kan
  också göra det svårare …"*) to a sentence code removed are both dropped.
  A neutral answer must be the respondents' own — *"Ni har svarat att ägaren
  av användarresan varken instämmer …"* puts it in someone else's mouth and
  goes to the repair. An uncertainty that rests only on answers the
  respondents agreed to, and says nothing about what those answers leave
  open, is a strength in the wrong list and is flagged as one.
- Nothing is printed twice. A quoted answer that the prose has already shown
  is dropped from the later text, and a collected discussion point that
  repeats a per-principle point is dropped with it — the observations quote
  every answer once, by construction. A discussion point whose body is only a
  requoted answer is flagged for the repair, and a body that code's own
  removals would empty falls back to the answers it rests on instead.
- `formsurf/tests/evals/hcg-tone.eval.integration.test.ts` runs a real
  analysis on two fixtures (one of them the client's fictitious case) and
  fails on any banned word, imperative opener or third-person subject, on the
  two sentences the client quoted, on any statement that cites a question
  id which does not exist in the form, and on any sentence the grounding
  check above still flags after repair.
- A unit test lints the report labels in all six locales against the same
  lists.
