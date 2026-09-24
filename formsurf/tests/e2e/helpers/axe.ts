import { AxeBuilder } from "@axe-core/playwright";
import { type Page, test } from "@playwright/test";

// axe-core is a transitive dependency and pnpm does not hoist it, so the
// result types are derived from the builder rather than imported.
type Results = Awaited<ReturnType<AxeBuilder["analyze"]>>;
type Violation = Results["violations"][number];

/**
 * `color-contrast` check options: axe-core 4.13.0 defaults with one change,
 * `ignoreUnicode: false`.
 *
 * By default axe declines to judge an element whose visible text is only
 * symbols, emoji or other non-BMP characters (`messageKey: nonBmp`) and files
 * it as "incomplete". The reports use a text glyph (✓) as a list bullet, so
 * every run carried five undecided nodes that nobody could act on. With the
 * flag off axe measures such glyphs as text at 4.5:1, stricter than the 3:1
 * a graphic would get, so this only ever tightens.
 *
 * Run options replace the check's whole options object rather than merging,
 * so every default is repeated here. Copied from the `color-contrast` rule
 * definition in axe-core 4.13.0; compare on upgrade.
 */
const COLOR_CONTRAST_OPTIONS = {
  rules: {
    "color-contrast": {
      checks: {
        "color-contrast": {
          options: {
            ignoreUnicode: false,
            ignoreLength: false,
            ignorePseudo: false,
            boldValue: 700,
            boldTextPt: 14,
            largeTextPt: 18,
            contrastRatio: {
              normal: { expected: 4.5 },
              large: { expected: 3 },
            },
            pseudoSizeThreshold: 0.25,
            shadowOutlineEmMax: 0.2,
            textStrokeEmMin: 0.03,
          },
        },
      },
    },
  },
};

/**
 * axe-core against the rendered page, on its defaults.
 *
 * No `withTags`, no `withRules`, no `exclude`. Each of those is an allowlist,
 * and an allowlist here would silently narrow the audit. Defaults mean every
 * rule axe ships enabled — WCAG 2.x A/AA plus Deque's best-practice rules —
 * minus `experimental` and AAA, which ship disabled. The one configured
 * value, `COLOR_CONTRAST_OPTIONS`, makes a rule stricter, never looser.
 * Measured on every audited state, this reports zero violations and the
 * Next.js dev overlay adds no noise, so there is nothing to carve out. If a
 * rule ever has to be disabled, do it with a comment saying why, and prefer
 * fixing the page.
 *
 * Complements `helpers/contrast.ts`, which keeps what axe cannot do: drive
 * keyboard focus and measure the painted ring (1.4.11), and check a token
 * against every background it can land on.
 */
export function axe(page: Page) {
  // The per-check shape is read by axe.run (getCheckOption) but is not in the
  // published RunOptions type, which only knows `enabled`.
  return new AxeBuilder({ page }).options(
    COLOR_CONTRAST_OPTIONS as unknown as Parameters<AxeBuilder["options"]>[0],
  );
}

/** One readable block per violation, so a failure names the element to fix. */
export function formatViolations(violations: Violation[]): string {
  return violations
    .map((v) => {
      const nodes = v.nodes
        .map(
          (n) =>
            `    ${n.target.join(" ")}\n      ${n.failureSummary?.replace(/\n/g, "\n      ") ?? ""}`,
        )
        .join("\n");
      return `[${v.impact}] ${v.id}: ${v.help}\n  ${v.helpUrl}\n${nodes}`;
    })
    .join("\n\n");
}

/**
 * Surface axe's "incomplete" results without failing on them.
 *
 * Incomplete means the rule ran but could not decide — text over a gradient
 * or image, an id reference axe cannot resolve, content in an inaccessible
 * frame. Not a violation, not a
 * pass. Each rule with incomplete nodes is recorded as a test annotation (HTML
 * report) and printed to stdout with every node's selector, markup and axe's
 * reason, so the CI log alone says which element and why. Every terminal
 * reporter echoes stdout; neither `list` nor `github` prints annotations. On
 * GitHub Actions the block is a `::notice` workflow command and lands in the
 * job's annotations, where a growing list gets noticed while the run stays
 * green on things nobody can assert.
 */
export function noteIncomplete(results: Results) {
  for (const entry of results.incomplete) {
    const count = `${entry.nodes.length} node${entry.nodes.length === 1 ? "" : "s"}`;
    const summary = `${entry.id}: ${entry.help} (${count}) ${entry.helpUrl}`;
    const nodes = entry.nodes.map((n) => {
      const check = n.any[0] ?? n.all[0] ?? n.none[0];
      const reason = check
        ? ` — ${String(check.data?.messageKey ?? check.id)}: ${check.message}`
        : "";
      return `  ${n.target.join(" ")}  ${n.html.replace(/\s+/g, " ").slice(0, 160)}${reason}`;
    });
    const description = [summary, ...nodes].join("\n");
    test.info().annotations.push({ type: "axe-incomplete", description });

    const title = `axe-incomplete · ${test.info().title}`;
    console.log(
      process.env.GITHUB_ACTIONS
        ? // Workflow commands are single-line; %0A is the escaped newline.
          `::notice title=${title}::${description.replace(/\n/g, "%0A")}`
        : `[${title}]\n${description}`,
    );
  }
}
