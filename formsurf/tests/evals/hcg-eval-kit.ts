/**
 * What the HCG evals share: the input a submission becomes, the knowledge
 * base a run needs, a generated report, and the two defects code can count
 * without a model — a discussion point with no body, and a sentence printed
 * twice.
 */
import { Effect, Layer } from "effect";

import { getFormById } from "@/forms";
import { analyze } from "@/forms/hcg-self-assessment/analyze";
import type { HCGAnalysisReport } from "@/forms/hcg-self-assessment/report-schema";
import type { FieldValue } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import type { AnalysisSubmission } from "@/lib/effect/services/analysis-submission";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { FormKnowledgeService } from "@/lib/effect/services/FormKnowledgeService";
import { FormService } from "@/lib/effect/services/FormService";
import {
  DiagRetrievalLayer,
  EvalGenerationLayer,
} from "../diagnostics/diag-layer";

export const HCG_FORM_ID = "hcg-self-assessment";
export const HCG_COLLECTION = getKnowledgeCollection(HCG_FORM_ID);

export type FormData = Record<string, FieldValue>;
export type HcgInput = AnalysisInput & {
  readonly submission: AnalysisSubmission;
};

/** The analysis input a submission becomes, in the report's language. */
export async function hcgInput(
  formData: FormData,
  locale: string,
): Promise<HcgInput> {
  const form = getFormById(HCG_FORM_ID, locale);
  if (!form) throw new Error("form not found");

  // An invalid answer value would print as a raw key, and the run would
  // measure the wrong thing.
  const validation = form.schema.safeParse(formData);
  if (!validation.success) {
    throw new Error(
      `not a valid submission: ${JSON.stringify(validation.error.issues)}`,
    );
  }

  const submission = await Effect.runPromise(
    FormService.use((service) =>
      service.buildAnalysisSubmission(form, formData, locale),
    ).pipe(Effect.provide(FormService.layer)),
  );
  return {
    formData,
    prompt: submission.prompt,
    submission,
    locale,
    knowledgeCollection: HCG_COLLECTION,
  };
}

/**
 * The knowledge base, ingested into the evals' own namespace. For a
 * `beforeAll`: slow on a cold collection, seconds once the hashes match.
 */
export async function ingestHcgKnowledge(): Promise<void> {
  if (process.env.CHROMA_COLLECTION_PREFIX !== "diag-") {
    throw new Error(
      "evals must run namespaced — set CHROMA_COLLECTION_PREFIX=diag- in formsurf/.env.test",
    );
  }
  await Effect.runPromise(
    Effect.gen(function* () {
      const knowledge = yield* FormKnowledgeService;
      if (!(yield* knowledge.checkHealth())) {
        return yield* Effect.die(
          new Error("ChromaDB unreachable — run: docker compose up -d chroma"),
        );
      }
      yield* knowledge.ingestFormKnowledge(HCG_FORM_ID);
    }).pipe(Effect.provide(DiagRetrievalLayer)),
  );
}

/** A real report from the pipeline, on the evals' writer. */
export async function generateReport(
  input: AnalysisInput,
): Promise<{ readonly report: HCGAnalysisReport; readonly latencyMs: number }> {
  const started = performance.now();
  const result = await Effect.runPromise(
    analyze(input).pipe(
      Effect.provide(Layer.mergeAll(DiagRetrievalLayer, EvalGenerationLayer)),
    ),
  );
  return { report: result.report, latencyMs: performance.now() - started };
}

// =============================================================================
// Defects code can count
// =============================================================================

/** Every string of the report a reader sees as prose, with its path. */
function proseOf(report: HCGAnalysisReport): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  const walk = (value: unknown, at: string, key?: string) => {
    if (typeof value === "string") {
      if (key !== "keyObservations" && key !== "areaName")
        out.push({ path: at, text: value });
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        walk(item, `${at}[${String(index)}]`, key);
      });
    } else if (value && typeof value === "object") {
      for (const [nested, item] of Object.entries(value)) {
        walk(item, at ? `${at}.${nested}` : nested, nested);
      }
    }
  };
  walk(report, "");
  return out;
}

/** Paths of discussion points whose body is empty or a few words. */
export const emptyBodies = (report: HCGAnalysisReport): string[] =>
  proseOf(report)
    .filter(
      ({ path, text }) =>
        /\.description$/.test(path) && text.trim().length < 25,
    )
    .map(({ path }) => path);

/** Sentences of some length that the report prints more than once. */
export function repeatedSentences(report: HCGAnalysisReport): string[] {
  const printed = new Map<string, string>();
  const repeated: string[] = [];
  // A collected point is a digest and may repeat a question as its title.
  const digestTitle =
    /^implementationRecommendations\[\d+\]\.actions\[\d+\]\.title$/;
  for (const { path, text } of proseOf(report)) {
    if (digestTitle.test(path)) continue;
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      const key = sentence
        .toLowerCase()
        .replace(/[\s.,;:!?”“"]+/g, " ")
        .trim();
      if (key.length < 60) continue;
      const first = printed.get(key);
      if (first) repeated.push(`${first} = ${path}: ${sentence}`);
      else printed.set(key, path);
    }
  }
  return repeated;
}

export const wordCount = (report: HCGAnalysisReport): number =>
  proseOf(report)
    .map(({ text }) => text)
    .join(" ")
    .split(/\s+/).length;
