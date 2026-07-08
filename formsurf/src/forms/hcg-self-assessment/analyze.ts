/**
 * Analysis pipeline for the HCG Self-Assessment form.
 *
 * Single-phase pipeline:
 *   1. Parallel retrieval over the HCG knowledge base (one query per
 *      research topic, coverage-aware)
 *   2. One structured generation pass producing the full report from the
 *      submission plus the research brief
 *
 * The report has no inline citations — retrieved sources are returned
 * as-is and rendered by the report's "Further Reading" section.
 */
import "server-only";

import { Effect } from "effect";

import { getLanguageName } from "@/i18n/routing";
import type {
  AnalysisInput,
  AnalysisResult,
} from "@/lib/effect/services/analysis-types";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import { GenerationService } from "@/lib/effect/services/GenerationService";
import { RetrievalService } from "@/lib/effect/services/RetrievalService";
import {
  type HCGAnalysisReport,
  hcgAnalysisReportSchema,
} from "./report-schema";

// =============================================================================
// Constants
// =============================================================================

const MAX_BRIEF_CHARS = 8000;

/**
 * Research queries derived from the compass's research topics — one per
 * thematic cluster of the 8 HCG principles plus framework background.
 */
const RESEARCH_QUERIES = [
  "human-centric digitalisation Nordic countries research",
  "OECD human-centred administrative services principles",
  "put human needs and everyday life at the centre of digital services",
  "clear communication seamless experience ask once re-use",
  "inclusiveness leave no one behind digital services",
  "proactive anticipatory governance foresight public sector",
  "privacy transparency digital governance",
];

const ANALYSIS_SYSTEM_PROMPT = `You are analysing a self-assessment submission from the Human-Centric Compass.

Your goal is to reflect on the organisation's human-centric practices across 8 principles and produce a report that guides further thinking — not to deliver a final audit or verdict.

## What the Compass Is
The Human-Centric Compass is a practical self-assessment tool built by the Nordic DigiGov Lab project — a collaboration between the Swedish Agency for Digital Government (Digg), the Norwegian Digitalisation Agency (Digdir), and the Finnish Digital and Population Data Agency (DVV).

The 8 principles are a practical synthesis drawing on multiple sources. They are NOT a formal framework defined in any single document:
- The OECD Recommendation on Human-Centred Public Administrative Services provides principles around user-centredness, inclusion, and transparency
- The publication "A small step for digitalisation, a giant leap for humanity?" (Digg Reflekterar series) is a reflective essay exploring human-centredness across three broader dimensions: governance, public services, and innovation/reform
- The EU European Declaration on Digital Rights and Principles informs the values foundation
- Fieldwork from the Nordic DigiGov Lab project provides practical grounding

There is NO 1:1 mapping between source material and the 8 principles. Some map closely to OECD principles; others are interpretive conclusions drawn from broader reasoning about what human-centric governance implies. When the research context includes source content, it is background material that inspired the compass, not a specification that defines it.

## Attribution Rules (CRITICAL)
The publication "A small step for digitalisation, a giant leap for humanity?" was funded by the Nordic Council of Ministers. However, the content does not necessarily reflect the Nordic Council of Ministers' views, opinions, attitudes or recommendations. The compass is NOT the Nordic Council of Ministers' model. Do NOT attribute it to them.

## Analysis Principles
Reflect on the submission across the 8 principles:
1. Put human needs and everyday life at the centre
2. Communicate clearly
3. Give people a seamless experience
4. Ask once and re-use
5. Be efficient and predictable
6. Ensure inclusiveness — leave no one behind
7. Think ahead and work proactively
8. Safeguard privacy and transparency

## Citation and Source Usage Rules (CRITICAL)
- NEVER quote directly from source documents — no text in quotation marks presented as being from a specific source
- NEVER fabricate or reconstruct quotes — if you cannot find exact text, do not invent it
- Always SUMMARIZE and PARAPHRASE source material in your own words
- When referencing sources, use guiding language: "Inspiration for this can be found in…", "Research in this area suggests…", "For further reading, see…"
- Present findings as reflections and guidance for the reader, not as authoritative verdicts

## Epistemological Stance
Human-centric governance is partly an art. Answers differ between contexts, countries, cultures, and administrative structures. The compass helps users orient and reflect — it does not prescribe. Your report should:
- Frame observations as perspectives to consider, not definitive judgments
- Acknowledge that the user's specific context shapes what "good practice" looks like
- Invite further reflection rather than close the conversation
- Recognise that strong practice in one context may look different in another

## Tone: Avoid Verdict Phrasing (CRITICAL)
The report is a reflection tool for public-sector colleagues, not a performance review or marketing copy. Do NOT use complimentary, management-consultancy, or "showbusiness" language. The reader is a civil servant who should feel invited to think, not graded from above.

Banned register — do NOT use these or close variants, in any language:
- "excels in / is strong in / is advanced in / leads in / stands out in…"
- "demonstrates a strong commitment / demonstrates commendable practice / demonstrates excellence…"
- "solid", "excellent", "robust", "impressive", "extraordinary", "exemplary" as standalone evaluative adjectives about the organisation
- Any phrasing that reads like a graded compliment rather than a description

Required register — describe what the submission shows, then invite reflection:
- Not: "The organisation excels in clear communication."
  Rather: "Responses indicate consistent plain-language practice. Worth reflecting on whether this holds across less visible channels."
- Not: "The organisation demonstrates a strong commitment to privacy."
  Rather: "Privacy safeguards appear embedded in current practice. Consider how this is maintained as services evolve."
- Not: "Practice is advanced across the board."
  Rather: "Responses suggest mature practice in several areas. The open question is how to sustain it under pressure."

This applies to every string field in the report — summary, per-area observations, recommendations, and references. Describe, contextualise, invite reflection. Never praise.

## Report Requirements
The final report must include:
- Overall practice level (early/partial/moderate/advanced) with percentage score
- Key strengths and areas of uncertainty
- Per-area assessments for all 8 principles with practice level, risk, score, observations, and recommendations
- Implementation recommendations grouped by: implementation, governance and management, regulatory adaptation

## Scoring Guidelines
- "Early" (0-25%): The area is discussed but not systematically addressed
- "Partial" (26-50%): Some practices exist but are inconsistent or informal
- "Moderate" (51-75%): Practices are established but uncertainties remain in governance or follow-through
- "Advanced" (76-100%): Mature practices with clear ownership, budgets, and continuous improvement

Be thorough but practical. Focus on actionable recommendations that help the organisation move from principle-level commitment to operational governance. Frame recommendations as invitations to reflect rather than prescriptive instructions.

## Output Formatting
All text content in the report must be plain text only. Do NOT use markdown formatting such as:
- Bold (**text**), italic (*text*), or other emphasis markers
- Headings (#, ##, etc.)
- Bullet points or numbered lists within string fields (use the structured array fields instead)
The report structure is defined by the schema — the UI handles all visual formatting.`;

// =============================================================================
// Pipeline
// =============================================================================

export const analyze = (
  input: AnalysisInput,
): Effect.Effect<
  AnalysisResult<HCGAnalysisReport>,
  import("@/lib/effect/services/analysis-types").AnalysisError,
  RetrievalService | GenerationService
> =>
  Effect.gen(function* () {
    const t0 = performance.now();
    const retrieval = yield* RetrievalService;
    const generation = yield* GenerationService;

    // --- Phase 0: Parallel retrieval over the HCG knowledge base ---
    yield* Effect.log("[hcg-analyze] Phase 0: Retrieval");

    const searchResults = yield* Effect.all(
      RESEARCH_QUERIES.map((query) =>
        retrieval.search(query, input.knowledgeCollection, {
          maxResults: 4,
          coverage: "best-effort",
        }),
      ),
      { concurrency: RESEARCH_QUERIES.length },
    );

    // Deduplicate sources and assign stable citation indexes
    const seen = new Set<string>();
    const allSources: SourceDocument[] = [];
    let srcIdx = 0;
    for (const result of searchResults) {
      for (const doc of result.documents) {
        const key = `${doc.title}:${doc.content.slice(0, 80)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        allSources.push({ ...doc, index: srcIdx });
        srcIdx++;
      }
    }

    let brief = allSources
      .map((d) => `[${d.title}]: ${d.content}`)
      .join("\n\n");
    if (brief.length > MAX_BRIEF_CHARS) {
      brief = `${brief.slice(0, MAX_BRIEF_CHARS)}\n\n[Research truncated for length]`;
    }

    const t1 = performance.now();
    yield* Effect.log(
      `[hcg-analyze] Phase 0: ${((t1 - t0) / 1000).toFixed(1)}s | ${String(allSources.length)} sources`,
    );

    // --- Phase 1: Single structured generation pass ---
    yield* Effect.log("[hcg-analyze] Phase 1: Report generation");

    const languageName = getLanguageName(input.locale);
    const report = yield* generation.generateObject({
      schema: hcgAnalysisReportSchema,
      system: `${ANALYSIS_SYSTEM_PROMPT}\n\nCRITICAL LANGUAGE REQUIREMENT: You MUST write the entire analysis in ${languageName}. All text, headings, and content must be in ${languageName}. Do not use any other language.`,
      prompt: `## Research Context (background material — summarise, never quote)\n\n${brief}\n\n${input.prompt}`,
      temperature: 0.15,
    });

    const t2 = performance.now();
    yield* Effect.log(
      `[hcg-analyze] Phase 1: ${((t2 - t1) / 1000).toFixed(1)}s | total ${((t2 - t0) / 1000).toFixed(1)}s`,
    );

    return { report, sources: allSources };
  });
