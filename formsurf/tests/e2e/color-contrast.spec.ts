import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { skipAssistantIntro } from "./helpers/assistant-intro";
import { findContrastViolations, resolveRatio } from "./helpers/contrast";

/**
 * WCAG 2.2 AA colour contrast (HCG-39, HCG-50).
 *
 * These failures shipped because nothing measured them: ACCESSIBILITY.md
 * claimed CI ran axe assertions, and no such dependency or spec existed. This
 * is that missing guard — see helpers/contrast.ts for why it is hand-rolled
 * rather than axe-core.
 */

/**
 * Every route that paints product UI.
 *
 * `defaultLocale` is "en" with `localePrefix: "as-needed"`, so English paths
 * carry no prefix, and `/about` is pathname-mapped to `/privacy-policy` in
 * English (see i18n/routing.ts).
 */
const PAGES = [
  {
    name: "form info (hcg-self-assessment)",
    path: "/form/hcg-self-assessment",
  },
  { name: "form info (ai-risk-assessment)", path: "/form/ai-risk-assessment" },
  {
    name: "wizard (hcg-self-assessment)",
    path: "/form/hcg-self-assessment/form",
  },
  {
    name: "wizard (ai-risk-assessment)",
    path: "/form/ai-risk-assessment/form",
  },
  { name: "privacy policy", path: "/privacy-policy" },
];

test.describe("colour contrast", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  for (const { name, path } of PAGES) {
    test(`${name} has no text below its AA threshold`, async ({ page }) => {
      await skipAssistantIntro(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      const violations = await findContrastViolations(page);

      expect(
        violations,
        violations
          .map(
            (v) =>
              `${v.ratio}:1 (needs ${v.required}:1) — ${v.foreground} on ${v.background}` +
              ` at ${v.fontSizePx}px${v.bold ? " bold" : ""}\n    ${v.selector}\n    "${v.text}"`,
          )
          .join("\n\n"),
      ).toEqual([]);
    });
  }

  /**
   * The analysis report, rendered through the dev preview.
   *
   * Worth its own case: the report components carry most of the status
   * colours, and they are the one surface a normal run never reaches — a live
   * /results/<uuid> needs credentials, a wizard submission and an unexpired
   * Valkey entry. Checking it caught seven violations the page walk on the
   * wizard could not see, all from --digg-orange-100 used as text (2.39 on
   * its own badge tint, 2.63 as the large score number).
   *
   * The fixture is copied into `dev-reports/`, which is gitignored, so the
   * committed copy under `fixtures/` is the source of truth.
   */
  test("the analysis report has no text below its AA threshold", async ({
    page,
  }) => {
    const fixture = "report-contrast.json";
    const dir = path.join(process.cwd(), "dev-reports");
    await mkdir(dir, { recursive: true });
    await copyFile(
      path.join(import.meta.dirname, "fixtures", fixture),
      path.join(dir, fixture),
    );

    const response = await page.goto(`/dev/report?file=${fixture}`);
    // The preview route is development-only; against a production-like server
    // (PLAYWRIGHT_BASE_URL) it 404s and there is nothing to measure here.
    test.skip(response?.status() === 404, "/dev/report is development-only");
    await page.waitForLoadState("networkidle");

    // Guard against measuring an error page and calling it clean.
    await expect(page.locator("h1").first()).not.toHaveText(/couldn.t load/i);

    const violations = await findContrastViolations(page);
    expect(
      violations,
      violations
        .map(
          (v) =>
            `${v.ratio}:1 (needs ${v.required}:1) — ${v.foreground} on ${v.background}` +
            ` at ${v.fontSizePx}px${v.bold ? " bold" : ""}\n    ${v.selector}\n    "${v.text}"`,
        )
        .join("\n\n"),
    ).toEqual([]);
  });

  /**
   * 1.4.11 for the focus ring. Asserted token-against-token: the ring is drawn
   * outside the control, so the colour it meets is whichever of the three page
   * backgrounds the control sits on, and all three have to clear 3:1.
   */
  test("the focus ring clears 3:1 on every page background", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await page.goto("/form/hcg-self-assessment/form");

    for (const background of ["--white", "--digg-bg", "--digg-background"]) {
      const measured = await resolveRatio(page, "--ring", background);
      expect(
        measured,
        `--ring against ${background} measured ${measured}:1`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  /**
   * Every focusable control, measured where it actually sits.
   *
   * The token test above only covers the three page backgrounds, and that is
   * not the whole story: the chat header is a fourth surface
   * (--digg-green-100), and the default ring measured 1.03 against it —
   * invisible — while every token-level assertion stayed green. Walking the
   * real tab order is what catches a control on a surface nobody listed.
   */
  test("every focusable control paints an indicator clearing 3:1", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await page.goto("/form/hcg-self-assessment/form");
    await page.waitForLoadState("networkidle");

    const weak: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      await page.keyboard.press("Tab");
      await page
        .evaluate(() =>
          Promise.all(
            (document.activeElement?.getAnimations() ?? []).map(
              (a) => a.finished,
            ),
          ).then(() => undefined),
        )
        .catch(() => undefined);

      const finding = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        // Next.js dev tooling injects its own controls; not our UI.
        if (el.tagName.toLowerCase().startsWith("nextjs-")) return null;

        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d", {
          willReadFrequently: true,
        }) as CanvasRenderingContext2D;
        ctx.globalCompositeOperation = "copy";
        const rgba = (v: string) => {
          ctx.fillStyle = "rgba(0,0,0,0)";
          ctx.fillStyle = v;
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          return [d[0], d[1], d[2], d[3] / 255];
        };
        const lum = ([r, g, b]: number[]) => {
          const ch = (c: number) => {
            const s = c / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
        };
        const cr = (a: number[], b: number[]) => {
          const [hi, lo] =
            lum(a) > lum(b) ? [lum(a), lum(b)] : [lum(b), lum(a)];
          return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
        };

        // From the PARENT: the ring is drawn outside the control, so it meets
        // the page, not the control's own fill.
        let node: Element | null = el.parentElement;
        let bg: number[] = [255, 255, 255, 1];
        while (node) {
          const c = rgba(getComputedStyle(node).backgroundColor);
          if (c[3] === 1) {
            bg = c;
            break;
          }
          node = node.parentElement;
        }

        const cs = getComputedStyle(el);
        const ratios: number[] = [];

        if (
          cs.outlineStyle !== "none" &&
          Number.parseFloat(cs.outlineWidth) > 0
        ) {
          ratios.push(cr(rgba(cs.outlineColor), bg));
        }

        // Widest spread layer: ring-offset paints a lighter layer inside the
        // real ring, and the first match would read the offset instead.
        const widest = cs.boxShadow
          .split(/,(?![^(]*\))/)
          .map((layer) => {
            const lengths = layer
              .match(/(-?[\d.]+)px/g)
              ?.map(Number.parseFloat);
            if (!lengths || lengths.length < 4) return null;
            const [x, y, blur, spread] = lengths;
            if (x !== 0 || y !== 0 || blur !== 0 || spread <= 0) return null;
            return { layer, spread };
          })
          .filter((l): l is { layer: string; spread: number } => l !== null)
          .sort((a, b) => b.spread - a.spread)[0];
        const ringColor = widest?.layer.match(
          /(rgba?\([^)]*\)|oklab\([^)]*\)|oklch\([^)]*\)|#[0-9a-f]{3,8})/i,
        )?.[0];
        if (ringColor) ratios.push(cr(rgba(ringColor), bg));

        if (ratios.length === 0) return null;
        const best = Math.max(...ratios);
        if (best >= 3) return null;

        const name = (el.getAttribute("aria-label") || el.textContent || "")
          .trim()
          .slice(0, 40);
        return `${el.tagName.toLowerCase()} "${name}" — best indicator ${best}:1`;
      });

      if (finding && !weak.includes(finding)) weak.push(finding);
    }

    expect(weak, weak.join("\n")).toEqual([]);
  });

  /**
   * The token test above proves the ring *colour* is right. This one proves
   * the ring that actually paints is opaque, which is the failure that shipped:
   * `ring-ring/50` composites every hue — black included — below 3:1, so a
   * correct token with a translucent utility still fails.
   */
  test("the rendered focus ring is opaque", async ({ page }) => {
    await skipAssistantIntro(page);
    await page.goto("/form/hcg-self-assessment/form");

    // Tab, not .focus(): :focus-visible keys off how focus arrived, and the
    // whole point of this rule is what a keyboard user sees. A programmatic
    // focus can leave the ring unpainted and the assertion measuring nothing.
    const field = page.getByRole("textbox").first();
    await page.keyboard.press("Tab");
    for (
      let i = 0;
      i < 40 && !(await field.evaluate((el) => el === document.activeElement));
      i += 1
    ) {
      await page.keyboard.press("Tab");
    }
    await expect(field).toBeFocused();

    // The control carries `transition-[box-shadow]`, so measuring straight
    // after focus catches the ring part-way in (a fraction of a pixel of
    // spread at a fraction of the alpha) and reads as a false failure.
    await field.evaluate((el) =>
      Promise.all(
        el.getAnimations().map((animation) => animation.finished),
      ).then(() => undefined),
    );

    const rings = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return [];
      const shadow = getComputedStyle(el).boxShadow;

      // Split on commas that are not inside a colour function.
      const layers: string[] = [];
      let depth = 0;
      let current = "";
      for (const char of shadow) {
        if (char === "(") depth += 1;
        if (char === ")") depth -= 1;
        if (char === "," && depth === 0) {
          layers.push(current);
          current = "";
          continue;
        }
        current += char;
      }
      if (current.trim()) layers.push(current);

      return layers
        .map((layer) => {
          // Chrome serialises as "<color> <x> <y> <blur> <spread>". A ring is
          // pure spread; an elevation shadow (shadow-xs here) has offset and
          // blur, and its own low alpha is not a focus-visibility problem.
          const lengths = layer.match(/(-?[\d.]+)px/g)?.map(Number.parseFloat);
          if (!lengths || lengths.length < 4) return null;
          const [x, y, blur, spread] = lengths;
          if (x !== 0 || y !== 0 || blur !== 0 || spread <= 0) return null;
          const alpha = layer.match(
            /(?:rgba|hsla)\([^)]*,\s*([\d.]+)\s*\)|\/\s*([\d.]+)\s*\)/,
          );
          return {
            layer: layer.trim(),
            alpha: alpha ? Number(alpha[1] ?? alpha[2]) : 1,
          };
        })
        .filter((entry) => entry !== null);
    });

    expect(rings.length, "no focus ring painted at all").toBeGreaterThan(0);
    expect(
      rings.filter((ring) => ring.alpha < 1),
      `the focus ring paints with a translucent layer: ${JSON.stringify(rings)}`,
    ).toEqual([]);
  });

  /** 1.4.11 for the border that identifies a form control. */
  test("form control borders clear 3:1 against the field fill", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await page.goto("/form/hcg-self-assessment/form");

    const measured = await resolveRatio(page, "--input", "--white");
    expect(
      measured,
      `--input against the white field fill measured ${measured}:1`,
    ).toBeGreaterThanOrEqual(3);
  });

  /** Error text lands on the page and on its own pink surface; both count. */
  test("error text clears 4.5:1 on every surface it lands on", async ({
    page,
  }) => {
    await skipAssistantIntro(page);
    await page.goto("/form/hcg-self-assessment/form");

    for (const background of [
      "--white",
      "--digg-bg",
      "--digg-background",
      "--digg-pink-10",
    ]) {
      const measured = await resolveRatio(
        page,
        "--digg-error-text",
        background,
      );
      expect(
        measured,
        `--digg-error-text against ${background} measured ${measured}:1`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
