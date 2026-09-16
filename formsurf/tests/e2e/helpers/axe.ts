import { AxeBuilder } from "@axe-core/playwright";
import { type Page, test } from "@playwright/test";

// axe-core is a transitive dependency and pnpm does not hoist it, so the
// result types are derived from the builder rather than imported.
type Results = Awaited<ReturnType<AxeBuilder["analyze"]>>;
type Violation = Results["violations"][number];

/**
 * axe-core against the rendered page, on its defaults.
 *
 * Deliberately unconfigured: no `withTags`, no `withRules`, no `exclude`.
 * Each of those is an allowlist, and an allowlist here would silently narrow
 * the audit. Defaults mean every rule axe ships enabled — WCAG 2.x A/AA plus
 * Deque's best-practice rules — minus `experimental` and AAA, which ship
 * disabled. Measured on every audited state, the defaults report zero
 * violations and the Next.js dev overlay adds no noise, so there is nothing
 * to carve out. If a rule ever has to be disabled, do it with a comment
 * saying why, and prefer fixing the page.
 *
 * Complements `helpers/contrast.ts`, which keeps what axe cannot do: drive
 * keyboard focus and measure the painted ring (1.4.11), and check a token
 * against every background it can land on.
 */
export function axe(page: Page) {
  return new AxeBuilder({ page });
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
 * Incomplete means the rule ran but could not decide — symbol-only content it
 * will not judge as text, text over a gradient or image, an id reference axe
 * cannot resolve, content in an inaccessible frame. Not a violation, not a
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
