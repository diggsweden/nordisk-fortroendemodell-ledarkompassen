import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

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
      "@": path.resolve(__dirname, "./src"),
      "next-intl/navigation": path.resolve(
        __dirname,
        "./tests/stubs/next-intl-navigation.ts",
      ),
      "next-intl/routing": path.resolve(
        __dirname,
        "./tests/stubs/next-intl-routing.ts",
      ),
      "next-intl/middleware": path.resolve(
        __dirname,
        "./tests/stubs/next-intl-middleware.ts",
      ),
      "next-intl/server": path.resolve(
        __dirname,
        "./tests/stubs/next-intl-server.ts",
      ),
      "next-intl": path.resolve(__dirname, "./tests/stubs/next-intl.ts"),
      "next/navigation": path.resolve(
        __dirname,
        "./tests/stubs/next-navigation.ts",
      ),
    },
  },
});
