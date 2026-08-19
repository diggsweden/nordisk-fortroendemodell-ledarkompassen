/**
 * PDF font registration (server-side module side effect).
 *
 * The @react-pdf built-in standard fonts (Helvetica et al.) encode text as
 * WinAnsi (Latin-1), which silently mangles Latin Extended-A characters —
 * e.g. Latvian ā, ē, ģ, ķ, ļ, ņ, š, ū, ž. Roboto (Apache-2.0, bundled in
 * ./fonts) covers the full Latin Extended range, so report PDFs render
 * correctly in every supported locale.
 *
 * The .ttf files are not import-traced by the bundler; they reach the
 * standalone build via `outputFileTracingIncludes` in next.config.ts.
 * Import this module before rendering any report PDF.
 */

import "server-only";

import path from "node:path";
import { Font } from "@react-pdf/renderer";

const fontsDir = path.join(process.cwd(), "src", "lib", "pdf", "fonts");

Font.register({
  family: "Roboto",
  fonts: [
    { src: path.join(fontsDir, "Roboto-Regular.ttf") },
    { src: path.join(fontsDir, "Roboto-Bold.ttf"), fontWeight: "bold" },
    { src: path.join(fontsDir, "Roboto-Italic.ttf"), fontStyle: "italic" },
    {
      src: path.join(fontsDir, "Roboto-BoldItalic.ttf"),
      fontWeight: "bold",
      fontStyle: "italic",
    },
  ],
});
