/**
 * Per-form analytics attribution.
 *
 * Renders a plain inline script that queues the form id before the trackers
 * load: MatomoScript uses next/script with `afterInteractive`, while inline
 * scripts execute during document parse — so the initial `trackPageView`
 * and every later event (e.g. the feedback form) carry the form id.
 *
 * Pushes to both trackers:
 *   - Matomo custom dimension (configure the dimension in Matomo admin and
 *     set NEXT_PUBLIC_MATOMO_FORM_DIMENSION_ID to its id; defaults to 1)
 *   - Matomo Tag Manager data layer as `form-id`
 *
 * Harmless when analytics are disabled — the arrays are never consumed.
 */

const DIMENSION_ID = Number(
  process.env.NEXT_PUBLIC_MATOMO_FORM_DIMENSION_ID ?? "1",
);

type Props = {
  formId: string;
};

export function MatomoFormDimension({ formId }: Props) {
  const js =
    `window._paq = window._paq || [];` +
    `window._paq.push(["setCustomDimension", ${String(DIMENSION_ID)}, ${JSON.stringify(formId)}]);` +
    `window._mtm = window._mtm || [];` +
    `window._mtm.push({ "form-id": ${JSON.stringify(formId)} });`;

  return (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: static script built from a known form id; JSON.stringify escapes it
    <script dangerouslySetInnerHTML={{ __html: js }} />
  );
}
