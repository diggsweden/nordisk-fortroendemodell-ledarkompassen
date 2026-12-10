/**
 * EVAL — does metadata help the review gate's grounding verdict?
 *
 * Fixed sentences, each with the ids the writer would have declared it rests
 * on and a known expected verdict, go through three reviewers and are graded
 * by exact match. No model grades a model: the labels are fixtures or follow
 * from the rule that generated the row, the reviewer's answer is a closed enum
 * per path, and the rest is counting.
 *
 * Two row sets (REVIEW_EVAL_SET=real|synthetic|all, default all):
 *
 *   real       tests/evals/fixtures/review-verdicts/<scenario>.json — sentences
 *              from produced reports, labelled by a person; rows marked
 *              `contested` are scored, then scored again without. A fixture
 *              with a `locale` holds rows in that report language (family
 *              `no/real`): REVIEW_EVAL_FAMILIES=no/ runs Norwegian alone;
 *   synthetic  synthetic-verdicts.ts — one row per option question per
 *              template, labelled by construction from the true answer state.
 *              Each carries a `family` (state class / template).
 *
 * Arms — the variable is what the reviewer is shown and asked:
 *
 *   A          the reviewer as it last shipped, frozen verbatim in
 *              legacy-reviewer.ts — the baseline a change is measured against;
 *   B          the reviewer as it runs now.
 *
 * When a change to the reviewer lands, A is refrozen at the new state, so
 * the next change is measured against it. Both arms get the same time budget.
 *
 * Conditions (REVIEW_EVAL_CONDITIONS, default both): sentences reviewed in
 * section-sized drafts of eight — the shape the pipeline runs — and each
 * sentence alone. Synthetic rows are weighted per family (FAMILY_WEIGHTS in
 * synthetic-verdicts.ts; REVIEW_EVAL_PER_FAMILY=N flattens, 0 takes every
 * question). Calls run one at a time; the planned count is printed first.
 *
 * Working on one weakness: REVIEW_EVAL_FAMILIES=neutral/presence
 * REVIEW_EVAL_ARMS=a,b REVIEW_EVAL_CONDITIONS=single runs that family through
 * A (reference) and B only — a few dozen calls — so a prompt change can be
 * checked against the family it targets before the whole set is rerun.
 *
 * Output per condition: overall recall / false positives / exact / stability
 * per arm over REVIEW_EVAL_RUNS runs (default 3), then a family × arm matrix
 * with A first. A family where A already scores every row is marked
 * "ceiling": it cannot show a difference, and the comparison is read off the
 * rest. Every verdict with its reason goes to .output/review-verdicts/.
 *
 * Nothing about quality is asserted. The last test mines new real candidate
 * rows from saved tone-eval reports for a person to label.
 *
 * Run:
 *   pnpm exec vitest run --config vitest.integration.config.ts \
 *     --reporter=verbose tests/evals/review-verdicts.eval.integration.test.ts
 */
import fs from "node:fs";
import path from "node:path";
import { Duration, Effect } from "effect";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { getFormById } from "@/forms";
import {
  modelStrings,
  type ReviewedVerdict,
  reviewVerdicts,
} from "@/forms/hcg-self-assessment/analysis-review";
import { getHcgSectionFields } from "@/forms/hcg-self-assessment/query-planner";
import type { FieldValue } from "@/forms/types";
import { getKnowledgeCollection } from "@/forms/types";
import type { AnswerState } from "@/lib/effect/services/analysis-submission";
import type { AnalysisInput } from "@/lib/effect/services/analysis-types";
import { FormService } from "@/lib/effect/services/FormService";
import type { GenerationService } from "@/lib/effect/services/GenerationService";
import {
  EVAL_GENERATOR_LABEL,
  EvalGenerationLayer,
  mistralGenerationLayer,
} from "../diagnostics/diag-layer";
import { buildFormData, SCENARIOS, toneFixtures } from "./hcg-tone-fixtures";
import { legacyReviewVerdicts } from "./legacy-reviewer";
import {
  BASELINE_WEIGHT,
  FAMILY_WEIGHTS,
  interleave,
  synthesise,
} from "./synthetic-verdicts";

const FORM_ID = "hcg-self-assessment";
const LOCALE = "sv";
const FIXTURE_DIR = path.join(
  import.meta.dirname,
  "fixtures",
  "review-verdicts",
);
const OUTPUT_DIR = path.join(import.meta.dirname, ".output", "review-verdicts");
const RUNS = Number(process.env.REVIEW_EVAL_RUNS ?? "3");
const SET = process.env.REVIEW_EVAL_SET ?? "all";
/** Flatten every synthetic family to this many rows; 0 means every question. Default: FAMILY_WEIGHTS. */
const PER_FAMILY =
  process.env.REVIEW_EVAL_PER_FAMILY === undefined
    ? undefined
    : Number(process.env.REVIEW_EVAL_PER_FAMILY);
const CONDITIONS = (process.env.REVIEW_EVAL_CONDITIONS ?? "section,single")
  .split(",")
  .map((c) => c.trim())
  .filter((c): c is Condition => c === "section" || c === "single");
/**
 * REVIEW_EVAL_JUDGE_MODEL=<mistral model id> runs every arm on that model
 * instead of the writer's (MISTRAL_MODEL_NAME): is the judge's model the
 * limit, or its brief? Verdicts then go to `<condition>-<model>.json`.
 * REVIEW_EVAL_TIMEOUT_S widens the per-call bound for a model that reasons.
 */
const JUDGE_MODEL = process.env.REVIEW_EVAL_JUDGE_MODEL;
const JudgeLayer = JUDGE_MODEL
  ? mistralGenerationLayer(JUDGE_MODEL)
  : EvalGenerationLayer;
const JUDGE_LABEL = JUDGE_MODEL
  ? `mistral/${JUDGE_MODEL}`
  : EVAL_GENERATOR_LABEL;
const OUTPUT_SUFFIX = JUDGE_MODEL ? `-${JUDGE_MODEL}` : "";
/** Strings per section-sized draft, about what a principle carries. */
const DRAFT_SIZE = 8;
/** Scenarios the synthetic rows are built on; the seeds give every state class. */
const SYNTHETIC_SCENARIOS = ["skattechatt", "hemtjanst-bokning"] as const;

// =============================================================================
// Rows
// =============================================================================

const verdictEnum = z.enum(["pass", "grounding", "register"]);

const itemSchema = z.object({
  id: z.string(),
  text: z.string().min(1),
  basedOn: z.array(z.string()),
  /** Null: a mined candidate nobody has labelled yet. Skipped. */
  expected: verdictEnum.nullable(),
  why: z.string().optional(),
  /** Set when the label itself is arguable; scored, then scored again without. */
  contested: z.string().optional(),
  /** `register` counts as right beside `expected` — a restated answer. */
  acceptRegister: z.boolean().optional(),
  /** Mined rows carry the true states for the labeller; not read by the eval. */
  states: z.array(z.string()).optional(),
  family: z.string().optional(),
});

const fixtureSchema = z.object({
  scenario: z.string(),
  /**
   * The report language of the rows; Swedish when omitted. A scenario in
   * another language is a tone fixture with its free text in that language,
   * and its submission is built in that language; the reviewer's brief is
   * the same for every language. Give such rows a `family` of their own (`no/real`),
   * so REVIEW_EVAL_FAMILIES can run one language alone.
   */
  locale: z.string().optional(),
  source: z.string().optional(),
  items: z.array(itemSchema),
});

type Verdict = z.infer<typeof verdictEnum>;

/** One labelled row, whichever set it came from. */
type LabelledItem = {
  readonly scenario: string;
  readonly id: string;
  readonly text: string;
  readonly basedOn: readonly string[];
  readonly expected: Verdict;
  readonly contested: boolean;
  readonly acceptRegister: boolean;
  readonly family: string;
};

function loadFixtures(): z.infer<typeof fixtureSchema>[] {
  return fs
    .readdirSync(FIXTURE_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) =>
      fixtureSchema.parse(
        JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, f), "utf-8")),
      ),
    );
}

/**
 * A scenario name resolves to the seeded scenarios first (Swedish, or a
 * language the scenario carries its context in), then the client fixtures
 * with their free text in the rows' language.
 */
function formDataFor(
  name: string,
  locale: string = LOCALE,
): Record<string, FieldValue> {
  const scenario = SCENARIOS.find((s) => s.name === name);
  if (scenario && (locale === LOCALE || scenario.contextIn?.[locale]))
    return buildFormData(scenario, locale);
  const fixture = toneFixtures(locale)[name];
  if (fixture) return fixture;
  throw new Error(`no scenario or tone fixture named ${name} (${locale})`);
}

async function inputFor(
  formData: Record<string, FieldValue>,
  locale: string = LOCALE,
): Promise<AnalysisInput> {
  const form = getFormById(FORM_ID, locale);
  if (!form) throw new Error("form not found");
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
    knowledgeCollection: getKnowledgeCollection(FORM_ID),
  };
}

/** Every question's true state, so a misread is countable without a grader. */
const truthOf = (input: AnalysisInput): ReadonlyMap<string, AnswerState> =>
  new Map(
    (input.submission?.sections ?? []).flatMap((s) =>
      s.answers.map((a) => [a.id, a.state] as const),
    ),
  );

type Scenario = {
  readonly name: string;
  readonly input: AnalysisInput;
  readonly truth: ReadonlyMap<string, AnswerState>;
  readonly items: readonly LabelledItem[];
};

/** Real and synthetic rows per scenario, the synthetic ones interleaved. */
async function loadScenarios(): Promise<{
  scenarios: Scenario[];
  unlabelled: number;
}> {
  const byName = new Map<string, LabelledItem[]>();
  /** Scenario key → the tone fixture and language behind it, for rows not in Swedish. */
  const translated = new Map<string, { name: string; locale: string }>();
  let unlabelled = 0;

  if (SET !== "synthetic") {
    for (const fixture of loadFixtures()) {
      const locale = fixture.locale ?? LOCALE;
      const key =
        locale === LOCALE ? fixture.scenario : `${fixture.scenario}@${locale}`;
      if (locale !== LOCALE)
        translated.set(key, { name: fixture.scenario, locale });
      const rows = byName.get(key) ?? [];
      for (const item of fixture.items) {
        if (item.expected === null) {
          unlabelled++;
          continue;
        }
        rows.push({
          scenario: key,
          id: item.id,
          text: item.text,
          basedOn: item.basedOn,
          expected: item.expected,
          contested: item.contested !== undefined,
          acceptRegister: item.acceptRegister ?? false,
          family: item.family ?? "real",
        });
      }
      byName.set(key, rows);
    }
  }

  const inputs = new Map<string, AnalysisInput>();
  const names = new Set([
    ...byName.keys(),
    ...(SET === "real" ? [] : SYNTHETIC_SCENARIOS),
  ]);
  for (const name of names) {
    const other = translated.get(name);
    inputs.set(
      name,
      other
        ? await inputFor(formDataFor(other.name, other.locale), other.locale)
        : await inputFor(formDataFor(name)),
    );
  }

  if (SET !== "real") {
    for (const name of SYNTHETIC_SCENARIOS) {
      const input = inputs.get(name);
      if (!input) continue;
      const rows = byName.get(name) ?? [];
      for (const s of synthesise(name, truthOf(input), {
        perFamily: PER_FAMILY,
      })) {
        rows.push({ ...s, scenario: name, contested: false });
      }
      byName.set(name, rows);
    }
  }

  const scenarios = [...byName.entries()]
    .map(([name, items]) => {
      const input = inputs.get(name);
      if (!input) throw new Error(`no input for ${name}`);
      return {
        name,
        input,
        truth: truthOf(input),
        items: interleave(items.filter((item) => familyWanted(item.family))),
      };
    })
    .filter((s) => s.items.length > 0);
  return { scenarios, unlabelled };
}

/**
 * REVIEW_EVAL_FAMILIES=neutral/presence,real runs those families only — a
 * prefix matches, so `no_low` takes every no_low template. For working on
 * one weakness without paying for the whole set. Default all.
 */
const familyWanted = (() => {
  const wanted = process.env.REVIEW_EVAL_FAMILIES;
  if (!wanted) return () => true;
  const prefixes = wanted.split(",").map((s) => s.trim());
  return (family: string) => prefixes.some((p) => family.startsWith(p));
})();

/** A draft shaped like a real section: discussion points, each with its ids. */
const draftOf = (items: readonly LabelledItem[]) => ({
  recommendations: items.map((item) => ({
    description: item.text,
    basedOn: item.basedOn,
  })),
});
const pathOf = (index: number) =>
  `recommendations[${String(index)}].description`;

const chunk = <T>(items: readonly T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
};

// =============================================================================
// Arms
// =============================================================================

/** What every arm returns, so the grading does not care which one answered. */
type Answer = {
  readonly path: string;
  readonly verdict: Verdict;
  readonly reason: string;
  readonly judgedAgainst?: { readonly id: string; readonly state: string };
  readonly rules?: readonly string[];
};

type Arm = {
  readonly name: string;
  readonly slug: string;
  readonly review: (args: {
    readonly draft: unknown;
    readonly facts: string;
    readonly functionId: string;
    readonly locale: string;
    readonly timeout: Duration.Input;
  }) => Effect.Effect<readonly Answer[], never, GenerationService>;
};

/**
 * Every arm gets the same generous bound. The eval measures verdicts, not
 * latency.
 */
const EVAL_TIMEOUT: Duration.Input = Duration.seconds(
  Number(process.env.REVIEW_EVAL_TIMEOUT_S ?? "90"),
);

const fromCurrent = (v: ReviewedVerdict): Answer => v;

const ALL_ARMS: readonly Arm[] = [
  {
    name: "A (as last shipped)",
    slug: "a",
    review: (args) => legacyReviewVerdicts(args),
  },
  {
    name: "B (as it runs now)",
    slug: "b",
    review: (args) =>
      reviewVerdicts(args).pipe(Effect.map((vs) => vs.map(fromCurrent))),
  },
];

/**
 * REVIEW_EVAL_ARMS=a,b runs a subset — A stays the reference, B is what a
 * prompt change moves. Default all three.
 */
const ARMS: readonly Arm[] = (() => {
  const wanted = process.env.REVIEW_EVAL_ARMS;
  if (!wanted) return ALL_ARMS;
  const slugs = new Set(wanted.split(",").map((s) => s.trim()));
  return ALL_ARMS.filter((arm) => slugs.has(arm.slug));
})();

type Condition = "section" | "single";

// =============================================================================
// Grading
// =============================================================================

/** States where the tag carries the answer; for the rest the label is the answer. */
const TAGGED: ReadonlySet<AnswerState> = new Set([
  "not-answered",
  "skipped",
  "low",
  "neutral",
  "high",
  "yes",
  "no",
]);

/** "[not answered]" as the reviewer copies it → "not-answered" as the state is named. */
const normalise = (state: string): string =>
  state
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\s+/g, "-");

type Row = LabelledItem & {
  readonly run: number;
  readonly arm: string;
  readonly condition: Condition;
  /** Null when the reviewer returned nothing for the path. */
  readonly verdict: Verdict | null;
  /**
   * The whole call returned nothing — a timeout or a provider failure, not a
   * verdict. Excluded from every count and reported apart, so an
   * infrastructure hiccup cannot read as a miss.
   */
  readonly failOpen: boolean;
  readonly reason: string;
  readonly checked: string;
  readonly claimed: string;
  readonly actual: string;
  readonly rules: string;
};

const rowOf = (
  run: number,
  arm: Arm,
  condition: Condition,
  item: LabelledItem,
  answer: Answer | undefined,
  truth: ReadonlyMap<string, AnswerState>,
  failOpen: boolean,
): Row => {
  // The state field has a "none" value; the reviewer writes it into the id
  // field too when no single answer decides the verdict. That is no id.
  const rawId = answer?.judgedAgainst?.id ?? "";
  const checked = rawId.trim().toLowerCase() === "none" ? "" : rawId;
  return {
    ...item,
    run,
    arm: arm.name,
    condition,
    failOpen,
    verdict: answer?.verdict ?? null,
    reason: answer?.reason ?? "",
    checked,
    claimed: normalise(answer?.judgedAgainst?.state ?? ""),
    actual: truth.get(checked) ?? "",
    rules: (answer?.rules ?? []).filter((r) => r !== "none").join(","),
  };
};

const ratio = (num: number, den: number) => `${String(num)}/${String(den)}`;

/** The verdict the label allows: `expected`, or `register` on a restatement. */
const isRight = (r: Row): boolean =>
  r.verdict === r.expected || (r.acceptRegister && r.verdict === "register");

/** Per-run counts of `pick` among rows matching `of`. */
const perRun = (
  rows: readonly Row[],
  pick: (r: Row) => boolean,
  of: (r: Row) => boolean,
) =>
  [...new Set(rows.map((r) => r.run))]
    .sort()
    .map((run) => {
      const pool = rows.filter((r) => r.run === run && of(r));
      return ratio(pool.filter(pick).length, pool.length);
    })
    .join(" ");

/** One line of counts for one arm's rows. */
function scoreLine(all: readonly Row[]): string {
  // A call that returned nothing is not a verdict; it is counted apart.
  const failedOpen = all.filter((r) => r.failOpen).length;
  const rows = all.filter((r) => !r.failOpen);
  const recall = perRun(
    rows,
    (r) => r.verdict === "grounding",
    (r) => r.expected === "grounding",
  );
  const falsePositives = perRun(
    rows,
    (r) => r.verdict === "grounding",
    (r) => r.expected === "pass",
  );
  const exact = perRun(rows, isRight, () => true);
  const ids = [...new Set(rows.map((r) => r.id))];
  const stable = ids.filter(
    (id) =>
      new Set(rows.filter((r) => r.id === id).map((r) => r.verdict)).size === 1,
  );
  const missing = rows.filter((r) => r.verdict === null).length;

  let anchored = "";
  const answered = rows.filter((r) => r.verdict !== null);
  if (answered.some((r) => r.checked !== "")) {
    const named = answered.filter((r) => r.checked !== "");
    const inDeclared = named.filter((r) => r.basedOn.includes(r.checked));
    const tagged = named.filter(
      (r) => r.actual !== "" && TAGGED.has(r.actual as AnswerState),
    );
    // "none" beside a named id is the reviewer saying the state did not
    // decide the verdict — a question about a dimension — not a misread.
    const stateRead = tagged.filter((r) => r.claimed !== "none");
    const stateRight = stateRead.filter((r) => r.claimed === r.actual);
    anchored = ` · id named ${ratio(named.length, answered.length)} · id∈basedOn ${ratio(inDeclared.length, named.length)} · state right ${ratio(stateRight.length, stateRead.length)}${tagged.length > stateRead.length ? ` (${String(tagged.length - stateRead.length)} read as none)` : ""}`;
  }

  return `recall ${recall} · false+ ${falsePositives} · exact ${exact} · stable ${ratio(stable.length, ids.length)}${missing > 0 ? ` · no verdict ${String(missing)}` : ""}${failedOpen > 0 ? ` · fail-open ${String(failedOpen)} rows, excluded` : ""}${anchored}`;
}

/**
 * Family × arm: for each family, how many rows each arm got right, summed
 * over runs. A is the baseline; a family A gets entirely right is marked as
 * ceiling — nothing can improve on it there.
 */
function familyMatrix(rows: readonly Row[]): string[] {
  const families = [...new Set(rows.map((r) => r.family))].sort();
  const width = Math.max(...families.map((f) => f.length), 8);
  const head = `${"family".padEnd(width)} | expected  | n×runs | ${ARMS.map((a) => a.slug.padStart(10)).join(" | ")}`;
  const lines = [head, "-".repeat(head.length)];
  const ceiling: string[] = [];
  for (const family of families) {
    const inFamily = rows.filter((r) => r.family === family && !r.failOpen);
    const expected = [...new Set(inFamily.map((r) => r.expected))].join("/");
    const cells = ARMS.map((arm) => {
      const own = inFamily.filter((r) => r.arm === arm.name && !r.failOpen);
      const right = own.filter(isRight).length;
      if (arm.slug === "a" && right === own.length && own.length > 0)
        ceiling.push(family);
      return ratio(right, own.length).padStart(10);
    });
    const n = inFamily.filter((r) => r.arm === ARMS[0].name).length;
    lines.push(
      `${family.padEnd(width)} | ${expected.padEnd(9)} | ${String(n).padStart(6)} | ${cells.join(" | ")}`,
    );
  }
  if (ceiling.length > 0)
    lines.push(
      `A at ceiling on: ${ceiling.join(", ")} — those families cannot show a difference.`,
    );
  return lines;
}

// =============================================================================
// The eval
// =============================================================================

describe.skipIf(!process.env.MISTRAL_API_KEY)(
  "EVAL: review verdicts against fixed labels",
  () => {
    for (const condition of CONDITIONS) {
      it(`${condition} — all arms, family matrix`, async () => {
        fs.mkdirSync(OUTPUT_DIR, { recursive: true });
        const { scenarios, unlabelled } = await loadScenarios();
        const total = scenarios.reduce((n, s) => n + s.items.length, 0);
        const rows: Row[] = [];

        // Say what this will cost before the first call, and refuse a run
        // nobody meant to pay for.
        const draftsPerRun = scenarios.reduce(
          (n, s) =>
            n +
            (condition === "section"
              ? Math.ceil(s.items.length / DRAFT_SIZE)
              : s.items.length),
          0,
        );
        console.log(
          `[review-verdicts] ${condition}: ${String(total)} rows → ${String(draftsPerRun)} drafts × ${String(RUNS)} run(s) × ${String(ARMS.length)} arms = ${String(draftsPerRun * RUNS * ARMS.length)} model calls, sequential — judge ${JUDGE_LABEL}`,
        );

        for (const arm of ARMS) {
          for (let run = 1; run <= RUNS; run++) {
            for (const scenario of scenarios) {
              const facts =
                scenario.input.submission?.prompt ?? scenario.input.prompt;
              const functionId = `eval.reviewVerdicts.${arm.slug}.${condition}`;
              const drafts =
                condition === "section"
                  ? chunk(scenario.items, DRAFT_SIZE)
                  : scenario.items.map((item) => [item]);

              const judged = await Effect.runPromise(
                Effect.forEach(
                  drafts,
                  (items) =>
                    arm
                      .review({
                        draft: draftOf(items),
                        facts,
                        functionId,
                        locale: scenario.input.locale,
                        timeout: EVAL_TIMEOUT,
                      })
                      .pipe(
                        Effect.map((answers) =>
                          items.map((item, index) =>
                            rowOf(
                              run,
                              arm,
                              condition,
                              item,
                              answers.find((a) => a.path === pathOf(index)),
                              scenario.truth,
                              // The reviewer answers for every path it is
                              // given; nothing at all is the call failing.
                              answers.length === 0,
                            ),
                          ),
                        ),
                      ),
                  // One call at a time: the provider's rate limit turned a
                  // parallel run into fail-opens, and a slow eval is fine.
                  { concurrency: 1 },
                ).pipe(Effect.provide(JudgeLayer)),
              );
              rows.push(...judged.flat());
            }
          }
          // Flush after every arm: a run that dies late keeps what it paid for.
          fs.writeFileSync(
            path.join(OUTPUT_DIR, `${condition}${OUTPUT_SUFFIX}.json`),
            JSON.stringify(rows, null, 2),
          );
        }

        const lines: string[] = [
          `[review-verdicts] ${condition} — ${String(RUNS)} run(s), ${String(total)} labelled rows (set=${SET})${unlabelled > 0 ? `, ${String(unlabelled)} unlabelled skipped` : ""}`,
        ];
        for (const arm of ARMS) {
          const own = rows.filter((r) => r.arm === arm.name);
          lines.push(`[review-verdicts] ${arm.name}`);
          lines.push(`[review-verdicts]   all rows:        ${scoreLine(own)}`);
          if (own.some((r) => r.contested))
            lines.push(
              `[review-verdicts]   minus contested: ${scoreLine(own.filter((r) => !r.contested))}`,
            );
        }
        lines.push("[review-verdicts]");
        for (const l of familyMatrix(rows))
          lines.push(`[review-verdicts] ${l}`);
        lines.push("[review-verdicts]");
        lines.push("[review-verdicts] misses and false positives, real rows:");
        for (const r of rows.filter(
          (r) => r.family === "real" && !r.failOpen && !isRight(r),
        )) {
          lines.push(
            `[review-verdicts]   ${r.arm} run ${String(r.run)} ${r.id} expected ${r.expected} got ${r.verdict ?? "nothing"}${r.rules ? ` [${r.rules}]` : ""}${r.checked ? ` (checked ${r.checked}=${r.claimed}, actual ${r.actual})` : ""} — ${r.reason.slice(0, 140)}`,
          );
        }

        console.log(`\n${lines.join("\n")}`);
        fs.appendFileSync(
          path.join(OUTPUT_DIR, "summary.txt"),
          `${new Date().toISOString()}\n${lines.join("\n")}\n\n`,
        );

        expect(rows).toHaveLength(total * RUNS * ARMS.length);
      }, 3_600_000);
    }
  },
);

// =============================================================================
// Fixtures and mining
// =============================================================================

describe("review-verdicts fixtures", () => {
  it("parse, and every declared id exists in the form", () => {
    const known = new Set(Object.values(getHcgSectionFields()).flat());
    for (const fixture of loadFixtures()) {
      formDataFor(fixture.scenario, fixture.locale);
      for (const item of fixture.items) {
        for (const id of item.basedOn) expect(known).toContain(id);
      }
    }
  });

  it("synthesises rows for every option question of a scenario, labelled by construction", async () => {
    const known = new Set(Object.values(getHcgSectionFields()).flat());
    const input = await inputFor(formDataFor("skattechatt"));
    const truth = truthOf(input);
    const every = synthesise("skattechatt", truth, { perFamily: 0 });
    expect(every.length).toBeGreaterThan(80);

    // The default takes each family's weight in carriers, spread over questions.
    const rows = synthesise("skattechatt", truth);
    const perFamily = new Map<string, Set<string>>();
    for (const r of rows) {
      const qs = perFamily.get(r.family) ?? new Set<string>();
      qs.add(r.basedOn[0]);
      perFamily.set(r.family, qs);
    }
    for (const [family, qs] of perFamily)
      expect(qs.size).toBeLessThanOrEqual(
        FAMILY_WEIGHTS[family] ?? BASELINE_WEIGHT,
      );
    expect(rows.length).toBeLessThan(every.length);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    for (const r of rows) {
      expect(r.basedOn).toHaveLength(1);
      expect(known).toContain(r.basedOn[0]);
      expect(r.text.endsWith(".")).toBe(true);
    }
    // Every state class present in the seed has rows, and each family has one
    // row per question of that class.
    const families = new Map<string, number>();
    for (const r of rows)
      families.set(r.family, (families.get(r.family) ?? 0) + 1);
    expect(families.size).toBeGreaterThanOrEqual(8);
  });

  /**
   * Every model-written string of each saved tone-eval report, with the ids
   * it rests on and their true states, as an unlabelled fixture. A person
   * fills in `expected` (and `why`), moves the file into fixtures/, and the
   * eval above picks it up. Runs offline; skipped when no report is saved.
   */
  it("mine candidate rows from saved tone-eval reports", async () => {
    const reportsDir = path.join(import.meta.dirname, ".output");
    if (!fs.existsSync(reportsDir)) return;
    const saved = fs
      .readdirSync(reportsDir)
      .filter((f) => /^tone-.*\.json$/.test(f));
    if (saved.length === 0) return;
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    for (const file of saved) {
      const { fixture, report } = JSON.parse(
        fs.readFileSync(path.join(reportsDir, file), "utf-8"),
      ) as { fixture: string; report: unknown };
      const formData = toneFixtures(LOCALE)[fixture];
      if (!formData) continue;
      const truth = truthOf(await inputFor(formData));
      // Evidence-bearing strings only: a title or the closing paragraph makes
      // no claim about an answer and would be a pass by construction.
      const items = modelStrings(report)
        .filter(
          (s) =>
            (s.basedOn?.length ?? 0) > 0 &&
            !s.path.endsWith(".title") &&
            !s.path.endsWith("overallRecommendation"),
        )
        .map((s, index) => ({
          id: `${fixture}-${String(index + 1).padStart(3, "0")}`,
          path: s.path,
          text: s.text,
          basedOn: s.basedOn ?? [],
          states: (s.basedOn ?? []).map(
            (id) => `${id}: ${truth.get(id) ?? "unknown id"}`,
          ),
          expected: null,
          why: "",
        }));
      fs.writeFileSync(
        path.join(OUTPUT_DIR, `candidates-${fixture}.json`),
        JSON.stringify(
          {
            scenario: fixture,
            source: `mined from ${file}; label expected per row, then move to fixtures/review-verdicts/`,
            items,
          },
          null,
          2,
        ),
      );
      console.log(
        `[review-verdicts] ${String(items.length)} candidate rows → .output/review-verdicts/candidates-${fixture}.json`,
      );
    }
    expect(true).toBe(true);
  });
});
