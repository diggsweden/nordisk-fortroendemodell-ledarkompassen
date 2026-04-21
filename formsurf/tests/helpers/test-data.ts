/**
 * Test data factories for integration tests.
 * Generates realistic payloads matching the application schemas.
 */

/** Minimal valid field state for AI risk assessment form. */
export function createMinimalFieldState() {
  return {
    "organization-name": "Test Organization AB",
    "organization-number": "556677-8901",
    "ai-system-name": "TestAI Classification System",
    "ai-system-type": ["nlp", "question-answering"],
    "affected-groups": ["general-public"],
    "users-informed": "yes",
    "data-usage-lawful": "yes",
    "sensitive-data-processed": "no",
    "discrimination-analysis": "yes",
    "social-scoring": "no",
    "biometric-identification": "no",
    "system-used-in": ["none"],
    "license-requirements": "no",
    "security-analysis": "yes",
    "organization-responsibility": "yes",
    "system-components": "yes",
    "data-sharing-third-party": "no",
    "data-sharing-misuse": "no",
    "data-availability": "continuous",
    "data-storage": ["own-servers"],
    "data-storage-misuse": "no",
    "data-protection-methods": ["encryption", "access-control"],
    "data-retention": "yes",
    "collection-bias": "no",
    "automatic-updates": "yes",
    "reproducible-results": "yes",
    "training-measurements": ["accuracy-score", "confusion-matrix"],
    "user-testing": "yes",
    "traceability-monitoring": "yes",
    "malfunction-planning": "yes",
    "system-optimization": "yes",
    "ai-interaction-notification": "yes",
    "ai-content-notification": "yes",
    "decision-making-used": "yes",
    "decision-making": "assisted",
    "decision-notification": "yes",
    "system-explainability": "yes",
  } as const;
}

/** Convert field state to FormData (for server action tests). */
export function fieldStateToFormData(
  fieldState: Record<string, string | string[]>,
): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fieldState)) {
    if (Array.isArray(value)) {
      for (const v of value) {
        fd.append(key, v);
      }
    } else {
      fd.append(key, value);
    }
  }
  return fd;
}

/** A simple chat message payload for /api/chat tests. */
export function createChatPayload(overrides?: {
  message?: string;
  formId?: string;
  locale?: string;
}) {
  return {
    id: crypto.randomUUID(),
    message: {
      id: crypto.randomUUID(),
      role: "user" as const,
      parts: [
        {
          type: "text" as const,
          text:
            overrides?.message ??
            "What fields do I need to fill out for this form?",
        },
      ],
      createdAt: new Date().toISOString(),
    },
    formId: overrides?.formId ?? "ai-risk-assessment",
    fieldState: {},
    locale: overrides?.locale ?? "en",
  };
}

/** Create a minimal PNG buffer for upload tests (1x1 transparent pixel). */
export function createTestPng(): ArrayBuffer {
  const png = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
    0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x62, 0x00, 0x00, 0x00, 0x02,
    0x00, 0x01, 0xe2, 0x21, 0xbc, 0x33, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
    0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  return png.buffer;
}

/** Create a stored conversation fixture. */
export function createStoredConversation(formId = "ai-risk-assessment") {
  return {
    formId,
    messages: [
      {
        id: crypto.randomUUID(),
        role: "user" as const,
        parts: [{ type: "text" as const, text: "Hello" }],
        createdAt: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        role: "assistant" as const,
        parts: [{ type: "text" as const, text: "Hello! How can I help you?" }],
        createdAt: new Date().toISOString(),
      },
    ],
    lastCitationIndex: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
