import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { describe, expect, it } from "vitest";

import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";

import { HCGSelfAssessmentReport } from "./report-component";
import type { AreaAssessment, HCGAnalysisReport } from "./report-schema";

const makeArea = (n: number): AreaAssessment => ({
  areaName: `Area ${n}`,
  areaNumber: n,
  practiceLevel: "partial",
  riskLevel: "medium",
  score: 45,
  summary: `Summary for area ${n}`,
  keyObservations: [`Observation ${n}.1`],
  recommendations: [
    {
      title: `Rec ${n}.1`,
      description: "Do the thing",
      basedOn: [`q${n}-example`],
    },
  ],
  basedOn: [`q${n}-example`],
});

const report: HCGAnalysisReport = {
  assessmentSummary: {
    overallLevel: "partial",
    overallScore: 45,
    overallRecommendation: "Keep going.",
    keyStrengths: ["A strength"],
    keyGaps: ["A gap"],
  },
  areaAssessments: [makeArea(1), makeArea(2)],
  implementationRecommendations: [],
  metadata: {
    projectName: "Project",
  },
};

const taggedSource = (
  index: number,
  tags: string[],
  url = `https://example.gov/doc-${index}`,
): SourceDocument & { tags: string[] } => ({
  index,
  content: `chunk ${index}`,
  title: `Doc ${index}`,
  mediaType: "url",
  url,
  tags,
});

const renderReport = (
  sources: SourceDocument[] = [],
  options?: { strict?: boolean },
) => {
  const ui = (
    <HCGSelfAssessmentReport
      report={report}
      sources={sources}
      locale="en"
      createdAt="2026-08-18T00:00:00.000Z"
    />
  );
  return render(options?.strict ? <StrictMode>{ui}</StrictMode> : ui);
};

// The vitest setup stubs useTranslations to return raw keys, so labels
// assert on keys ("areas.expandAll"), not English copy.
const areaTrigger = (name: number) =>
  screen.getByRole("button", { name: new RegExp(`Area ${name}`) });

describe("area accordions", () => {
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
    expect(within(item as HTMLElement).getAllByText("45%")).not.toHaveLength(0);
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

    await user.click(screen.getByRole("button", { name: "areas.expandAll" }));

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "true");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.queryByRole("button", { name: "areas.expandAll" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "areas.collapseAll" }));

    expect(areaTrigger(1)).toHaveAttribute("aria-expanded", "false");
    expect(areaTrigger(2)).toHaveAttribute("aria-expanded", "false");
  });

  it("shows expand-all while any area is closed", async () => {
    const user = userEvent.setup();
    renderReport();

    await user.click(areaTrigger(1));

    expect(
      screen.getByRole("button", { name: "areas.expandAll" }),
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
    renderReport([], { strict: true });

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

describe("a principle nobody answered", () => {
  const unanswered: HCGAnalysisReport = {
    ...report,
    areaAssessments: [{ ...makeArea(1), answered: false }, makeArea(2)],
  };

  const renderUnanswered = () =>
    render(
      <HCGSelfAssessmentReport
        report={unanswered}
        sources={[]}
        locale="en"
        createdAt="2026-08-18T00:00:00.000Z"
      />,
    );

  it("shows no level, risk or score for it, but says why", () => {
    renderUnanswered();
    const trigger = areaTrigger(1);
    expect(trigger).toHaveTextContent("areas.notAssessed");
    expect(trigger).not.toHaveTextContent("practiceLevelLabels.partial");
    expect(trigger).not.toHaveTextContent("riskLabels.medium");
    expect(trigger).not.toHaveTextContent("45%");
  });

  it("keeps them for a principle that was answered", () => {
    renderUnanswered();
    const trigger = areaTrigger(2);
    expect(trigger).toHaveTextContent("practiceLevelLabels.partial");
    expect(trigger).toHaveTextContent("45%");
  });

  it("says how many areas the total score rests on", () => {
    renderUnanswered();
    expect(screen.getByText(/summary.coverage/)).toBeInTheDocument();
  });

  it("says nothing about coverage when every area was answered", () => {
    renderReport();
    expect(screen.queryByText(/summary.coverage/)).not.toBeInTheDocument();
  });
});

describe("a self-assessment where no principle was answered", () => {
  const none: HCGAnalysisReport = {
    ...report,
    areaAssessments: [
      { ...makeArea(1), answered: false },
      { ...makeArea(2), answered: false },
    ],
  };

  it("shows no total score or level, only that nothing was answered", () => {
    render(
      <HCGSelfAssessmentReport
        report={none}
        sources={[]}
        locale="en"
        createdAt="2026-08-18T00:00:00.000Z"
      />,
    );
    expect(screen.queryByText("45%")).not.toBeInTheDocument();
    expect(
      screen.queryByText("practiceLevelLabels.partial"),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText("areas.notAssessed").length).toBeGreaterThan(0);
  });
});

describe("per-area sources", () => {
  it("lists the documents that fed the area, grouped per document", async () => {
    const user = userEvent.setup();
    renderReport([
      taggedSource(0, ["sections.prompt-1"], "https://example.gov/a"),
      taggedSource(1, ["sections.prompt-1"], "https://example.gov/a"),
      taggedSource(2, ["sections.prompt-2"], "https://example.gov/b"),
    ]);

    await user.click(areaTrigger(1));

    const body = screen
      .getByText("Summary for area 1")
      .closest("[data-slot='accordion-content']") as HTMLElement;
    expect(within(body).getByText("areas.sourcesTitle")).toBeInTheDocument();
    // Doc 0 and Doc 1 share a URL → one grouped entry, titled by first chunk.
    expect(within(body).getByRole("link", { name: /Doc 0/ })).toHaveAttribute(
      "href",
      "https://example.gov/a",
    );
    expect(within(body).queryByText(/Doc 2/)).not.toBeInTheDocument();
  });

  it("states explicitly when no sources fed the area", async () => {
    const user = userEvent.setup();
    renderReport([taggedSource(0, ["sections.prompt-2"])]);

    await user.click(areaTrigger(1));

    expect(screen.getByText("areas.sourcesEmpty")).toBeInTheDocument();
  });

  it("omits the block entirely for legacy reports without tags", async () => {
    const user = userEvent.setup();
    renderReport([
      {
        index: 0,
        content: "legacy chunk",
        title: "Legacy Doc",
        mediaType: "url",
        url: "https://example.gov/legacy",
      },
    ]);

    await user.click(areaTrigger(1));

    expect(screen.queryByText("areas.sourcesTitle")).not.toBeInTheDocument();
    expect(screen.queryByText("areas.sourcesEmpty")).not.toBeInTheDocument();
  });
});

describe("discussion points", () => {
  it("renders each point without a priority badge", async () => {
    renderReport();
    const user = userEvent.setup();
    await user.click(areaTrigger(1));

    expect(screen.getByText("Rec 1.1")).toBeInTheDocument();
    expect(screen.queryByText(/priorityLabels\./)).not.toBeInTheDocument();
  });
});

describe("a principle answered not relevant throughout", () => {
  const notRelevant: HCGAnalysisReport = {
    ...report,
    areaAssessments: [
      {
        ...makeArea(1),
        answered: false,
        notRelevant: true,
        summary: "",
        recommendations: [],
      },
      makeArea(2),
    ],
  };

  it("says it does not apply, shows no level or score, and explains instead of a summary", async () => {
    render(
      <HCGSelfAssessmentReport
        report={notRelevant}
        sources={[]}
        locale="en"
        createdAt="2026-08-18T00:00:00.000Z"
      />,
    );
    const trigger = areaTrigger(1);
    expect(trigger).toHaveTextContent("areas.notApplicable");
    expect(trigger).not.toHaveTextContent("areas.notAssessed");
    expect(trigger).not.toHaveTextContent("45%");

    const user = userEvent.setup();
    await user.click(trigger);
    expect(screen.getByText("areas.notApplicableText")).toBeInTheDocument();
  });
});

describe("print layout", () => {
  const sourcesFor12 = [
    taggedSource(0, ["sections.prompt-1", "sections.prompt-2"]),
  ];
  const renderPrint = () =>
    render(
      <HCGSelfAssessmentReport
        report={report}
        sources={sourcesFor12}
        locale="en"
        createdAt="2026-08-18T00:00:00.000Z"
        layout="print"
      />,
    );

  it("renders every area expanded, with nothing to toggle", () => {
    renderPrint();
    expect(screen.queryByRole("button")).toBeNull();
    for (const n of [1, 2]) {
      expect(screen.getByText(`Summary for area ${n}`)).toBeInTheDocument();
      expect(screen.getByText(`Rec ${n}.1`)).toBeInTheDocument();
    }
  });

  it("links each overview row to its area, and each area back to the overview", () => {
    renderPrint();
    const overview = screen.getByRole("heading", {
      level: 2,
      name: "sections.detailedOverview",
    });
    expect(overview).toHaveAttribute("id", "overview");

    for (const n of [1, 2]) {
      const heading = screen.getByRole("heading", {
        level: 3,
        name: `Area ${n}`,
      });
      const id = heading.getAttribute("id");
      expect(id).toBe(`area-${n}`);
      expect(
        screen.getByRole("link", { name: new RegExp(`^Area ${n}`) }),
      ).toHaveAttribute("href", `#${id}`);
    }
    for (const back of screen.getAllByRole("link", {
      name: "pdf.backToOverview",
    })) {
      expect(back).toHaveAttribute("href", "#overview");
    }
  });

  it("names each area heading by the area alone, so the PDF bookmark reads cleanly", () => {
    renderPrint();
    expect(
      screen.getByRole("heading", { level: 3, name: "Area 1" }),
    ).toBeInTheDocument();
  });

  it("writes reference links out in full and ends with the disclaimer", () => {
    renderPrint();
    expect(
      screen.getByRole("link", { name: "https://example.gov/doc-0" }),
    ).toHaveAttribute("href", "https://example.gov/doc-0");
    expect(screen.getByText("pdf.disclaimer")).toBeInTheDocument();
  });
});
