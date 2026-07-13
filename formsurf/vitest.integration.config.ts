import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

/** Parse a .env file into a Record. */
function loadEnvFile(filename: string): Record<string, string> {
  const filePath = path.resolve(import.meta.dirname, filename);
  if (!fs.existsSync(filePath)) return {};
  const env: Record<string, string> = {};
  for (const line of fs.readFileSync(filePath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

export default defineConfig({
  test: {
    globals: true,
    include: ["src/**/*.integration.test.ts", "tests/**/*.integration.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 30_000,
    setupFiles: ["./tests/vitest.integration.setup.ts"],
    env: loadEnvFile(".env.test"),
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "next-intl/navigation": path.resolve(
        import.meta.dirname,
        "./tests/stubs/next-intl-navigation.ts",
      ),
      "next-intl/routing": path.resolve(
        import.meta.dirname,
        "./tests/stubs/next-intl-routing.ts",
      ),
      "next-intl/server": path.resolve(
        import.meta.dirname,
        "./tests/stubs/next-intl-server.ts",
      ),
      // NOTE: no bare "next-intl" alias — the module is mocked in
      // tests/vitest.integration.setup.ts via vi.mock, whose importOriginal
      // must resolve to the real package to pass through createTranslator.
      "next/navigation": path.resolve(
        import.meta.dirname,
        "./tests/stubs/next-navigation.ts",
      ),
    },
  },
});
