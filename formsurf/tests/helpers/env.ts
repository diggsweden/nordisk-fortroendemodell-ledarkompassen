/**
 * Environment validation for integration tests.
 *
 * Provides tier-based skip helpers that log clear warnings when
 * dependencies are unavailable, so engineers know WHY tests were skipped.
 */

export type Tier = 1 | 2 | 3 | 4;

const TIER_LABELS: Record<Tier, string> = {
  1: "Docker services (ChromaDB + Valkey)",
  2: "Mistral API key",
  3: "Running Next.js dev server",
  4: "Full app + browser (Playwright)",
};

const TIER_REQUIREMENTS: Record<Tier, string[]> = {
  1: ["CHROMA_HOST", "VALKEY_HOST"],
  2: ["MISTRAL_API_KEY"],
  3: ["TEST_API_URL"],
  4: ["PLAYWRIGHT_BASE_URL"],
};

const TIER_SETUP_HINTS: Record<Tier, string> = {
  1: "Run: docker compose -f docker-compose.test.yml up -d --wait",
  2: "Set MISTRAL_API_KEY in .env.test (see .env.test.example)",
  3: "Run: pnpm dev  and set TEST_API_URL=http://localhost:3000 in .env.test",
  4: "Run: pnpm dev  and set PLAYWRIGHT_BASE_URL=http://localhost:3000 in .env.test",
};

/**
 * Check whether all env vars for a tier are present.
 * Logs a visible warning to stderr if any are missing.
 */
export function checkTier(tier: Tier): boolean {
  const required = TIER_REQUIREMENTS[tier];
  const missing = required.filter(
    (key) => !process.env[key] || process.env[key] === "",
  );

  if (missing.length > 0) {
    const label = TIER_LABELS[tier];
    const hint = TIER_SETUP_HINTS[tier];
    console.warn(
      `\n  Tier ${String(tier)} tests SKIPPED — ${label}\n` +
        `   Missing: ${missing.join(", ")}\n` +
        `   Setup:   ${hint}\n`,
    );
    return false;
  }

  return true;
}

/**
 * Check if a specific service is reachable via HTTP.
 * Used for Docker service health checks.
 */
export async function isReachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return res.status < 500;
  } catch {
    return false;
  }
}

/**
 * Check ChromaDB availability (Tier 1).
 */
export async function checkChroma(): Promise<boolean> {
  const host = process.env.CHROMA_HOST ?? "localhost";
  const port = process.env.CHROMA_PORT ?? "8001";
  const reachable = await isReachable(
    `http://${host}:${port}/api/v2/heartbeat`,
  );
  if (!reachable) {
    console.warn(
      `\n  ChromaDB not reachable at ${host}:${port}\n` +
        `   Run: docker compose -f docker-compose.test.yml up -d --wait\n`,
    );
  }
  return reachable;
}

/**
 * Check Valkey availability (Tier 1).
 * Uses a raw TCP connection since Valkey doesn't have an HTTP endpoint.
 */
export async function checkValkey(): Promise<boolean> {
  const host = process.env.VALKEY_HOST ?? "localhost";
  const port = Number(process.env.VALKEY_PORT ?? "6380");
  try {
    const { createConnection } = await import("node:net");
    return new Promise((resolve) => {
      const socket = createConnection({ host, port }, () => {
        socket.destroy();
        resolve(true);
      });
      socket.on("error", () => {
        console.warn(
          `\n  Valkey not reachable at ${host}:${String(port)}\n` +
            `   Run: docker compose -f docker-compose.test.yml up -d --wait\n`,
        );
        resolve(false);
      });
      socket.setTimeout(3000, () => {
        socket.destroy();
        resolve(false);
      });
    });
  } catch {
    return false;
  }
}
