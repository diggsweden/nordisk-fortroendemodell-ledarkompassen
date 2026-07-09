/**
 * Shared layout for a form's routes (info page and the form itself).
 *
 * Tags the whole subtree with the form id for analytics, so attribution
 * works whether the visitor lands on the info page or deep-links straight
 * to the form.
 */

import { MatomoFormDimension } from "@/components/analytics/matomo-form-dimension";
import { getFormBySlug } from "@/forms";

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string; formSlug: string }>;
};

export default async function FormSlugLayout({ children, params }: Props) {
  const { locale, formSlug } = await params;
  const form = getFormBySlug(formSlug, locale);

  return (
    <>
      {form && <MatomoFormDimension formId={form.id} />}
      {children}
    </>
  );
}
