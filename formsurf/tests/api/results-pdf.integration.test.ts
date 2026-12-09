/**
 * Integration tests for GET /api/results/[uuid]/pdf.
 *
 * Tier 3: Requires running Next.js dev server + Valkey + Gotenberg (both
 * report forms print their PDF through Gotenberg; `docker compose up -d`
 * starts it on port 3002). Set TEST_API_URL=http://localhost:3000 and
 * ensure pnpm dev is running. GOTENBERG_URL overrides where Gotenberg is
 * looked for.
 */
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { AnalysisStorageService } from "@/lib/effect/services/AnalysisStorageService";

import { checkTier, isReachable } from "../helpers/env";
import { StorageServicesLayer } from "../helpers/live-layer";

const tierOk = checkTier(3);
const TEST_API_URL = process.env.TEST_API_URL ?? "";

const GOTENBERG_URL = process.env.GOTENBERG_URL ?? "http://localhost:3002";

let serverReachable = false;
let gotenbergReachable = false;

if (tierOk) {
  serverReachable = await isReachable(
    `${TEST_API_URL}/api/results/00000000-0000-0000-0000-000000000000/pdf`,
  ).catch(() => false);

  if (!serverReachable) {
    console.warn(
      `\n  /api/results/.../pdf not reachable at ${TEST_API_URL}\n` +
        `   Ensure: pnpm dev is running and TEST_API_URL is correct\n`,
    );
  }

  gotenbergReachable = await isReachable(`${GOTENBERG_URL}/health`);
  if (!gotenbergReachable) {
    console.warn(
      `\n  Gotenberg not reachable at ${GOTENBERG_URL}\n` +
        `   Ensure: docker compose up -d gotenberg\n`,
    );
  }
}

const canRun = tierOk && serverReachable && gotenbergReachable;

/**
 * Minimal structurally-valid AnalysisReport matching report-schema.ts.
 */
const minimalReport = {
  executiveSummary: {
    overallScore: 75,
    complianceLevel: "partial" as const,
    keyStrengths: ["Transparency measures in place"],
    criticalGaps: ["Missing risk documentation"],
    recommendationSummary: "Improve documentation and monitoring.",
    citations: [],
  },
  complianceAreas: [],
  riskAssessment: {
    overallRiskLevel: "medium" as const,
    identifiedRisks: [],
    riskMatrix: { high: 0, medium: 1, low: 0, critical: 0 },
    riskSummary: "Overall risk is moderate.",
  },
  regulatoryAlignment: {
    euAiAct: {
      riskCategory: "limited" as const,
      classification: "Limited risk AI system",
      requirements: ["Transparency obligations"],
      prohibitions: [],
      explanation: "System falls under limited risk category.",
    },
    gdprCompliance: {
      score: 80,
      status: "partial" as const,
      keyIssues: ["Data retention policy unclear"],
      dataProcessingLawfulness: "lawful" as const,
    },
    nationalRegulations: [],
  },
  implementationRoadmap: {
    immediate: [],
    shortTerm: [],
    mediumTerm: [],
    longTerm: [],
  },
  additionalConsiderations: {
    stakeholderEngagement: [],
    monitoring: [],
    training: [],
    documentation: ["Create AI system documentation"],
  },
  metadata: {
    aiSystemName: "Test AI System",
    organizationName: "Test Organization AB",
  },
};

describe.skipIf(!canRun)("GET /api/results/[uuid]/pdf", () => {
  it("returns a PDF for a stored analysis", async () => {
    // Store a minimal analysis report in Valkey via AnalysisStorageService
    const storeProgram = AnalysisStorageService.use((service) =>
      service.store({
        formId: "ai-risk-assessment",
        report: minimalReport,
        sources: [],
      }),
    );

    const uuid = await Effect.runPromise(
      storeProgram.pipe(Effect.provide(StorageServicesLayer)),
    );

    expect(uuid).toBeTruthy();

    // Fetch the PDF from the running server
    const res = await fetch(
      `${TEST_API_URL}/api/results/${uuid}/pdf?locale=en`,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain("attachment");

    const buffer = await res.arrayBuffer();
    expect(buffer.byteLength).toBeGreaterThan(0);

    // PDF magic bytes: %PDF
    const header = new Uint8Array(buffer.slice(0, 4));
    const magic = String.fromCharCode(...header);
    expect(magic).toBe("%PDF");
  }, 30_000);

  it("returns 404 for a site locale the form has no messages in", async () => {
    // HCG has no Latvian; the route stops before rendering, so the stored
    // report's shape doesn't matter.
    const uuid = await Effect.runPromise(
      AnalysisStorageService.use((service) =>
        service.store({
          formId: "hcg-self-assessment",
          report: minimalReport,
          sources: [],
        }),
      ).pipe(Effect.provide(StorageServicesLayer)),
    );

    const res = await fetch(
      `${TEST_API_URL}/api/results/${uuid}/pdf?locale=lv`,
    );

    expect(res.status).toBe(404);
  });

  it("returns error for unknown UUID", async () => {
    const fakeUuid = "00000000-0000-0000-0000-000000000001";

    const res = await fetch(
      `${TEST_API_URL}/api/results/${fakeUuid}/pdf?locale=en`,
    );

    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
