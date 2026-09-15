import type { Page } from "@playwright/test";

/**
 * Colour-contrast auditing against WCAG 2.2 AA.
 *
 * axe-core runs alongside this (see helpers/axe.ts), and its color-contrast
 * rule is kept. This walker stays because it is stricter where our palette
 * needs it: axe marks any element it cannot resolve a background for as
 * "incomplete" and moves on, and it has no opinion on tokens — the focus ring
 * is measured here against every page background it can land on, not only
 * the one the audited control happens to sit on. The rules are small and
 * fully specified:
 *
 * - 1.4.3 Contrast (Minimum): 4.5:1 for normal text, 3:1 for large text
 *   (>=24px, or >=18.66px when bold).
 * - 1.4.11 Non-text Contrast: 3:1 for focus indicators, asserted at the token
 *   level in `resolveRatio` because a ring's measured colour depends on which
 *   of the three page backgrounds it happens to land on.
 */

export type ContrastViolation = {
  ratio: number;
  required: number;
  foreground: string;
  background: string;
  fontSizePx: number;
  bold: boolean;
  selector: string;
  text: string;
};

/**
 * Walk every element that paints text and report those below their threshold.
 *
 * Runs inside the page: it needs getComputedStyle, which only exists there.
 */
export async function findContrastViolations(
  page: Page,
): Promise<ContrastViolation[]> {
  return page.evaluate(() => {
    /**
     * Normalise any CSS colour to straight sRGB bytes plus alpha.
     *
     * Not a regex over the computed string: this palette is authored partly in
     * oklch(), and Chrome hands those back from getComputedStyle as
     * "oklch(0.97 0.0077 27.23)". Scraping the numbers out of that reads a
     * near-white background as rgb(0.97, 0.0077, 27.23) — almost black — and
     * invents contrast failures on every element above it. Painting the colour
     * and reading the pixel back makes the browser do the conversion.
     */
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", {
      willReadFrequently: true,
    }) as CanvasRenderingContext2D;
    ctx.globalCompositeOperation = "copy";

    const parseColor = (value: string): [number, number, number, number] => {
      // An unparseable value leaves fillStyle at this sentinel, which reads
      // back as fully transparent and is then ignored by both callers.
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };

    const luminance = ([r, g, b]: number[]) => {
      const channel = (c: number) => {
        const s = c / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };

    const ratio = (fg: number[], bg: number[]) => {
      const a = luminance(fg);
      const b = luminance(bg);
      const [hi, lo] = a > b ? [a, b] : [b, a];
      return (hi + 0.05) / (lo + 0.05);
    };

    const composite = (
      top: [number, number, number, number],
      bottom: [number, number, number, number],
    ): [number, number, number, number] => {
      const alpha = top[3];
      return [
        top[0] * alpha + bottom[0] * (1 - alpha),
        top[1] * alpha + bottom[1] * (1 - alpha),
        top[2] * alpha + bottom[2] * (1 - alpha),
        1,
      ];
    };

    /**
     * The colour actually painted behind an element: walk ancestors until the
     * accumulated alpha reaches 1, compositing each layer as we go. Falls back
     * to white, which is what the viewport paints under everything.
     */
    const effectiveBackground = (
      el: Element,
    ): [number, number, number, number] | null => {
      const layers: [number, number, number, number][] = [];
      let node: Element | null = el;
      while (node) {
        const style = getComputedStyle(node);
        // A background image can be any colour; refuse to guess.
        if (style.backgroundImage && style.backgroundImage !== "none") {
          return null;
        }
        const color = parseColor(style.backgroundColor);
        if (color[3] > 0) {
          layers.push(color);
          if (color[3] === 1) break;
        }
        node = node.parentElement;
      }
      let result: [number, number, number, number] = [255, 255, 255, 1];
      for (const layer of layers.reverse()) {
        result = composite(layer, result);
      }
      return result;
    };

    const describe = (el: Element) => {
      const parts: string[] = [el.tagName.toLowerCase()];
      if (el.id) parts.push(`#${el.id}`);
      const cls = (el.getAttribute("class") ?? "").trim();
      if (cls) parts.push(`.${cls.split(/\s+/).slice(0, 6).join(".")}`);
      return parts.join("");
    };

    const violations: ContrastViolation[] = [];

    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      // Only the element that directly owns the text paints it.
      const ownText = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
      if (!ownText) continue;

      const style = getComputedStyle(el);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity) === 0
      ) {
        continue;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      // Visually hidden text (sr-only) is clipped to a 1px box and never seen.
      if (rect.width <= 1 && rect.height <= 1) continue;

      const background = effectiveBackground(el);
      if (!background) continue;

      const fgRaw = parseColor(style.color);
      const foreground = composite(fgRaw, background);

      const fontSizePx = Number.parseFloat(style.fontSize);
      const weight = Number.parseInt(style.fontWeight, 10) || 400;
      const bold = weight >= 700;
      const large = fontSizePx >= 24 || (bold && fontSizePx >= 18.66);
      const required = large ? 3 : 4.5;

      const measured = ratio(foreground, background);
      if (measured + 0.005 < required) {
        violations.push({
          ratio: Math.round(measured * 100) / 100,
          required,
          foreground: style.color,
          background: `rgb(${background.slice(0, 3).map(Math.round).join(", ")})`,
          fontSizePx,
          bold,
          selector: describe(el),
          text: ownText.slice(0, 80),
        });
      }
    }

    return violations;
  });
}

/**
 * Contrast between two CSS custom properties as resolved on the live page.
 *
 * Used for the focus ring and the form-control border, where the pairing that
 * matters is token-against-token rather than a specific rendered element.
 */
export async function resolveRatio(
  page: Page,
  foregroundVar: string,
  backgroundVar: string,
): Promise<number> {
  return page.evaluate(
    ([fgVar, bgVar]) => {
      const probe = document.createElement("div");
      document.body.appendChild(probe);

      // Same reason as parseColor above: several of these tokens are authored
      // in oklch(), so the computed string cannot be read with a regex.
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d", {
        willReadFrequently: true,
      }) as CanvasRenderingContext2D;
      ctx.globalCompositeOperation = "copy";

      const read = (variable: string) => {
        probe.style.color = "";
        probe.style.color = `var(${variable})`;
        const value = getComputedStyle(probe).color;
        if (!probe.style.color) {
          throw new Error(`${variable} is not defined on this page`);
        }
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b];
      };
      const fg = read(fgVar);
      const bg = read(bgVar);
      probe.remove();

      const luminance = ([r, g, b]: number[]) => {
        const channel = (c: number) => {
          const s = c / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      };
      const a = luminance(fg);
      const b = luminance(bg);
      const [hi, lo] = a > b ? [a, b] : [b, a];
      return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
    },
    [foregroundVar, backgroundVar] as const,
  );
}
