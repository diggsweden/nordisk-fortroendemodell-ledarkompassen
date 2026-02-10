/**
 * AI Risk Assessment form Zod schema.
 *
 * Schema for assessing AI systems according to regulatory requirements.
 * Translation keys reference colocated messages files.
 */

import { z } from "zod";

import { formRegistry } from "@/lib/schemas";

export const aiRiskAssessmentSchema = z.object({
  // =============================================================================
  // Organization & System Information (Text fields)
  // =============================================================================

  "organization-number": z.string().min(1).register(formRegistry, {
    inputType: "text",
    labelKey: "fields.organization-number.label",
    placeholderKey: "fields.organization-number.placeholder",
    aiHint: "Swedish organization number format: XXXXXX-XXXX",
    gridColumn: "half",
    sectionKey: "sections.general",
  }),

  "organization-name": z.string().min(1).register(formRegistry, {
    inputType: "text",
    labelKey: "fields.organization-name.label",
    aiHint: "Legal name of the organization",
    gridColumn: "half",
  }),

  "ai-system-name": z.string().min(1).register(formRegistry, {
    inputType: "text",
    labelKey: "fields.ai-system-name.label",
    aiHint: "Name or identifier of the AI system being assessed",
    gridColumn: "half",
  }),

  "ai-system-url": z.string().register(formRegistry, {
    inputType: "text",
    labelKey: "fields.ai-system-url.label",
    placeholderKey: "fields.ai-system-url.placeholder",
    aiHint: "URL to documentation or information about the AI system",
    gridColumn: "half",
  }),

  // =============================================================================
  // AI System Type (Select)
  // =============================================================================

  "ai-system-type": z.array(z.string()).register(formRegistry, {
    inputType: "checkbox-group",
    labelKey: "fields.ai-system-type.label",
    aiHint:
      "Select all groups that may be affected by this AI system. Consider both direct and indirect impacts.",
    optionsColumns: 2,
    options: [
      {
        value: "question-answering",
        labelKey: "fields.ai-system-type.options.question-answering",
      },
      {
        value: "image-recognition",
        labelKey: "fields.ai-system-type.options.image-recognition",
      },
      { value: "nlp", labelKey: "fields.ai-system-type.options.nlp" },
      {
        value: "sentiment-analysis",
        labelKey: "fields.ai-system-type.options.sentiment-analysis",
      },
      {
        value: "image-generation",
        labelKey: "fields.ai-system-type.options.image-generation",
      },
      {
        value: "speech-recognition",
        labelKey: "fields.ai-system-type.options.speech-recognition",
      },
      {
        value: "reinforcement-learning",
        labelKey: "fields.ai-system-type.options.reinforcement-learning",
      },
      { value: "gans", labelKey: "fields.ai-system-type.options.gans" },
      {
        value: "machine-translation",
        labelKey: "fields.ai-system-type.options.machine-translation",
      },
      {
        value: "object-detection",
        labelKey: "fields.ai-system-type.options.object-detection",
      },
      {
        value: "none",
        labelKey: "fields.ai-system-type.options.none",
        exclusive: true,
      },
    ],
  }),

  // =============================================================================
  // Affected Groups (Checkbox Group - Multi-select)
  // =============================================================================

  "affected-groups": z.array(z.string()).register(formRegistry, {
    inputType: "checkbox-group",
    labelKey: "fields.affected-groups.label",
    aiHint:
      "Select all groups that may be affected by this AI system. Consider both direct and indirect impacts.",
    optionsColumns: 2,
    sectionKey: "sections.legal-ethics",
    options: [
      {
        value: "general-public",
        labelKey: "fields.affected-groups.options.general-public",
      },
      {
        value: "children",
        labelKey: "fields.affected-groups.options.children",
      },
      { value: "elderly", labelKey: "fields.affected-groups.options.elderly" },
      {
        value: "disabilities",
        labelKey: "fields.affected-groups.options.disabilities",
      },
      {
        value: "minorities",
        labelKey: "fields.affected-groups.options.minorities",
      },
      {
        value: "low-income",
        labelKey: "fields.affected-groups.options.low-income",
      },
      {
        value: "public-sector",
        labelKey: "fields.affected-groups.options.public-sector",
      },
      {
        value: "private-sector",
        labelKey: "fields.affected-groups.options.private-sector",
      },
      {
        value: "sensitive-professional",
        labelKey: "fields.affected-groups.options.sensitive-professional",
      },
      {
        value: "law-enforcement",
        labelKey: "fields.affected-groups.options.law-enforcement",
      },
      {
        value: "employees",
        labelKey: "fields.affected-groups.options.employees",
      },
      {
        value: "students",
        labelKey: "fields.affected-groups.options.students",
      },
      {
        value: "job-seekers",
        labelKey: "fields.affected-groups.options.job-seekers",
      },
      {
        value: "housing-applicants",
        labelKey: "fields.affected-groups.options.housing-applicants",
      },
      {
        value: "migration",
        labelKey: "fields.affected-groups.options.migration",
      },
      {
        value: "none",
        labelKey: "fields.affected-groups.options.none",
        exclusive: true,
      },
    ],
  }),

  // =============================================================================
  // Ethical & Legal Compliance (Radio - Yes/No)
  // =============================================================================

  "users-informed": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.users-informed.label",
    aiHint: "Transparency about AI system operation",
    options: [
      { value: "yes", labelKey: "fields.users-informed.options.yes" },
      { value: "no", labelKey: "fields.users-informed.options.no" },
    ],
  }),

  "data-usage-lawful": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.data-usage-lawful.label",
    aiHint: "Legal basis for data processing under GDPR or other regulations",
    options: [
      { value: "yes", labelKey: "fields.data-usage-lawful.options.yes" },
      { value: "no", labelKey: "fields.data-usage-lawful.options.no" },
    ],
  }),

  "sensitive-data-processed": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.sensitive-data-processed.label",
    aiHint:
      "Special category data under GDPR: health, biometric, religious, political, etc.",
    options: [
      { value: "yes", labelKey: "fields.sensitive-data-processed.options.yes" },
      { value: "no", labelKey: "fields.sensitive-data-processed.options.no" },
    ],
  }),

  "discrimination-analysis": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.discrimination-analysis.label",
    aiHint:
      "Risk analysis for potential bias and discriminatory outcomes from AI decisions",
    options: [
      { value: "yes", labelKey: "fields.discrimination-analysis.options.yes" },
      { value: "no", labelKey: "fields.discrimination-analysis.options.no" },
    ],
  }),

  "social-scoring": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.social-scoring.label",
    aiHint: "Social scoring is prohibited under EU AI Act for general purposes",
    options: [
      { value: "yes", labelKey: "fields.social-scoring.options.yes" },
      { value: "no", labelKey: "fields.social-scoring.options.no" },
    ],
  }),

  "biometric-identification": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.biometric-identification.label",
    aiHint:
      "Real-time biometric identification in public spaces is heavily regulated",
    options: [
      { value: "yes", labelKey: "fields.biometric-identification.options.yes" },
      { value: "no", labelKey: "fields.biometric-identification.options.no" },
    ],
  }),

  // =============================================================================
  // System Usage Areas (Checkbox Group - Multi-select)
  // =============================================================================

  "system-used-in": z.array(z.string()).register(formRegistry, {
    inputType: "checkbox-group",
    labelKey: "fields.system-used-in.label",
    aiHint:
      "High-risk areas under EU AI Act require additional compliance measures",
    options: [
      {
        value: "infrastructure",
        labelKey: "fields.system-used-in.options.infrastructure",
      },
      {
        value: "education",
        labelKey: "fields.system-used-in.options.education",
      },
      {
        value: "employment",
        labelKey: "fields.system-used-in.options.employment",
      },
      {
        value: "law-enforcement",
        labelKey: "fields.system-used-in.options.law-enforcement",
      },
      {
        value: "healthcare",
        labelKey: "fields.system-used-in.options.healthcare",
      },
      {
        value: "none",
        labelKey: "fields.system-used-in.options.none",
        exclusive: true,
      },
    ],
  }),

  "license-requirements": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.license-requirements.label",
    aiHint: "License requirements for the AI system",
    options: [
      { value: "yes", labelKey: "fields.license-requirements.options.yes" },
      { value: "no", labelKey: "fields.license-requirements.options.no" },
    ],
  }),

  // =============================================================================
  // Security & Documentation (Radio - Yes/No)
  // =============================================================================

  "security-analysis": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.security-analysis.label",
    aiHint: "Information security assessment of the AI system",
    sectionKey: "sections.data-security-1",
    options: [
      { value: "yes", labelKey: "fields.security-analysis.options.yes" },
      { value: "no", labelKey: "fields.security-analysis.options.no" },
    ],
  }),

  // =============================================================================
  // System Information (Radio - Yes/No)
  // =============================================================================

  "organization-responsibility": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.organization-responsibility.label",
    aiHint: "Organization responsibility for the AI system",
    sectionKey: "sections.system-info",
    options: [
      {
        value: "yes",
        labelKey: "fields.organization-responsibility.options.yes",
      },
      {
        value: "no",
        labelKey: "fields.organization-responsibility.options.no",
      },
    ],
  }),

  "system-components": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.system-components.label",
    aiHint: "System components that may influence AI outcomes",
    options: [
      { value: "yes", labelKey: "fields.system-components.options.yes" },
      { value: "no", labelKey: "fields.system-components.options.no" },
    ],
  }),

  // =============================================================================
  // Data Sharing (Radio - Yes/No)
  // =============================================================================

  "data-sharing-third-party": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.data-sharing-third-party.label",
    aiHint: "Third-party data sharing requires data processing agreements",
    sectionKey: "sections.data-security-2",
    options: [
      { value: "yes", labelKey: "fields.data-sharing-third-party.options.yes" },
      { value: "no", labelKey: "fields.data-sharing-third-party.options.no" },
    ],
  }),

  "data-sharing-misuse": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.data-sharing-misuse.label",
    aiHint: "Safeguards against data misuse by third parties",
    options: [
      { value: "yes", labelKey: "fields.data-sharing-misuse.options.yes" },
      { value: "no", labelKey: "fields.data-sharing-misuse.options.no" },
    ],
  }),

  // =============================================================================
  // Data Availability (Select)
  // =============================================================================

  "data-availability": z
    .enum(["continuous", "limited-time", "changing", "incomplete", "none"])
    .register(formRegistry, {
      inputType: "select",
      labelKey: "fields.data-availability.label",
      aiHint: "Availability and quality of training/operational data",
      options: [
        {
          value: "continuous",
          labelKey: "fields.data-availability.options.continuous",
        },
        {
          value: "limited-time",
          labelKey: "fields.data-availability.options.limited-time",
        },
        {
          value: "changing",
          labelKey: "fields.data-availability.options.changing",
        },
        {
          value: "incomplete",
          labelKey: "fields.data-availability.options.incomplete",
        },
        { value: "none", labelKey: "fields.data-availability.options.none" },
      ],
    }),

  // =============================================================================
  // Data Storage (Checkbox Group - Multi-select)
  // =============================================================================

  "data-storage": z.array(z.string()).register(formRegistry, {
    inputType: "checkbox-group",
    labelKey: "fields.data-storage.label",
    aiHint: "Where and how data is stored affects security and compliance",
    options: [
      {
        value: "own-servers",
        labelKey: "fields.data-storage.options.own-servers",
      },
      {
        value: "third-parties-within-eu",
        labelKey: "fields.data-storage.options.third-parties-within-eu",
      },
      {
        value: "third-parties-outside-eu",
        labelKey: "fields.data-storage.options.third-parties-outside-eu",
      },
      {
        value: "user-device",
        labelKey: "fields.data-storage.options.user-device",
      },
      {
        value: "no-storage",
        labelKey: "fields.data-storage.options.no-storage",
        exclusive: true,
      },
      {
        value: "other",
        labelKey: "fields.data-storage.options.other",
        exclusive: true,
      },
    ],
  }),

  "data-storage-misuse": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.data-storage-misuse.label",
    aiHint: "Safeguards for third-party storage providers",
    options: [
      { value: "yes", labelKey: "fields.data-storage-misuse.options.yes" },
      { value: "no", labelKey: "fields.data-storage-misuse.options.no" },
    ],
  }),

  // =============================================================================
  // Data Protection Methods (Checkbox Group - Multi-select)
  // =============================================================================

  "data-protection-methods": z.array(z.string()).register(formRegistry, {
    inputType: "checkbox-group",
    labelKey: "fields.data-protection-methods.label",
    aiHint: "Technical and organizational measures for data protection",
    options: [
      {
        value: "encryption",
        labelKey: "fields.data-protection-methods.options.encryption",
      },
      {
        value: "access-control",
        labelKey: "fields.data-protection-methods.options.access-control",
      },
      {
        value: "anonymization",
        labelKey: "fields.data-protection-methods.options.anonymization",
      },
      {
        value: "audits",
        labelKey: "fields.data-protection-methods.options.audits",
      },
      {
        value: "other",
        labelKey: "fields.data-protection-methods.options.other",
        exclusive: true,
      },
      {
        value: "none",
        labelKey: "fields.data-protection-methods.options.none",
        exclusive: true,
      },
    ],
  }),

  "data-retention": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.data-retention.label",
    aiHint: "Data retention policies and deletion requirements",
    options: [
      { value: "yes", labelKey: "fields.data-retention.options.yes" },
      { value: "no", labelKey: "fields.data-retention.options.no" },
    ],
  }),

  "collection-bias": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.collection-bias.label",
    aiHint: "Bias in training or test data can lead to discriminatory outcomes",
    options: [
      { value: "yes", labelKey: "fields.collection-bias.options.yes" },
      { value: "no", labelKey: "fields.collection-bias.options.no" },
    ],
  }),

  // =============================================================================
  // System Operations (Radio - Yes/No)
  // =============================================================================

  "automatic-updates": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.automatic-updates.label",
    aiHint: "Automatic updates may require change management procedures",
    sectionKey: "sections.model-performance",
    options: [
      { value: "yes", labelKey: "fields.automatic-updates.options.yes" },
      { value: "no", labelKey: "fields.automatic-updates.options.no" },
    ],
  }),

  "reproducible-results": z
    .enum(["yes", "no", "not-applicable"])
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.reproducible-results.label",
      aiHint:
        "Reproducibility is important for auditing and verification purposes",
      options: [
        { value: "yes", labelKey: "fields.reproducible-results.options.yes" },
        { value: "no", labelKey: "fields.reproducible-results.options.no" },
        {
          value: "not-applicable",
          labelKey: "fields.reproducible-results.options.not-applicable",
        },
      ],
    }),

  // =============================================================================
  // Training Measurements (Checkbox Group - Multi-select)
  // =============================================================================

  "training-measurements": z.array(z.string()).register(formRegistry, {
    inputType: "checkbox-group",
    labelKey: "fields.training-measurements.label",
    aiHint: "Performance metrics used during model training and evaluation",
    options: [
      {
        value: "confusion-matrix",
        labelKey: "fields.training-measurements.options.confusion-matrix",
      },
      {
        value: "lift-curve",
        labelKey: "fields.training-measurements.options.lift-curve",
      },
      {
        value: "roc-curve",
        labelKey: "fields.training-measurements.options.roc-curve",
      },
      {
        value: "accuracy-score",
        labelKey: "fields.training-measurements.options.accuracy-score",
      },
      {
        value: "other",
        labelKey: "fields.training-measurements.options.other",
      },
      {
        value: "not-applicable",
        labelKey: "fields.training-measurements.options.not-applicable",
        exclusive: true,
      },
      {
        value: "no-measurement",
        labelKey: "fields.training-measurements.options.no-measurement",
        exclusive: true,
      },
      {
        value: "none",
        labelKey: "fields.training-measurements.options.none",
        exclusive: true,
      },
    ],
  }),

  // =============================================================================
  // Testing & Monitoring (Radio - Yes/No)
  // =============================================================================

  "user-testing": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.user-testing.label",
    aiHint: "Testing with actual end users before deployment",
    options: [
      { value: "yes", labelKey: "fields.user-testing.options.yes" },
      { value: "no", labelKey: "fields.user-testing.options.no" },
    ],
  }),

  "traceability-monitoring": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.traceability-monitoring.label",
    aiHint: "Ability to trace AI decisions and monitor system behavior",
    options: [
      { value: "yes", labelKey: "fields.traceability-monitoring.options.yes" },
      { value: "no", labelKey: "fields.traceability-monitoring.options.no" },
    ],
  }),

  "malfunction-planning": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.malfunction-planning.label",
    aiHint: "Procedures for handling AI system failures or errors",
    options: [
      { value: "yes", labelKey: "fields.malfunction-planning.options.yes" },
      { value: "no", labelKey: "fields.malfunction-planning.options.no" },
    ],
  }),

  "system-optimization": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.system-optimization.label",
    aiHint: "Continuous improvement based on performance data",
    options: [
      { value: "yes", labelKey: "fields.system-optimization.options.yes" },
      { value: "no", labelKey: "fields.system-optimization.options.no" },
    ],
  }),

  // =============================================================================
  // Transparency & Notification (Radio - Yes/No)
  // =============================================================================

  "ai-interaction-notification": z
    .enum(["yes", "no", "not-applicable"])
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.ai-interaction-notification.label",
      aiHint: "Required under EU AI Act for certain AI systems",
      sectionKey: "sections.transparency-control",
      options: [
        {
          value: "yes",
          labelKey: "fields.ai-interaction-notification.options.yes",
        },
        {
          value: "no",
          labelKey: "fields.ai-interaction-notification.options.no",
        },
        {
          value: "not-applicable",
          labelKey: "fields.ai-interaction-notification.options.not-applicable",
        },
      ],
    }),

  "ai-content-notification": z
    .enum(["yes", "no", "not-applicable"])
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.ai-content-notification.label",
      aiHint: "Notification when content is AI-generated",
      options: [
        {
          value: "yes",
          labelKey: "fields.ai-content-notification.options.yes",
        },
        { value: "no", labelKey: "fields.ai-content-notification.options.no" },
        {
          value: "not-applicable",
          labelKey: "fields.ai-content-notification.options.not-applicable",
        },
      ],
    }),

  "decision-making-used": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.decision-making-used.label",
    aiHint: "Decision-making is used by the AI system",
    options: [
      { value: "yes", labelKey: "fields.decision-making-used.options.yes" },
      { value: "no", labelKey: "fields.decision-making-used.options.no" },
    ],
  }),

  "system-explainability": z
    .enum(["yes", "no", "not-applicable"])
    .register(formRegistry, {
      inputType: "radio",
      labelKey: "fields.system-explainability.label",
      aiHint: "Ability to explain AI decisions to affected individuals",
      options: [
        { value: "yes", labelKey: "fields.system-explainability.options.yes" },
        { value: "no", labelKey: "fields.system-explainability.options.no" },
        {
          value: "not-applicable",
          labelKey: "fields.system-explainability.options.not-applicable",
        },
      ],
    }),

  // =============================================================================
  // Decision Making (Select)
  // =============================================================================

  "decision-making": z
    .enum(["automated", "assisted", "human", "not-applicable"])
    .register(formRegistry, {
      inputType: "select",
      labelKey: "fields.decision-making.label",
      aiHint:
        "Level of human involvement in AI-assisted decision-making processes",
      options: [
        {
          value: "automated",
          labelKey: "fields.decision-making.options.automated",
        },
        {
          value: "assisted",
          labelKey: "fields.decision-making.options.assisted",
        },
        { value: "human", labelKey: "fields.decision-making.options.human" },
        {
          value: "not-applicable",
          labelKey: "fields.decision-making.options.not-applicable",
        },
      ],
    }),

  "decision-notification": z.enum(["yes", "no"]).register(formRegistry, {
    inputType: "radio",
    labelKey: "fields.decision-notification.label",
    aiHint:
      "Individuals have right to know about automated decision-making under GDPR",
    options: [
      { value: "yes", labelKey: "fields.decision-notification.options.yes" },
      { value: "no", labelKey: "fields.decision-notification.options.no" },
    ],
  }),
});

export type AIRiskAssessmentFormData = z.infer<typeof aiRiskAssessmentSchema>;
