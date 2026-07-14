/**
 * Subdomain -> form virtualization map.
 *
 * When FormSurf is served on a per-form subdomain (e.g. `ai.example.com`),
 * the subdomain root renders that form directly and the `/form/<slug>` path is
 * hidden. Upsun routes each subdomain to the same frontend app, preserving the
 * `Host` header so the proxy can branch on it.
 *
 * Shared by the proxy (server) and the language selector (client), so this
 * module must stay free of server-only imports.
 */

import type { FormId } from "@/forms/form-ids";

/**
 * Leftmost host label -> form id. Values are typed against the slug registry,
 * so a typo'd or renamed form id is a build error. A test asserts these labels
 * stay in sync with the routes in `.upsun/config.yaml`.
 */
export const SUBDOMAIN_TO_FORM_ID: Record<string, FormId> = {
  fortroendemodellen: "ai-risk-assessment",
  ledarkompassen: "hcg-self-assessment",
  wizard: "wizard-hcg-self-assessment",
};

/**
 * Resolve the form id for a host, matched on the leftmost label so it works
 * across the Upsun default domain, a custom domain, and `*.localhost` in dev.
 *
 * @param host - A `Host` header value or `window.location.hostname`.
 */
export function getFormIdForHost(
  host: string | null | undefined,
): string | undefined {
  if (!host) return undefined;
  const label = host.split(":")[0].split(".")[0];
  return SUBDOMAIN_TO_FORM_ID[label];
}

/**
 * Reverse lookup: the subdomain label a form is virtualized on, if any.
 *
 * Used to build a cross-subdomain link to a form that is NOT the current
 * host's form (that form is only reachable at its own subdomain root).
 */
export function getSubdomainForFormId(formId: string): string | undefined {
  return Object.entries(SUBDOMAIN_TO_FORM_ID).find(
    ([, id]) => id === formId,
  )?.[0];
}

/**
 * The name Matomo Form Analytics tracks a form under (the `<form name>`
 * attribute). Virtualized forms keep their public product label — matching
 * the data collected since tracking began — and unmapped forms fall back to
 * their form id so they never report under another product's name.
 */
export function getAnalyticsFormName(formId: string): string {
  return getSubdomainForFormId(formId) ?? formId;
}
