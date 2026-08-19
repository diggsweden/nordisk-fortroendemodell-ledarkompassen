"use client";

/**
 * ChatDrawerHeading - the drawer's title plus a context line naming the
 * principle the conversation currently concerns.
 *
 * The <h2> stays the neutral assistant title, so the drawer's accessible
 * name never moves. The principle line sits below it with lighter emphasis
 * and is omitted whenever no numbered principle is active — the intro step,
 * or a form with no wizard at all. That omission IS the neutral default.
 *
 * No aria-live: the step change is user-initiated and the form's own heading
 * changes at the same moment, so announcing it here too is redundant.
 *
 * The context line is deliberately a plain sibling of the <h2>, not wired to
 * it with aria-describedby: it already sits in linear reading order, and as a
 * description it would be announced a second time on heading quick-nav.
 */

import { useTranslations } from "next-intl";

import { useOptionalWizard } from "@/hooks/use-wizard";

type ChatDrawerHeadingProps = {
  /** Neutral assistant title, resolved server-side from `chat.title` */
  title: string;
};

export function ChatDrawerHeading({ title }: ChatDrawerHeadingProps) {
  const t = useTranslations("chat");
  const tForms = useTranslations("forms");
  const wizard = useOptionalWizard();

  const activePage = wizard?.pages[wizard.currentPage - 1];
  const contextHeading =
    activePage && activePage.numberedIndex !== null
      ? t("contextHeading", {
          label: tForms("numbering.principle", {
            index: activePage.numberedIndex,
          }),
          title: activePage.title,
        })
      : null;

  return (
    <div className="min-w-0">
      <h2 className="text-base font-semibold">{title}</h2>
      {contextHeading && (
        <p className="truncate text-sm font-normal text-white/80">
          {contextHeading}
        </p>
      )}
    </div>
  );
}
