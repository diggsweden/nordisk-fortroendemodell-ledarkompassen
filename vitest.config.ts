import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const dirname = import.meta.dirname;

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "happy-dom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      exclude: [
        "node_modules/**",
        "src/components/ui/**", // shadcn components
        "**/*.d.ts",
        "**/*.config.{ts,js}",
        "src/test-utils/**",
      ],
      thresholds: {
        statements: 30,
        branches: 30,
        functions: 30,
        lines: 30,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(dirname, "./src"),
      "next-intl/navigation": path.resolve(
        dirname,
        "./tests/stubs/next-intl-navigation.ts",
      ),
      "next-intl/routing": path.resolve(
        dirname,
        "./tests/stubs/next-intl-routing.ts",
      ),
      "next-intl/middleware": path.resolve(
        dirname,
        "./tests/stubs/next-intl-middleware.ts",
      ),
      "next-intl/server": path.resolve(
        dirname,
        "./tests/stubs/next-intl-server.ts",
      ),
      // NOTE: no bare "next-intl" alias — the module is mocked in
      // vitest.setup.ts via vi.mock, whose importOriginal must resolve to
      // the real package to pass through createTranslator.
      "next/navigation": path.resolve(
        dirname,
        "./tests/stubs/next-navigation.ts",
      ),
    },
  },
});
