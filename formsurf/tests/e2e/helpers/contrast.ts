import type { Page } from "@playwright/test";

/**
 * Token-level contrast for WCAG 1.4.11 Non-text Contrast.
 *
 * Text contrast (1.4.3) is axe's job — see helpers/axe.ts. This stays because
 * axe measures an element where it sits, and a focus ring or an error colour
 * can land on any of several page backgrounds; asserting token-against-token
 * covers all of them at once.
 */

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

      // Painted through a canvas rather than regex-parsed: several tokens are authored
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
