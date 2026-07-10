"use client";

import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { Link as IntlLink } from "@/i18n/routing";
import { getFormIdForHost, getSubdomainForFormId } from "@/lib/form-hosts";

type FormLinkProps = {
  /** The target form's id (see `@/forms/slugs`). */
  formId: string;
  /** The target form's localized slug, used for the default `/form/[formSlug]` href. */
  formSlug: string;
  children: React.ReactNode;
} & Omit<React.ComponentPropsWithoutRef<"a">, "href" | "children">;

type LinkVariant =
  | { kind: "default" }
  | { kind: "root" }
  | { kind: "cross-subdomain"; href: string };

/**
 * Link to a form that stays correct whether the page is served on the
 * main domain or on another form's subdomain (see `@/lib/form-hosts` and
 * the subdomain virtualization in `proxy.ts`).
 *
 * Renders the normal `/form/[formSlug]` link by default (SSR and first
 * client render must match to avoid a hydration mismatch), then resolves
 * the actual host in `useEffect` and swaps to:
 * - the subdomain root, if we are already on this form's own subdomain, or
 * - an absolute link to the target form's subdomain, if we are on a
 *   *different* form's subdomain (that form's `/form/<slug>` path is
 *   hidden there, so it can only be reached at its own subdomain root).
 */
export function FormLink({
  formId,
  formSlug,
  children,
  ...rest
}: FormLinkProps) {
  const locale = useLocale();
  const [variant, setVariant] = useState<LinkVariant>({ kind: "default" });

  useEffect(() => {
    const hostFormId = getFormIdForHost(window.location.hostname);

    if (hostFormId === formId) {
      setVariant({ kind: "root" });
      return;
    }

    const targetLabel = getSubdomainForFormId(formId);
    if (hostFormId && targetLabel) {
      const { protocol, hostname, port } = window.location;
      const labels = hostname.split(".");
      labels[0] = targetLabel;
      const targetHost = labels.join(".");
      const path = locale === "en" ? "/" : `/${locale}`;

      setVariant({
        kind: "cross-subdomain",
        href: `${protocol}//${targetHost}${port ? `:${port}` : ""}${path}`,
      });
      return;
    }

    setVariant({ kind: "default" });
  }, [formId, locale]);

  if (variant.kind === "root") {
    return (
      <IntlLink href="/" {...rest}>
        {children}
      </IntlLink>
    );
  }

  if (variant.kind === "cross-subdomain") {
    return (
      <a href={variant.href} {...rest}>
        {children}
      </a>
    );
  }

  return (
    <IntlLink
      href={{ pathname: "/form/[formSlug]", params: { formSlug } }}
      {...rest}
    >
      {children}
    </IntlLink>
  );
}
