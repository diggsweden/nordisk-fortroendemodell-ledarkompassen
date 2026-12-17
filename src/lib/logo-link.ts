/**
 * Where the app bar logo links to (HCG-52).
 *
 * On a form, the form's landing page for the locale (falling back to its
 * English page). Otherwise the dataportal.se home page, which exists in
 * Swedish and English only, so every other locale gets the English one.
 */

import { type Form, getFormLandingPage } from "@/forms/types";

const PORTAL_HOME_SV = "https://www.dataportal.se/";
const PORTAL_HOME_EN = "https://www.dataportal.se/en";

export type LogoLink = {
  href: string;
  /** True when `href` is the form's own landing page, not the portal home. */
  toFormPage: boolean;
};

export function getLogoLink(
  form: Pick<Form, "landingPages"> | undefined,
  locale: string,
): LogoLink {
  const formPage = form && getFormLandingPage(form, locale);
  if (formPage) {
    return { href: formPage, toFormPage: true };
  }
  return {
    href: locale === "sv" ? PORTAL_HOME_SV : PORTAL_HOME_EN,
    toFormPage: false,
  };
}
