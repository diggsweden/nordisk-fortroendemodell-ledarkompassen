/**
 * Report component for AI Risk Assessment analysis results.
 *
 * Server-rendered component that displays the structured analysis report.
 * Each section corresponds to a part of the analysisReportSchema.
 */

/*
 * Note: This component uses array indices as keys in several places.
 * This is intentional for static report content that never reorders.
 */

import type {
  AnalysisReport,
  ComplianceArea,
  ComplianceStatus,
  RiskLevel,
  RoadmapItem,
} from "./report-schema";

// =============================================================================
// Utility Components
// =============================================================================

function StatusBadge({ status }: { status: ComplianceStatus }) {
  const colors: Record<ComplianceStatus, string> = {
    compliant:
      "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
    partial:
      "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
    "non-compliant":
      "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
    "requires-review":
      "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  };

  const labels: Record<ComplianceStatus, string> = {
    compliant: "Compliant",
    partial: "Partial",
    "non-compliant": "Non-Compliant",
    "requires-review": "Requires Review",
  };

  return (
    <span
      className={`px-2 py-1 rounded-full text-xs font-medium ${colors[status]}`}
    >
      {labels[status]}
    </span>
  );
}

function RiskBadge({ level }: { level: RiskLevel }) {
  const colors: Record<RiskLevel, string> = {
    low: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
    medium:
      "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
    high: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
    critical: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
  };

  return (
    <span
      className={`px-2 py-1 rounded-full text-xs font-medium uppercase ${colors[level]}`}
    >
      {level}
    </span>
  );
}

function ScoreGauge({ score, label }: { score: number; label?: string }) {
  const getColor = (s: number) => {
    if (s >= 80) return "text-green-600 dark:text-green-400";
    if (s >= 60) return "text-yellow-600 dark:text-yellow-400";
    if (s >= 40) return "text-orange-600 dark:text-orange-400";
    return "text-red-600 dark:text-red-400";
  };

  return (
    <div className="text-center">
      <div className={`text-4xl font-bold ${getColor(score)}`}>{score}</div>
      {label && (
        <div className="text-sm text-gray-500 dark:text-gray-400">{label}</div>
      )}
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-8">
      <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4 pb-2 border-b border-gray-200 dark:border-gray-700">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-4 ${className}`}
    >
      {children}
    </div>
  );
}

// =============================================================================
// Section Components
// =============================================================================

function ExecutiveSummary({
  data,
}: {
  data: AnalysisReport["executiveSummary"];
}) {
  return (
    <Section title="Executive Summary">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card className="text-center">
          <ScoreGauge score={data.overallScore} label="Overall Score" />
        </Card>
        <Card className="text-center">
          <div className="mb-2">
            <StatusBadge status={data.complianceLevel} />
          </div>
          <div className="text-sm text-gray-500 dark:text-gray-400">
            Compliance Level
          </div>
        </Card>
        <Card>
          <h3 className="font-medium text-gray-900 dark:text-white mb-2">
            Key Strengths
          </h3>
          <ul className="text-sm text-gray-600 dark:text-gray-300 space-y-1">
            {data.keyStrengths.map((strength) => (
              <li key={strength} className="flex items-start">
                <span className="text-green-500 mr-2">✓</span>
                {strength}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {data.criticalGaps.length > 0 && (
        <Card className="bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800 mb-4">
          <h3 className="font-medium text-red-800 dark:text-red-300 mb-2">
            Critical Gaps
          </h3>
          <ul className="text-sm text-red-700 dark:text-red-400 space-y-1">
            {data.criticalGaps.map((gap) => (
              <li key={gap} className="flex items-start">
                <span className="mr-2">⚠</span>
                {gap}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h3 className="font-medium text-gray-900 dark:text-white mb-2">
          Recommendation Summary
        </h3>
        <p className="text-gray-600 dark:text-gray-300">
          {data.recommendationSummary}
        </p>
      </Card>
    </Section>
  );
}

function ComplianceAreaCard({ area }: { area: ComplianceArea }) {
  return (
    <Card className="mb-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-medium text-gray-900 dark:text-white">
          {area.area}
        </h3>
        <div className="flex items-center gap-2">
          <StatusBadge status={area.status} />
          <RiskBadge level={area.riskLevel} />
        </div>
      </div>

      <div className="flex items-center gap-4 mb-3">
        <div className="text-2xl font-bold text-gray-900 dark:text-white">
          {area.score}%
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300 flex-1">
          {area.summary}
        </p>
      </div>

      {area.keyFindings.length > 0 && (
        <div className="mb-3">
          <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Key Findings
          </h4>
          <ul className="text-sm text-gray-600 dark:text-gray-400 space-y-1">
            {area.keyFindings.map((finding) => (
              <li key={finding}>• {finding}</li>
            ))}
          </ul>
        </div>
      )}

      {area.regulatoryReferences.length > 0 && (
        <div className="text-xs text-gray-500 dark:text-gray-500">
          References: {area.regulatoryReferences.join(", ")}
        </div>
      )}
    </Card>
  );
}

function ComplianceAreasSection({ areas }: { areas: ComplianceArea[] }) {
  return (
    <Section title="Compliance Areas">
      {areas.map((area) => (
        <ComplianceAreaCard key={area.area} area={area} />
      ))}
    </Section>
  );
}

function RiskAssessmentSection({
  data,
}: {
  data: AnalysisReport["riskAssessment"];
}) {
  return (
    <Section title="Risk Assessment">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        <Card>
          <h3 className="font-medium text-gray-900 dark:text-white mb-3">
            Overall Risk Level
          </h3>
          <div className="flex items-center gap-3">
            <RiskBadge level={data.overallRiskLevel} />
            <span className="text-sm text-gray-600 dark:text-gray-300">
              {data.riskSummary}
            </span>
          </div>
        </Card>

        <Card>
          <h3 className="font-medium text-gray-900 dark:text-white mb-3">
            Risk Matrix
          </h3>
          <div className="grid grid-cols-4 gap-2 text-center text-sm">
            <div>
              <div className="font-bold text-red-600">
                {data.riskMatrix.critical}
              </div>
              <div className="text-xs text-gray-500">Critical</div>
            </div>
            <div>
              <div className="font-bold text-orange-600">
                {data.riskMatrix.high}
              </div>
              <div className="text-xs text-gray-500">High</div>
            </div>
            <div>
              <div className="font-bold text-yellow-600">
                {data.riskMatrix.medium}
              </div>
              <div className="text-xs text-gray-500">Medium</div>
            </div>
            <div>
              <div className="font-bold text-green-600">
                {data.riskMatrix.low}
              </div>
              <div className="text-xs text-gray-500">Low</div>
            </div>
          </div>
        </Card>
      </div>

      {data.identifiedRisks.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-medium text-gray-900 dark:text-white">
            Identified Risks
          </h3>
          {data.identifiedRisks.map((risk) => (
            <Card key={risk.category}>
              <div className="flex items-center justify-between mb-2">
                <span className="font-medium text-gray-900 dark:text-white">
                  {risk.category}
                </span>
                <RiskBadge level={risk.overallRisk} />
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">
                {risk.description}
              </p>
              {risk.mitigationStrategies.length > 0 && (
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-medium">Mitigation:</span>{" "}
                  {risk.mitigationStrategies.join("; ")}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </Section>
  );
}

function RegulatoryAlignmentSection({
  data,
}: {
  data: AnalysisReport["regulatoryAlignment"];
}) {
  const { euAiAct, gdprCompliance, nationalRegulations } = data;

  return (
    <Section title="Regulatory Alignment">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <h3 className="font-medium text-gray-900 dark:text-white mb-3">
            EU AI Act
          </h3>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600 dark:text-gray-400">
                Risk Category:
              </span>
              <span className="font-medium capitalize">
                {euAiAct.riskCategory}
              </span>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {euAiAct.explanation}
            </p>
            {euAiAct.requirements.length > 0 && (
              <div className="text-xs text-gray-500">
                Requirements: {euAiAct.requirements.join(", ")}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <h3 className="font-medium text-gray-900 dark:text-white mb-3">
            GDPR Compliance
          </h3>
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <ScoreGauge score={gdprCompliance.score} />
              <StatusBadge status={gdprCompliance.status} />
            </div>
            {gdprCompliance.keyIssues.length > 0 && (
              <ul className="text-sm text-gray-600 dark:text-gray-300 space-y-1">
                {gdprCompliance.keyIssues.map((issue) => (
                  <li key={issue}>• {issue}</li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {nationalRegulations.length > 0 && (
        <Card className="mt-4">
          <h3 className="font-medium text-gray-900 dark:text-white mb-2">
            National Regulations
          </h3>
          <ul className="text-sm text-gray-600 dark:text-gray-300 space-y-1">
            {nationalRegulations.map((reg) => (
              <li key={reg}>• {reg}</li>
            ))}
          </ul>
        </Card>
      )}
    </Section>
  );
}

function RoadmapItemCard({ item }: { item: RoadmapItem }) {
  const priorityColors: Record<string, string> = {
    critical: "border-l-red-500",
    high: "border-l-orange-500",
    medium: "border-l-yellow-500",
    low: "border-l-green-500",
  };

  return (
    <div
      className={`bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 border-l-4 ${priorityColors[item.priority]} p-3`}
    >
      <div className="flex items-center justify-between mb-1">
        <span className="font-medium text-gray-900 dark:text-white">
          {item.title}
        </span>
        <span className="text-xs text-gray-500 capitalize">
          {item.timeframe}
        </span>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        {item.description}
      </p>
    </div>
  );
}

function ImplementationRoadmapSection({
  data,
}: {
  data: AnalysisReport["implementationRoadmap"];
}) {
  const phases = [
    { key: "immediate", title: "Immediate (0-1 month)", items: data.immediate },
    {
      key: "shortTerm",
      title: "Short-term (1-3 months)",
      items: data.shortTerm,
    },
    {
      key: "mediumTerm",
      title: "Medium-term (3-6 months)",
      items: data.mediumTerm,
    },
    { key: "longTerm", title: "Long-term (6+ months)", items: data.longTerm },
  ] as const;

  return (
    <Section title="Implementation Roadmap">
      <div className="space-y-6">
        {phases.map(
          (phase) =>
            phase.items.length > 0 && (
              <div key={phase.key}>
                <h3 className="font-medium text-gray-900 dark:text-white mb-3">
                  {phase.title}
                </h3>
                <div className="space-y-2">
                  {phase.items.map((item) => (
                    <RoadmapItemCard key={item.title} item={item} />
                  ))}
                </div>
              </div>
            ),
        )}
      </div>
    </Section>
  );
}

function AdditionalConsiderationsSection({
  data,
}: {
  data: AnalysisReport["additionalConsiderations"];
}) {
  const sections = [
    { title: "Stakeholder Engagement", items: data.stakeholderEngagement },
    { title: "Monitoring", items: data.monitoring },
    { title: "Training & Capacity Building", items: data.training },
    { title: "Documentation", items: data.documentation },
  ];

  return (
    <Section title="Additional Considerations">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sections.map(
          (section) =>
            section.items.length > 0 && (
              <Card key={section.title}>
                <h3 className="font-medium text-gray-900 dark:text-white mb-2">
                  {section.title}
                </h3>
                <ul className="text-sm text-gray-600 dark:text-gray-300 space-y-1">
                  {section.items.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </Card>
            ),
        )}
      </div>
    </Section>
  );
}

// =============================================================================
// Main Report Component
// =============================================================================

type Props = {
  report: AnalysisReport;
  locale?: string;
};

export function AIRiskAssessmentReport({ report }: Props) {
  return (
    <div className="space-y-8">
      <ExecutiveSummary data={report.executiveSummary} />
      <ComplianceAreasSection areas={report.complianceAreas} />
      <RiskAssessmentSection data={report.riskAssessment} />
      <RegulatoryAlignmentSection data={report.regulatoryAlignment} />
      <ImplementationRoadmapSection data={report.implementationRoadmap} />
      <AdditionalConsiderationsSection data={report.additionalConsiderations} />

      {/* Metadata Footer */}
      <div className="text-xs text-gray-400 dark:text-gray-500 pt-4 border-t border-gray-200 dark:border-gray-700">
        <p>AI System: {report.metadata.aiSystemName}</p>
        <p>Organization: {report.metadata.organizationName}</p>
        <p>Analysis Version: {report.metadata.analysisVersion}</p>
      </div>
    </div>
  );
}
