/**
 * Client-safe registry of form ids.
 *
 * Forms are identified by id everywhere — including the internal route
 * (`/form/[formId]`), which never surfaces in the address bar on the per-form
 * subdomains (see `@/lib/form-hosts` and the proxy virtualization).
 *
 * This module must stay free of server-only imports so client components and
 * the proxy can share it without pulling in the full form registry.
 */

export const FORM_IDS = [
  "ai-risk-assessment",
  "hcg-self-assessment",
  "wizard-hcg-self-assessment",
] as const;

/** A registered form id — misspelling one anywhere is a build error. */
export type FormId = (typeof FORM_IDS)[number];
