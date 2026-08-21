/**
 * Sync module hooks for CLI scripts run under node's native type stripping.
 *
 * Node strips TypeScript types on its own but resolves specifiers strictly:
 * it needs a file extension, has no notion of directory index files, and
 * knows nothing about the `@/*` path alias. These hooks supply exactly that
 * resolution — no transpilation — so `node` can run app code directly and
 * `tsx` is no longer needed at runtime.
 *
 * Also stubs `server-only` so CLI scripts can import server modules.
 *
 * Registered via `registerHooks` (synchronous, in-thread) rather than
 * `register` — no loader worker thread.
 *
 * Usage: node --import ./scripts/cli-hooks.mjs scripts/your-script.ts
 */

import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** `@/*` alias target — mirrors `paths` in tsconfig.json. */
const SRC = path.resolve(import.meta.dirname, "../src");

/** Candidate extensions, in the order tsc/bundlers try them. */
const EXTS = [".ts", ".tsx", ".mts", ".js", ".mjs", ".json"];

const STUB_PACKAGES = new Set(["server-only"]);

/** Node resolution failures worth retrying with extension probing. */
const RETRYABLE = new Set([
  "ERR_MODULE_NOT_FOUND",
  "ERR_UNSUPPORTED_DIR_IMPORT",
]);

function isFile(filePath) {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

/** Resolve an extensionless path to a file, or a directory to its index. */
function probe(base) {
  if (isFile(base)) return base;
  for (const ext of EXTS) {
    if (isFile(base + ext)) return base + ext;
  }
  for (const ext of EXTS) {
    const index = path.join(base, `index${ext}`);
    if (isFile(index)) return index;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STUB_PACKAGES.has(specifier)) {
      return { shortCircuit: true, url: "stub:server-only" };
    }

    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (!RETRYABLE.has(error?.code)) throw error;

      let base;
      if (specifier.startsWith("@/")) {
        base = path.join(SRC, specifier.slice(2));
      } else if (specifier.startsWith(".")) {
        base = path.resolve(
          path.dirname(fileURLToPath(context.parentURL)),
          specifier,
        );
      } else {
        throw error;
      }

      const resolved = probe(base);
      if (!resolved) throw error;

      return { shortCircuit: true, url: pathToFileURL(resolved).href };
    }
  },

  load(url, context, nextLoad) {
    if (url.startsWith("stub:")) {
      return { shortCircuit: true, format: "module", source: "" };
    }
    return nextLoad(url, context);
  },
});
