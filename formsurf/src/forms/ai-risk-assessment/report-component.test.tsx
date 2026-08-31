/**
 * Behaviour tests for the compliance-area accordions.
 *
 * Areas render collapsed with their badges, score and progress bar visible;
 * the body carries the per-area knowledge sources that fed the assessment.
 */

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

import { AIRiskAssessmentReport } from "./report-component";
import type { AnalysisReport, ComplianceArea } from "./report-schema";

const makeArea = (n: number, summary?: string): ComplianceArea => ({
  area: `Area ${n}`,
  score: 45,
  status: "partial",
  riskLevel: "medium",
  summary: summary ?? `Summary for area ${n}`,
  keyFindings: [`Finding ${n}.1`],
  recommendations: [],
  regulatoryReferences: ["EU AI Act Art. 9"],
});

const makeReport = (areas: ComplianceArea[]): AnalysisReport => ({
  executiveSummary: {
    overallScore: 45,
    complianceLevel: "partial",
    keyStrengths: ["A strength"],
    criticalGaps: ["A gap"],
    recommendationSummary: "Keep going.",
  },
  complianceAreas: areas,
  riskAssessment: {
    overallRiskLevel: "medium",
    identifiedRisks: [],
    riskMatrix: { critical: 0, high: 0, medium: 1, low: 0 },
    riskSummary: "Manageable.",
  },
  regulatoryAlignment: {
    euAiAct: {
      riskCategory: "limited",
      classification: "Limited risk",
      requirements: [],
      prohibitions: [],
      explanation: "Because.",
    },
    gdprCompliance: {
      score: 60,
      status: "partial",
      keyIssues: [],
      dataProcessingLawfulness: "lawful",
    },
    nationalRegulations: [],
  },
  implementationRoadmap: {
    immediate: [],
    shortTerm: [],
    mediumTerm: [],
    longTerm: [],
  },
  industryConsiderations: undefined,
  additionalConsiderations: {
    stakeholderEngagement: [],
    monitoring: [],
    training: [],
    documentation: [],
  },
  metadata: { aiSystemName: "System", organizationName: "Org" },
});

const source = (
  index: number,
  url = `https://example.gov/doc-${index}`,
): SourceDocument => ({
  index,
  content: `chunk ${index}`,
  title: `Doc ${index}`,
  mediaType: "url",
  url,
});

const renderReport = (
  areas: ComplianceArea[] = [makeArea(1), makeArea(2)],
  sources: SourceDocument[] = [],
  options?: { strict?: boolean },
) => {
  const ui = (
    <AIRiskAssessmentReport
      report={makeReport(areas)}
      sources={sources}
      locale="en"
      createdAt="2026-08-18T00:00:00.000Z"
    />
  );
  return render(options?.strict ? <StrictMode>{ui}</StrictMode> : ui);
};

// The vitest setup stubs useTranslations to return raw keys, so labels
// assert on keys ("compliance.expandAll"), not English copy.
const areaTrigger = (name: number) =>
  screen.getByRole("button", { name: new RegExp(`Area ${name}`) });

describe("compliance area accordions", () => {
  it("renders every area collapsed by default", () => {
    renderReport();

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "false");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Summary for area 1")).not.toBeInTheDocument();
  });

  it("expands a single area on trigger click", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Summary for area 1")).toBeInTheDocument();
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps the score and progress bar visible while collapsed", () => {
    renderReport();

    const item = areaTrigger(1).closest("[data-slot='accordion-item']");
    expect(item).not.toBeNull();
    expect(within(item as HTMLElement).getAllByText("45")).not.toHaveLength(0);
    expect(
      within(item as HTMLElement).getByRole("progressbar"),
    ).toBeInTheDocument();
  });

  it("renders area names as h3 headings under the h2 section title", () => {
    renderReport();

    expect(
      screen.getByRole("heading", { level: 3, name: /Area 1/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 4, name: /Area 1/ }),
    ).not.toBeInTheDocument();
  });

  it("expand-all opens every area, flips to collapse-all, and collapses back", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(
      screen.getByRole("button", { name: "compliance.expandAll" }),
    );

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.queryByRole("button", { name: "compliance.expandAll" }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "compliance.collapseAll" }),
    );

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "false");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });

  it("shows expand-all while any area is closed", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    expect(
      screen.getByRole("button", { name: "compliance.expandAll" }),
    ).toBeInTheDocument();
  });

  it("expands everything for print and restores the prior state after", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "true");

    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });

  // StrictMode double-invokes state updaters; any ref side effect performed
  // inside a setOpenAreas updater must not run twice, or the restore breaks.
  it("expands everything for print and restores the prior state after under StrictMode", async () => {
    const user = userEvent.setup();
    renderReport([makeArea(1), makeArea(2)], [], { strict: true });

    await user.click(areaTrigger(1));

    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "true");

    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });
});

describe("per-area sources", () => {
  it("lists the documents the area cites, grouped per document", async () => {
    const user = userEvent.setup();
    renderReport(
      [
        makeArea(1, "Cites two chunks of one doc [§0, §1]."),
        makeArea(2, "Cites the other doc [§2]."),
      ],
      [
        source(0, "https://example.gov/a"),
        source(1, "https://example.gov/a"),
        source(2, "https://example.gov/b"),
      ],
    );

    await user.click(areaTrigger(1));

    const body = screen
      .getByText(/Cites two chunks of one doc/)
      .closest("[data-slot='accordion-content']") as HTMLElement;
    expect(
      within(body).getByText("compliance.sourcesTitle"),
    ).toBeInTheDocument();
    // Doc 0 and Doc 1 share a URL → one grouped entry, titled by first chunk.
    expect(within(body).getByRole("link", { name: /Doc 0/ })).toHaveAttribute(
      "href",
      "https://example.gov/a",
    );
    expect(within(body).queryByText(/Doc 2/)).not.toBeInTheDocument();
  });

  it("resolves the structured citations of stored 1.x reports", async () => {
    const user = userEvent.setup();
    const area = {
      ...makeArea(1),
      citations: [{ indexes: [0], reasoning: "Supports the finding." }],
    };
    renderReport([area], [source(0, "https://example.gov/a")]);

    await user.click(areaTrigger(1));

    const body = screen
      .getByText("Summary for area 1")
      .closest("[data-slot='accordion-content']") as HTMLElement;
    expect(
      within(body).getAllByRole("link", { name: /Doc 0/ }),
    ).not.toHaveLength(0);
  });

  it("states explicitly when no sources fed the area", async () => {
    const user = userEvent.setup();
    renderReport([makeArea(1), makeArea(2)], [source(0)]);

    await user.click(areaTrigger(1));

    expect(screen.getByText("compliance.sourcesEmpty")).toBeInTheDocument();
  });

  it("omits the block entirely when the report retrieved nothing", async () => {
    const user = userEvent.setup();
    renderReport([makeArea(1)], []);

    await user.click(areaTrigger(1));

    expect(
      screen.queryByText("compliance.sourcesTitle"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("compliance.sourcesEmpty"),
    ).not.toBeInTheDocument();
  });
});
