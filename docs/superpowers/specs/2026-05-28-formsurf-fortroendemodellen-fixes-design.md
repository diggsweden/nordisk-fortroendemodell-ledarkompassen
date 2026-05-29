# Förtroendemodellen — kvarstående ändringar på /sjalvskattning

**Datum:** 2026-05-28
**Berörd sida:** `/sv/form/ai-risk-assessment` (slug: `sjalvskattning`)
**Källa:** Kundlista med 8 bekräftade ändringar som saknades i senaste deploy.

## Bakgrund

Förtroendemodellen-formuläret (`ai-risk-assessment`) på dataportal.se har 8 utestående redaktionella och strukturella fel. Stavfel (1–5) härstammar från originaltexten. Strukturproblemen (6–8) beror på överlappande frågor och en dubblerad sektionsrubrik som uppstod när formuläret växte.

## Beslut

| # | Item | Beslut |
|---|------|--------|
| 7 | Två överlappande missbruksfrågor | Ta bort `data-storage-misuse`. `data-sharing-misuse` täcker både organisatoriska och tekniska aspekter. |
| – | Översättningsomfattning för strukturella ändringar | Uppdatera alla 6 språk (sv/en/da/no/is/fi) — schemat är språkneutralt så messages-filerna måste synkroniseras. |

## Ändringar

### Texter (`messages/sv.json`)

| Plats | Före | Efter |
|-------|------|-------|
| `sections.system-info` | System information | Systeminformation |
| `fields.security-analysis.label` | Vet ni vilken vilken data… | Vet ni vilken data… |
| `fields.system-components.label` | …system och programvaraor… | …system och programvaror… |

Items 2 (`kan påverkar`) och 4 (`AI-sysemet`) löses indirekt eftersom deras fält tas bort.

### Schema (`schema.ts`)

1. Ta bort fältblocket `discrimination-analysis` (Juridik och etik). Bias täcks redan av `collection-bias` i Data-sektionen.
2. Ta bort fältblocket `data-storage-misuse` (Data-sektionen).
3. Flytta `security-analysis` till positionen direkt före `data-sharing-third-party`, byt `sectionKey` till `sections.data-security`.
4. Byt `data-sharing-third-party`s `sectionKey` till `sections.data-security`.

### Sektionsnycklar (alla 6 messages-filer)

Ersätt `data-security-1` och `data-security-2` med en enda `data-security`-nyckel som behåller den lokala översättningen ("Data- och informationssäkerhet" på svenska, motsvarande i övriga språk).

### Borttagna fält i messages-filer (alla 6)

Ta bort `fields.discrimination-analysis` och `fields.data-storage-misuse`.

### Tester

- `tests/helpers/test-data.ts`: ta bort `"discrimination-analysis": "yes"` och `"data-storage-misuse": "no"` ur `createMinimalFieldState()`.
- `tests/e2e/form-submit-analysis.spec.ts`: ta bort båda fältnamnen från `yesNoFields`-arrayen och uppdatera docstring (rad 11–15).

## Resulterande sektionsstruktur

```
1. Allmänt information      (orgnr, orgnamn, AI-systemnamn, AI-systeminfo, AI-systemtyp)
2. Juridik och etik          (8 fält — discrimination-analysis borttagen)
3. Systeminformation         (organisationsansvar, systemkomponenter)
4. Data- och informationssäkerhet (7 fält — security-analysis först, sedan
                                   data-sharing-third-party, data-sharing-misuse,
                                   data-availability, data-storage,
                                   data-protection-methods, data-retention,
                                   collection-bias)
5. Modell och utförande      (oförändrat)
6. Transparens och kontroll  (oförändrat)
```

## Verifiering

1. `pnpm typecheck` (i `formsurf/`)
2. `pnpm test` (Vitest enhetstester)
3. Visuell smoke-test: kör dev-server, öppna `/sv/form/ai-risk-assessment`, bekräfta sektionerna i ordning ovan och att typsnittsfel försvunnit.

## Påverkan på analyspipeline

Analyspipelinen (`analyze.ts`, `section-prompts.ts`, `section-schemas.ts`) använder `formData` som dynamiskt objekt — inga hårdkodade referenser till de borttagna fältnamnen finns. Inga ändringar krävs där.

## Utanför scope

- Startsidans introtext, knappetiketter ("Verifiering & analys", "Så fungerar AI-assistenten") — användaren anger att dessa redan är klara i tidigare deploy.
- Övriga språkliga förbättringar — endast de 8 specifika punkterna i kundens lista hanteras.
