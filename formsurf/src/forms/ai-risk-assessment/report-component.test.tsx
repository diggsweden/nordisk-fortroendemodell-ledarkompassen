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
    identifiedRisks: [
      {
        category: "Bias",
        description: "Training data skews.",
        likelihood: "medium",
        impact: "major",
        overallRisk: "high",
        mitigationStrategies: ["Rebalance the corpus"],
        timeframe: "short-term",
      },
    ],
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
    nationalRegulations: ["Patientdatalagen", "Bokföringslagen"],
  },
  implementationRoadmap: {
    immediate: [
      {
        title: "Run a DPIA",
        description: "Assess the processing.",
        priority: "critical",
        effort: "medium",
        timeframe: "immediate",
        complianceAreas: ["Area 1"],
        dependencies: [],
      },
    ],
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
  options?: { strict?: boolean; report?: Partial<AnalysisReport> },
) => {
  const ui = (
    <AIRiskAssessmentReport
      report={{ ...makeReport(areas), ...options?.report }}
      sources={sources}
      locale="en"
      createdAt="2026-08-18T00:00:00.000Z"
    />
  );
  return render(options?.strict ? <StrictMode>{ui}</StrictMode> : ui);
};

// The vitest setup stubs useTranslations to return raw keys, so labels
// assert on keys ("accordion.expandAll"), not English copy.
const areaTrigger = (name: number) =>
  screen.getByRole("button", { name: new RegExp(`Area ${name}`) });

// Every collapsible section carries its own expand-all, so these queries
// have to be scoped to the section under test.
const complianceSection = () =>
  screen
    .getByRole("heading", { name: "sections.complianceAnalysis" })
    .closest("section") as HTMLElement;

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
    // Queried by element, not by role: the bar is aria-hidden (the score is
    // already text beside it), so it is deliberately absent from the
    // accessibility tree. What this test cares about is that it still renders.
    expect(
      (item as HTMLElement).querySelector("[data-slot='progress']"),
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
      within(complianceSection()).getByRole("button", {
        name: "accordion.expandAll",
      }),
    );

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "true");
    expect(
      within(complianceSection()).queryByRole("button", {
        name: "accordion.expandAll",
      }),
    ).not.toBeInTheDocument();

    await user.click(
      within(complianceSection()).getByRole("button", {
        name: "accordion.collapseAll",
      }),
    );

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "false");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });

  it("shows expand-all while any area is closed", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    expect(
      within(complianceSection()).getByRole("button", {
        name: "accordion.expandAll",
      }),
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

describe("regulatory alignment accordions", () => {
  const trigger = (name: string) =>
    screen.getByRole("button", { name: new RegExp(name) });

  it("collapses all three blocks by default", () => {
    renderReport();

    expect(trigger("regulatory.euAiActClassification")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(trigger("regulatory.gdprCompliance")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(trigger("regulatory.nationalRegulations")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("keeps the AI Act risk badge visible without a score", () => {
    renderReport();

    const row = trigger("regulatory.euAiActClassification");
    // Translated, not the schema's English enum value.
    expect(row).toHaveTextContent("regulatory.aiActRiskLabels.limited");
    // A classification has no score — the badge is the whole collapsed state.
    expect(row).not.toHaveTextContent("compliance.score");
  });

  it("shows the regulation count as the national-regulations metric", () => {
    renderReport();

    const row = trigger("regulatory.nationalRegulations");
    expect(row).toHaveTextContent("2");
    expect(row).toHaveTextContent("regulatory.regulationsCount");
  });

  it("expands the GDPR block to its key issues", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(trigger("regulatory.gdprCompliance"));

    expect(trigger("regulatory.gdprCompliance")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});

describe("identified risks accordions", () => {
  it("keeps the risk summary and matrix open while risks collapse", () => {
    renderReport();

    // Summary prose is not behind a trigger.
    expect(screen.getByText("Manageable.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bias/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByText("Training data skews.")).not.toBeInTheDocument();
  });

  it("expands a risk to its description and mitigations", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(screen.getByRole("button", { name: /Bias/ }));

    expect(screen.getByText(/Training data skews\./)).toBeInTheDocument();
    expect(screen.getByText("Rebalance the corpus")).toBeInTheDocument();
  });
});

describe("roadmap accordions", () => {
  it("collapses by phase, showing the action count", () => {
    renderReport();

    const row = screen.getByRole("button", { name: /roadmap\.immediate/ });
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(row).toHaveTextContent("1");
    expect(row).toHaveTextContent("roadmap.itemsCount");
    expect(screen.queryByText("Run a DPIA")).not.toBeInTheDocument();
  });

  it("omits phases with no actions", () => {
    renderReport();

    expect(
      screen.queryByRole("button", { name: /roadmap\.longTerm/ }),
    ).not.toBeInTheDocument();
  });

  it("expands a phase to its item cards", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(
      screen.getByRole("button", { name: /roadmap\.immediate/ }),
    );

    expect(screen.getByText("Run a DPIA")).toBeInTheDocument();
  });
});

describe("print expansion across sections", () => {
  it("expands every collapsible section, then restores each", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(screen.getByText("Training data skews.")).toBeInTheDocument();
    expect(screen.getByText("Run a DPIA")).toBeInTheDocument();
    expect(screen.getByText("Patientdatalagen")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(screen.queryByText("Run a DPIA")).not.toBeInTheDocument();
    // The reader's own expansion survives the print round-trip.
    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
  });
});

describe("executive summary", () => {
  const longStrength =
    "Implementation of anonymization techniques to protect data, aligning " +
    "with GDPR and AI Act requirements for data protection.";

  it("renders every strength in full, unclamped", () => {
    renderReport([makeArea(1)], [], {
      report: {
        executiveSummary: {
          overallScore: 45,
          complianceLevel: "partial",
          keyStrengths: [longStrength, "Second", "Third", "Fourth"],
          criticalGaps: [],
          recommendationSummary: "Keep going.",
        },
      },
    });

    const item = screen.getByText(longStrength);
    expect(item).toBeInTheDocument();
    expect(item.className).not.toContain("line-clamp");
    // Strengths beyond the third used to be dropped by a slice(0, 3).
    expect(screen.getByText("Fourth")).toBeInTheDocument();
  });
});

describe("row spacing", () => {
  // The score bar used to carry the gap between a row and its body, so rows
  // without one (a classification, a risk, a roadmap phase) opened flush
  // against their badges.
  it("gives a bar-less row the same gap above its body as a scored one", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(screen.getByRole("button", { name: /Bias/ }));
    const barless = screen
      .getByText("Training data skews.")
      .closest("[data-slot='accordion-content']") as HTMLElement;
    expect(barless.firstElementChild).toHaveClass("pt-4");

    await user.click(areaTrigger(1));
    const scored = screen
      .getByText("Summary for area 1")
      .closest("[data-slot='accordion-content']") as HTMLElement;
    expect(scored.firstElementChild).toHaveClass("pt-4");
  });

  it("renders a score bar only for rows that have a score", () => {
    renderReport();

    const risk = screen
      .getByRole("button", { name: /Bias/ })
      .closest("[data-slot='accordion-item']") as HTMLElement;
    // By element, not by role — the bar is aria-hidden. See the note above.
    expect(
      risk.querySelector("[data-slot='progress']"),
    ).not.toBeInTheDocument();

    const area = areaTrigger(1).closest(
      "[data-slot='accordion-item']",
    ) as HTMLElement;
    expect(area.querySelector("[data-slot='progress']")).toBeInTheDocument();
  });
});

describe("print layout", () => {
  const renderPrint = (sources: SourceDocument[] = []) =>
    render(
      <AIRiskAssessmentReport
        report={makeReport([makeArea(1), makeArea(2)])}
        sources={sources}
        locale="en"
        createdAt="2026-08-18T00:00:00.000Z"
        layout="print"
      />,
    );

  it("renders every section expanded, with nothing to toggle", () => {
    renderPrint();
    expect(screen.queryByRole("button")).toBeNull();
    for (const text of [
      "Summary for area 1",
      "Summary for area 2",
      "Because.",
      "Patientdatalagen",
      "Training data skews.",
      "Run a DPIA",
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it("names each row heading by its title alone, so the PDF bookmark reads cleanly", () => {
    renderPrint();
    for (const name of ["Area 1", "Area 2", "regulatory.gdprCompliance"]) {
      expect(
        screen.getByRole("heading", { level: 3, name }),
      ).toBeInTheDocument();
    }
    // Risks sit under the "identified risks" subsection, one level deeper.
    expect(
      screen.getByRole("heading", { level: 4, name: "Bias" }),
    ).toBeInTheDocument();
  });

  it("lists references with their links written out", () => {
    renderPrint([source(0)]);
    expect(
      screen.getByRole("link", { name: "https://example.gov/doc-0" }),
    ).toHaveAttribute("href", "https://example.gov/doc-0");
  });

  // Section titles reach the page through ReportAccordion's `lead` (or as
  // plain headings); each is a top-level PDF bookmark.
  it("prints every section title as an h2", () => {
    renderPrint([source(0)]);
    for (const name of [
      "sections.executiveSummary",
      "sections.regulatoryAlignment",
      "sections.complianceAnalysis",
      "sections.riskAssessment",
      "sections.implementationRoadmap",
      "sections.references",
    ]) {
      expect(
        screen.getByRole("heading", { level: 2, name }),
      ).toBeInTheDocument();
    }
  });

  it("ends with the disclaimer in print only", () => {
    renderPrint();
    expect(screen.getByText("pdf.disclaimer")).toBeInTheDocument();
  });
});

it("shows no PDF disclaimer on screen", () => {
  renderReport();
  expect(screen.queryByText("pdf.disclaimer")).toBeNull();
});
