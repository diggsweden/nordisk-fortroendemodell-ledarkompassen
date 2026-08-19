"use client";

/**
 * Matomo Tag Manager loader — one container per form.
 *
 * FormSurf serves several forms as separate "sites" under per-form subdomains
 * (see `@/lib/form-hosts`), each with its own MTM container, so the container
 * cannot be a single global env var.
 *
 * The form is resolved from the subdomain on the CLIENT on purpose: reading
 * `headers()` in the root layout would make every route dynamic under
 * `cacheComponents`. Server render and first client render emit nothing (they
 * must match to avoid a hydration mismatch); `useEffect` then resolves the host
 * and mounts the container — the same approach as `@/components/navigation/form-link`.
 *
 * The only cost versus resolving on the server is the lost SSR
 * `<link rel="preload">`: `next/script`'s `afterInteractive` strategy injects
 * the tag from an effect either way, so nothing executes earlier on the server.
 *
 * Analytics config comes from the container itself — each container must carry
 * its own Matomo Analytics tag (site id + tracker URL). There is no `_paq`
 * bootstrap here.
 */

import Script from "next/script";
import { useEffect, useState } from "react";
import type { FormId } from "@/forms/form-ids";
import { getFormIdForHost } from "@/lib/form-hosts";

/**
 * Matomo Tag Manager container script per form. Keys are typed against the
 * slug registry, so a renamed form id is a build error. A form left out of
 * this map is simply not tracked.
 */
const MTM_CONTAINERS: Partial<Record<FormId, string>> = {
  // Förtroendemodellen — container's Matomo Analytics tag reports to site 20.
  "ai-risk-assessment": "container_9DnF8wKu.js",
  // Ledarkompassen — site 21.
  "hcg-self-assessment": "container_pr9DFmgM.js",
};

/** Base URL of the Matomo instance hosting the container scripts. */
const MTM_BASE_URL =
  process.env.NEXT_PUBLIC_MATOMO_URL ?? "https://webbanalys.digg.se";

export function MatomoTagManager() {
  const [container, setContainer] = useState<string>();

  useEffect(() => {
    const formId = getFormIdForHost(window.location.hostname);
    if (formId) setContainer(MTM_CONTAINERS[formId]);
  }, []);

  if (!container) return null;

  return (
    <>
      {/*
        Split into two scripts deliberately. Both are `afterInteractive`, so
        `next/script` loads them from effects in mount order: the inline queue
        init is appended (and therefore executes) synchronously before the
        container tag is appended, guaranteeing `_mtm` and `mtm.Start` exist
        before the container evaluates. Using `src` for the container also
        gets it a React `preload`, which hand-rolled `insertBefore` injection
        does not.
      */}
      <Script
        id="mtm-init"
        strategy="afterInteractive"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: inline MTM queue bootstrap, no user input
        dangerouslySetInnerHTML={{
          __html: `(function(w,l){w[l]=w[l]||[];w[l].push({'mtm.startTime':(new Date().getTime()),'event':'mtm.Start'});})(window,'_mtm');`,
        }}
      />
      <Script
        id="mtm-container"
        strategy="afterInteractive"
        src={`${MTM_BASE_URL}/js/${container}`}
      />
    </>
  );
}
