/**
 * Custom loader registration for CLI scripts.
 * Stubs out server-only imports so CLI scripts can import app code.
 *
 * Usage: tsx --import ./scripts/cli-loader.mjs scripts/your-script.ts
 */

import { register } from "node:module";

register("./cli-hooks.mjs", import.meta.url);
