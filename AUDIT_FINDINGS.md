# Audit Findings — Tracker

> Källa: [`audit-reports/2026-04-28-audit.md`](audit-reports/2026-04-28-audit.md) (gitignored). Denna fil är spårningstavla för åtgärdsarbetet.

**Övergripande status:** CONDITIONAL — 1 critical (C-003 TTS), 18 high, 17 medium, 12 low/info, 20 manual-review.
**Sista uppdatering:** 2026-04-30. Status nedgraderad efter att C-001 (key-läcka i git) verifierats vara felklassificerad — nycklarna var aldrig committade.

## Statuslegend

- 🔴 `open` — ej påbörjat
- 🟡 `in-progress` — pågående
- 🟢 `done` — klar (verifierad)
- ⚪ `n/a` — ej tillämpligt (designval / annan kontext)
- 🔵 `accepted-risk` — dokumenterad accepterad risk (kräver ADR)
- 🟣 `manual-review` — kräver dokument-/extern verifiering

---

## Aktiv batch — Critical

Vi börjar här. När Critical-listan är 🟢 går vi vidare till High.

### C-001 — Nycklar i tracked working-tree modifications (DOWNGRADED) 🟡

**Skill:** secrets-management
**Ägare:** _(TBD)_
**PR:** sanitization-batch (förberedd 2026-04-30)

**RÄTTELSE 2026-04-30:** Pre-flight-verifiering inför git history-purge avslöjade att nycklarna **aldrig committats**:

```
git log --all -G "T18PO5n" -G "sk_1ade29"  → empty
git show HEAD:livekit-service/.env         → bara public defaults
git stash list (× alla 4 stashes)          → ingen träff
```

Nycklarna fanns endast som **unstaged working-tree modifications** på utvecklar-maskinen, aldrig push:ade till remote. HEAD-versionen och hela git-historiken är ren. Ursprungligt audit-fynd byggde på `cat .env`-output som visar working-tree, inte HEAD — felaktig inferens.

**Verklig risk-nivå:** Hygien-fråga, inte data-breach. Working-tree-filer kan committas av misstag (`git add .`), screenshatas, eller läcka via `.DS_Store` / IDE-projekt-filer. Keys ska inte ligga i tracked filer på disk även om de aldrig nått remote.

**Reviderad checklist:**

- [x] **Sanering klar** (2026-04-30): `livekit-service/.env` + `.env.development` rensade från keys, header-konvention från formsurf appliceras, `.env.example` uppdaterat
- [x] `.gitignore` uppdaterat med `.env.local` / `.env.*.local`-mönster
- [ ] **Rotera Mistral-nyckeln** i Mistral console — fortfarande klokt (keys har levt på utvecklar-maskin i månader, ren hygien)
- [ ] **Rotera ElevenLabs-nyckeln** i ElevenLabs dashboard
- [ ] Sätt nya keys lokalt i `livekit-service/.env.local` (kopiera från `.env.example`)
- [ ] Uppdatera `formsurf/.env.local` med ny `MISTRAL_API_KEY` (nuvarande lokal fil har samma gamla key)
- [ ] Uppdatera Upsun-secrets via `upsun variable:update` (eller `:create`) för MISTRAL_API_KEY + ELEVEN_API_KEY
- [ ] Commit + push sanitization-PR:en (inget produktionsstopp — Upsun använder egen secret store)

**Inte längre nödvändigt:**
- ~~`git rm --cached`~~ — filerna har legitim public content, behåll trackade
- ~~Git history-purge (filter-repo/bfg)~~ — inget i historiken att purga
- ~~Force-push, team-koordination~~ — utgår

**Blockerar:** Inget längre — hygien-task som kan göras i normal PR-flow.

---

### C-002 — `.env`-mönster saknas i `.gitignore` 🔴

**Skill:** secrets-management · sdlc-process
**Ägare:** _(TBD)_
**PR:** _(ej skapad)_

Root-`.gitignore` har bara `.env.test`. Ingen generell `.env`/`.env.local`/`.env.development`-rad.

**Checklist:**

- [ ] Lägg till `.env`-mönster i root `.gitignore`:
  ```
  # Local environment files (use .env.example for templates)
  .env
  .env.local
  .env.development
  .env.development.local
  .env.production
  .env.production.local
  **/.env
  **/.env.local
  **/.env.development
  **/.env.development.local
  **/.env.production
  **/.env.production.local
  ```
- [ ] Verifiera att `.env.example`-filer är kvar (inte ignoreras felaktigt)
- [ ] Verifiera att `git status` är ren efter ändringen (ingen nyckelfil blir kvar trackad)

**Beroende:** Bör göras i samma PR som C-001 step 3.

---

### C-003 — TTS (ElevenLabs) bryter EU-suveränitetslöftet 🟡

**Skill:** ai-supply-chain-sovereignty · ai-system-compliance
**Ägare:** _(TBD — AI Architect + Procurement)_
**PR:** _(ej skapad)_

ElevenLabs är US-bolag (HQ NY). Default lagring utanför EU. EU-residens kräver Enterprise-plan med separat avtal. Detta står i konflikt med klientens uttryckliga krav på europeisk suveränitet på AI-tjänster.

#### Research-sammanfattning (2026-04-30, 3 parallella sub-agenter)

**Den centrala konflikten:** ingen leverantör har samtidigt (a) full EU-suveränitet utan Cloud Act-exponering, (b) produktionsklar svensk röst, och (c) ElevenLabs-Flash-jämförbar kvalitet med <300ms TTFA i april 2026.

| Kandidat | EU-suverän | Svenska | Streaming-TTFA | Kvalitet | Effort |
|---|---|---|---|---|---|
| **Piper (MIT) + KBLab NST sv (CC0)** | ✅ self-host | ✅ pre-trained | ~50–150ms (L4) | Medium (Google WaveNet-class) | S — dagar |
| **Azure Speech Sweden Central** | ⚠️ EU residens men US-parent ⇒ Cloud Act | ✅ 3 voices (Sofie/Mattias/Hillevi) | ~200–400ms | Hög | S — timmar |
| **Mistral Voxtral TTS** | ✅ fransk, ingen Cloud Act | ❌ saknas (EN/FR/DE/ES/IT/NL/PT/HI/AR) | ~90ms model | Hög | S — timmar (men deal-breaker pga svenska) |
| **Orpheus (Apache 2.0) + sv fine-tune** | ✅ self-host | 🔧 kräver fine-tune (50–300h speech-data) | 180–280ms (A100) | Hög (ElevenLabs-class) | M-L — 2–4v engineer + €2–4k GPU |
| **ElevenLabs Enterprise EU + Zero Retention** | ⚠️ EU storage men US-parent ⇒ Cloud Act | ✅ | <300ms | Hög | S — timmar (men Enterprise-pris, sales-call) |

**Diskvalificerade på licens:** XTTS v2 (CPML non-commercial efter Coqui-shutdown), F5-TTS (CC-BY-NC weights), Fish Speech (paid-only), Bark (CC-BY-NC), `OHF-Voice/piper1-gpl` fork (GPL-3.0 contagion).
**Diskvalificerade på språk:** OVHcloud TTS (en/es/de/it), Speechmatics TTS (en-only), Inworld TTS, Aleph Alpha (ingen TTS-produkt), Kokoro / MeloTTS / Parler-TTS (saknar svenska).
**Diskvalificerade på residens:** Cartesia (ingen verifierad EU-region), AWS Polly EU & Google Cloud TTS EU (Cloud Act, ingen fördel över Azure).

#### Decision-tree

```
Vad är klientens position på Cloud Act / US-parent-exponering?

├── "Acceptabel om dokumenterad i risk-register" (vanligast)
│   → Path AZURE: byt till Azure Speech Sweden Central
│      • Svenska klart, produktionskvalitet, officiell LiveKit-plugin
│      • 1–2 dagar implementation, plug-and-play med plugin-azure
│      • Måste pin:a region: AZURE_SPEECH_REGION=swedencentral
│      • Cost: $16/M chars Neural, $22 Neural HD
│
└── "Inte acceptabel — vi måste vara fullt EU-sovereign"
    │
    ├── Acceptabel kvalitet = Google WaveNet-class (inte ElevenLabs)?
    │   → Path PIPER: self-host Piper + KBLab NST sv
    │      • 100% MIT/CC0, ingen leverantörs-lock-in
    │      • Deploy: Scaleway L4 (~€450/mån always-on, mindre vid scale-to-zero)
    │      • Cost: ~€0.22/M chars (200–400× billigare än ElevenLabs)
    │      • Effort: ~3–5 dagar (custom LiveKit-plugin eller anpassa
    │        livekit-plugins-piper-tts)
    │      • Endast 1 svensk röst tillgänglig
    │
    └── Måste ha ElevenLabs-class kvalitet?
        → Path ORPHEUS: self-host Orpheus + svensk fine-tune
           • Apache 2.0 hela vägen, voice-cloning OK
           • Effort: 2–4 veckors engineer + €2–4k GPU för fine-tune
           • Behöver A100/H100 i prod (~€2.20–4/timme)
           • Cost: ~€4/M chars
           • 100–300h svensk speech-data behövs (Common Voice SV ~30h gratis,
             RixVox parlamentsdata ~200h, KBLab-corpora)
```

#### Strategisk rekommendation

**Tvåstegsplan rekommenderas:**

1. **Tactical NOW (denna sprint):** Path PIPER + KBLab NST Swedish — fixar audit-fyndet, ger 100% EU-suveränitet, kostar nästan ingenting. Acceptera lägre kvalitet som baseline.
2. **Bygg `TtsProvider`-abstraktion** så swap är trivialt — referera `livekit-service/node_modules/@livekit/agents/dist/tts/tts.d.ts` (`abstract class TTS`-kontrakt).
3. **Strategic 6–12 mån:**
   - **Om kvaliteten räcker:** stanna på Piper, monitorera Mistral Voxtral för svenska (~H2 2026 enligt deras kadens) — bytet blir då 1 rad i agent.ts.
   - **Om kvaliteten inte räcker:** sätt igång Orpheus-fine-tune-spåret. Behåll Piper som fallback.
4. **Endast om PIPER-kvaliteten visar sig oacceptabel i klient-test:** överväg Path AZURE som kompromiss, dokumentera Cloud Act-risken explicit i klientens risk-register.

**Inte rekommenderat:** ElevenLabs Enterprise (löser inte Cloud Act, kostar mer), AWS Polly EU / Google Cloud TTS EU (ingen fördel över Azure men samma kompromiss).

#### Beslut & nästa steg

- [ ] **Beslutsmöte:** Klientens position på Cloud Act vs. lokal kvalitetsacceptans?
- [ ] **Om Path PIPER väljs:**
  - [ ] Provisioning: Scaleway L4 (Paris/Amsterdam) eller OVHcloud L4 (Gravelines)
  - [ ] Bygg custom LiveKit TTS-plugin (~3–5 dagar, mall: `node_modules/@livekit/agents-plugin-openai/dist/tts.js`, ~110 rader)
  - [ ] Modifiera `livekit-service/src/agent.ts:142-147` för att swap:a ElevenLabs → Piper
  - [ ] A/B-testa kvalitet mot ElevenLabs-baseline med samma prompts
  - [ ] Latens-mätning via `TTSMetrics.ttfbMs` (redan instrumenterat i `agent.ts:162-165`)
- [ ] **Om Path AZURE väljs:**
  - [ ] Provisioning: Azure Speech Resource i Sweden Central med customer-managed key
  - [ ] Installera `@livekit/agents-plugin-azure` (verifiera Node-paritet — researchen flaggar att den ev. bara finns för Python)
  - [ ] Sätt `AZURE_SPEECH_REGION=swedencentral` i `.upsun/config.yaml`
  - [ ] Dokumentera Cloud Act-residual-risk i klientens risk-register
- [ ] Skapa godkänd-leverantörslista (`docs/approved-ai-providers.md`) — se H-901
- [ ] Säkra DPA med vald leverantör (utgår om Path PIPER) — se H-902
- [ ] Uppdatera `docs/VOICE-INTEGRATION.md` med valt arkitekturbeslut + ADR

**Separat: STT-frågan kvarstår** — Voxtral fungerar inte för svenska. Behandlas i samma beslutsmöte (kandidater: OVHcloud Whisper-large-v3-turbo, Speechmatics SV, KBLab self-hosted, vänta på Voxtral SV).

---

## Pending batch — High (18)

Påbörjas när Critical är 🟢. Sorterad per skill för översikt.

### authentication-authorization

- 🔵 H-502 — IDOR på `/api/results/[uuid]/pdf` (UUID-entropy är enda access control). Skriv ADR + verifiera UUID-läckvektorer.

### sdlc-process

- 🔴 H-101 — `.github/CODEOWNERS` saknas
- 🟣 H-102 — branch protection på `main` (kräver `gh api`)
- 🔴 H-103 — `.github/pull_request_template.md` med AI-kod-attest saknas

### secrets-management

- 🔴 H-201 — gitleaks (eller trufflehog) som pre-commit + CI

### dependency-supply-chain

- 🔴 H-301 — Dependabot (`.github/dependabot.yml`) saknas
- 🔴 H-302 — SBOM-generering i CI (syft / cyclonedx)

### secure-coding-patterns

- 🔴 H-401 — SAST-skanning (semgrep / CodeQL) i CI

### testing-quality-gates

- 🔴 H-601 — Coverage-tröskel höjs från 30 → 60% inom 30d, 70% inom 90d

### accessibility-wcag

- 🔴 H-701 — `@axe-core/playwright` + axe-CI-steg

### ai-system-compliance

- 🔴 H-801 — AIIA-dokument enligt AIIA-rutin
- 🔴 H-802 — Model card per deployerad modell
- 🟣 H-803 — Prompt/output-trace-loggning utan PII (utvärdera mot OTEL spans)

### ai-supply-chain-sovereignty

- 🔴 H-901 — Riv eller feature-flagga-off OpenAI-vägen (`@chroma-core/openai` aktivt importerat)
- 🟣 H-902 — DPA med varje AI-leverantör

### observability-incident-response

- 🔴 H-1001 — `SECURITY.md` med disclosure-policy
- 🟢 H-1002 — Loggning utan PII (kommer lösas av C-001-rotation, sätts som "blocked-by-C-001")

---

## Pending — Medium (17)

Adresseras efter High-listan. Se [`audit-reports/2026-04-28-audit.md`](audit-reports/2026-04-28-audit.md) för fullständig lista. Kärna:

- M-101 secret-scan + typecheck i pre-commit
- M-301 patcha `uuid` (>=14), `postcss` (>=8.5.10) — `pnpm up` för transitive
- M-401 fail-loudly om `VALKEY_HOST` saknas i prod (proxy.ts:63 nuvarande tyst fallback)
- M-601 Codecov-integration
- M-701 publicera tillgänglighetsredogörelse
- M-801 EU AI Act risk-klassificering
- M-901 godkänd-leverantörsmanifest
- … (fler i full rapport)

---

## Pending — Low/Info (12) + Manual-Review (20)

Adresseras kvartalsvis / vid passande tillfälle. Se full rapport.

---

## Loggrad

| Datum | Vad | PR/commit |
|---|---|---|
| 2026-04-28 | `/audit` körd, full rapport genererad | (lokalt, audit-reports/ är gitignored) |
| 2026-04-29 | H-501 omklassificerad → N/A (designval: anonym app utan auth) | (denna fil + audit-rapport) |
| 2026-04-30 | Tracker skapad, batch 1 = Critical (C-001, C-002, C-003) | _(denna commit)_ |
| 2026-04-30 | C-003 TTS-research klar (3 sub-agenter: managed / open-source / LiveKit-integration). Shortlist + decision-tree etablerad. Status → 🟡 (väntar beslut). | _(denna fil)_ |
| 2026-04-30 | C-001 nedgraderad: pre-flight-verifiering inför history-purge visade att nycklarna aldrig committades (fanns bara som working-tree modifications). Sanitization-PR förberedd som hygien-åtgärd. Ingen history-purge behövs. | _(denna fil)_ |
