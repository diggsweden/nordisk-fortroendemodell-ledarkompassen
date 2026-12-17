# AI-assistenten: flöde och arkitektur

> Hur Vercel AI SDK (paketet `ai`, v7) används i FormSurf — förklarat som
> ett flöde från formuläret användaren fyller i, via chatt-hjälpen, hela
> vägen ner i den tekniska bakgrunden. Tänkt som onboarding för
> utvecklare som ska vidareutveckla dessa delar.

## Överblick: två AI-vägar

Det finns **två helt separata AI-flöden**, båda byggda på Vercel AI SDK:

| Väg          | När                          | AI SDK-funktion         | Resultat                                   |
| ------------ | ---------------------------- | ----------------------- | ------------------------------------------ |
| **Chatt**    | Medan användaren fyller i    | `streamText` (streamande) | Assistenten svarar + föreslår fältvärden   |
| **Analys**   | När formuläret skickas in    | `generateObject` (strukturerad) | En källhänvisad rapport            |

Nyckelidén i hela appen: **Zod-schemat för formuläret är den enda
sanningen.** Samma schema driver (1) renderingen av fälten, (2) det AI:n
får veta om formuläret, och (3) valideringen vid inskick.

---

## Flödet, steg för steg (chatt-vägen)

### 1. Formuläret renderas från schemat (server)

Ett formulär = en mapp `src/forms/<id>/` med tre delar:

- `schema.ts` — Zod-fält med metadata via `.register(formRegistry, {...})`
  (inte `.meta()`). Varje fält bär `inputType`, `labelKey`, **`aiHint`**
  (text bara AI:n ser), `gridColumn`, `sectionKey`.
- `form.ts` — `defineForm({ id, schema, aiConfiguration, analysisConfiguration, ... })`
- `analyze.ts` — analys-pipelinen (väg 2)
- `renderers.ts` — `defineReportRenderers(...)`: rapportens
  `ReportComponent` (webbrapporten, och i sin print-layout även PDF:en). Ligger utanför `form.ts` eftersom
  formulärregistret måste vara JSX-fritt (CLI-skript kör grafen på nodes
  inbyggda type stripping) — se `docs/APP-INTERNALS.md`.

Server-komponenten `src/app/[locale]/form/[formId]/form/page.tsx` gör:

1. `getFormById(formId, locale)`
2. `prepareFieldConfigs()` — går igenom `schema.shape`, plockar ut varje
   fälts metadata och **översätter alla i18n-nycklar till strängar på
   servern** → serialiserbara configs.
3. Renderar `FormContent` → `FieldRenderer` som `switch`:ar på
   `inputType` och väljer rätt komponent i `src/components/fields/`
   (`WrappedText`, `WrappedSelect`, ...).

### 2. Varje fält kopplar upp sig mot AI:n

Varje fältkomponent anropar `useFieldState(fieldId)`
(`src/hooks/use-field-state.tsx`). Den:

- Binder fältet till React Hook Form (`register`).
- Håller **isolerat per-fält AI-state**: `isHighlighted` +
  `editSuggestion` (så bara det fältet renderas om, inte hela formuläret).
- **Registrerar en "handler"** (`suggestEdit`, `highlight`,
  `confirmSuggestion`, ...) i `FieldHandlersProvider`, nycklad på `fieldId`.

> **Viktigt tekniskt val:** `FieldHandlersProvider`
> (`use-field-handlers.tsx`) lagrar handlers i en `useRef(Map)` — **aldrig
> `useState`**. AI:n anropar `getHandler(fieldId).suggestEdit(...)`
> imperativt för att träffa ett enda fält utan att trigga om-rendering av
> formuläret. Det här är kärnan i "no AI state in form-level state"-regeln
> i CLAUDE.md.

### 3. Användaren skriver i chatten (klient)

Chatten bor i `src/components/chat/chat-provider.tsx` och använder AI
SDK-hooken **`useChat`** (från `@ai-sdk/react`):

```ts
const { sendMessage, addToolOutput, status, ... } = useChat<FormSurfUIMessage>({
  id: conversationId,
  transport: chatTransport,               // DefaultChatTransport → POST /api/chat
  async onToolCall({ toolCall }) { /* kör klient-tools */ },
  sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
});
```

Två smarta detaljer:

- **Transporten skickar bara det senaste meddelandet**
  (`prepareSendMessagesRequest` → `{ id, message: lastMessage }`) — servern
  lagrar full historik själv.
- Varje request injicerar **aktuell formulärkontext** i body: `formId`,
  `locale`, och `fieldState` = `getFieldState()` (RHF-värden + varje fälts
  highlight/suggestion-status).

### 4. Servern bygger prompten och streamar (server)

`src/app/api/chat/route.ts`:

1. Validerar body (`ChatRequestSchema`) och validerar inkommande
   UI-meddelande med SDK:ns `safeValidateUIMessages`.
2. Kör guardrails (injektionsdetektering + Mistral-moderering).
3. Bygger system-prompten med `FormService.buildPromptContext(...)` — den
   injicerar block för `## Available Fields` (inkl. **`aiHint` per fält**)
   och `## Current Field State` (nuvarande värden +
   `[HIGHLIGHTED]`/`[PENDING SUGGESTION]`-markörer). **Det är så AI:n "vet"
   vilka fält som finns och vad de innehåller just nu.**
4. Anropar `AIService.streamText(...)` som kör själva AI SDK-anropet:

```ts
streamText({
  model: provider.languageModel,          // Mistral via @ai-sdk/mistral
  system: params.systemPrompt.systemPrompt,
  messages,                                // convertToModelMessages(...)
  tools,                                   // från ToolRegistry
  activeTools: params.aiConfig.tools,      // vilka tools detta formulär tillåter
  experimental_transform: smoothStream({ chunking: "word" }),
  stopWhen: [stepCountIs(2)],
  toolsContext,                            // v7: per-tool kontext (searchKnowledge)
})
```

5. Returnerar `result.toUIMessageStreamResponse(...)` — och i `onFinish`
   sparas hela konversationen ner via `ConversationService`.

> **Effect-bron:** all serverlogik är Effect-services. `AIService` fångar
> sina services med `Effect.context()` och använder `Effect.runPromiseWith(services)(...)` inuti SDK:ns
> vanliga async-callbacks (`onFinish`, download-handler) för att köra
> Effect-kod därifrån.

### 5. De fyra verktygen (tools) — server vs klient

Definieras i `ToolRegistry` + `src/lib/ai/tools/<tool>/`. **Om ett tool
har `execute` körs det på servern; saknar det `execute` streamas anropet
ut till webbläsaren.**

| Tool              | Var körs                 | Vad gör den                          |
| ----------------- | ------------------------ | ------------------------------------ |
| `searchKnowledge` | **Server** (har `execute`) | Söker i ChromaDB (RAG), returnerar citat |
| `editFields`      | **Klient**               | Föreslår fältvärden                  |
| `highlightFields` | **Klient**               | Markerar fält visuellt               |
| `navigateForm`    | **Klient**               | Byter steg i wizard-formulär         |

### 6. Klient-tools kör och svaret loopar tillbaka

När modellen anropar t.ex. `editFields`, streamas det till klienten och
`onToolCall` i ChatProvider:

1. Slår upp executor i `clientRegistry.tsx` (`getClientToolExecutor`).
2. Kör den med fält-handlers som kontext →
   `getHandler(fieldName).suggestEdit(värde, motivering)`.
3. Det anropar `useFieldState`:s handler → RHF `setValue` + sätter pending
   `editSuggestion` → fältet visar förslaget med acceptera/avvisa-knappar.
4. `addToolOutput(...)` skickar tillbaka resultatet. Eftersom
   `sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls` är
   satt, **skickar SDK:n automatiskt en ny request** så modellen kan
   reagera på resultatet.

**Hela loopen:** `useFieldState` registrerar handler → chatten skickar
fältstate till servern → modellen anropar tool → `onToolCall` kör handlern
→ fältet uppdateras. Cirkeln är sluten.

---

## Analys-vägen

När formuläret skickas in triggas server-action `submitAndAnalyze`
(`src/app/[locale]/form/[formId]/actions.ts`), som kör en Effect-pipeline:
validera → guardrails → `form.analysisConfiguration.analyze(...)`.

För AI Risk Assessment (`src/forms/ai-risk-assessment/analyze.ts`) är det
3 faser:

- **Fas 0:** parallell ChromaDB-hämtning + planering, bygger en "research
  brief" med `[§N]`-citat.
- **Fas 1:** obundet parallella `generateObject`-anrop (per
  compliance-område, risker, regelverk, roadmap) — var och en mot ett litet
  Zod-schema, tvingas citera `[§N]`.
- **Fas 2:** executive summary genererad från de faktiska Fas 1-resultaten.

Resultatet lagras i Valkey med en UUID och renderas på `/results/[uuid]`
via formulärets `ReportComponent`, som slås upp på formulär-id
med `getReportRenderers()` (`src/forms/report-renderers.ts`).

---

## Var du ändrar saker

| Vill du...                              | Titta här                                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| Lägga till/ändra fält                   | `src/forms/<id>/schema.ts` (Zod + `.register`) + översättningar i `messages/`                  |
| Ändra vad AI:n vet om ett fält          | `aiHint` i schemat → hamnar i `buildSchemaContext` (`FormService.ts`)                          |
| Ändra vilka tools ett formulär får      | `aiConfiguration.tools` i `form.ts`                                                            |
| Lägga till ett nytt tool                | `src/lib/ai/tools/<nytt>/` (server.ts + ev. client.tsx) + registrera i `ToolRegistry.ts` (och `clientRegistry.tsx` om klient-tool) |
| Ändra system-prompten                   | `form.ts` (`aiConfiguration.systemPrompt`) + globala regler i `src/lib/ai/system-prompt.ts`    |
| Ändra streaming-beteende/modell         | `AIService.ts` (`streamText`-anropet), `AIMistralProvider.ts`                                  |
| Ändra hur ett fält renderas             | `src/components/fields/wrapped-*.tsx` + `field-renderer.tsx`                                    |
| Ändra AI↔fält-bryggan                   | `use-field-state.tsx` + `use-field-handlers.tsx`                                                |
| Ändra analys-rapporten                  | `src/forms/<id>/analyze.ts` + `report-component.tsx` (kopplas i `renderers.ts`)                   |

**Rekommenderad läsordning** (följer exakt en chattförfrågans väg genom
systemet):

`schema.ts` → `form.ts` → `route.ts` → `AIService.ts` → `chat-provider.tsx`
→ `use-field-state.tsx`

---

## Nyckelfiler

**Server**

- `src/app/api/chat/route.ts` — chatt-endpoint (validering, guardrails, stream-svar)
- `src/lib/effect/services/AIService.ts` — `streamText`-anropet, Effect↔SDK-bron
- `src/lib/effect/services/ToolRegistry.ts` — registrerar de fyra verktygen
- `src/lib/ai/tools/{editFields,highlightFields,navigateForm,searchKnowledge}/` — tool-definitioner
- `src/lib/effect/services/FormService.ts` — `buildPromptContext` (system-prompt)
- `src/lib/effect/services/AIMistralProvider.ts` — Mistral-provider
- `src/lib/effect/services/FormKnowledgeService.ts` — RAG / ChromaDB
- `src/app/[locale]/form/[formId]/actions.ts` — `submitAndAnalyze` (analys-vägen)

**Klient**

- `src/components/chat/chat-provider.tsx` — `useChat`, transport, `onToolCall`
- `src/lib/ai/tools/clientRegistry.tsx` — klient-tool-registret
- `src/lib/ai/tools/{editFields,highlightFields,navigateForm}/client.tsx` — executors
- `src/components/chat/chat-widget.tsx` — chatt-UI (meddelanden, input)
- `src/hooks/use-field-state.tsx` / `use-field-handlers.tsx` — AI↔fält-bryggan

**Formulär**

- `src/forms/<id>/{schema,form,analyze}.ts`
- `src/forms/types.ts` — `Form`, `defineForm`, `AnalysisConfiguration`
- `src/lib/schemas/types.ts` — `formRegistry`, `FieldMeta`
- `src/lib/form-utils.ts` — `prepareFieldConfigs`, `prepareWizardPages`
