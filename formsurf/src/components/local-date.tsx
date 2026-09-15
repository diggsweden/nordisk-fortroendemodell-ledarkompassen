"use client";

import { useId } from "react";
import { InlineScript, toScriptLiteral } from "./inline-script";

type LocalDateProps = {
  /** ISO 8601 timestamp. */
  date: string;
  locale: string;
  options?: Intl.DateTimeFormatOptions;
  className?: string;
};

/**
 * A date formatted in the visitor's time zone, without a hydration mismatch
 * and without a flash of the server-formatted value.
 *
 * The server renders the date in its own time zone; an inline script
 * corrects the text during HTML parsing, before first paint. React then
 * keeps the corrected DOM thanks to `suppressHydrationWarning`. On soft
 * navigations the component renders in the browser, so the script is inert.
 *
 * Replaces the earlier `next/dynamic` + `ssr: false` workaround, which
 * shipped a skeleton in the HTML and swapped the date in after hydration.
 * https://nextjs.org/docs/app/guides/preventing-flash-before-hydration
 */
export function LocalDate({
  date,
  locale,
  options,
  className,
}: LocalDateProps) {
  const id = useId();

  return (
    <>
      <time
        id={id}
        dateTime={date}
        className={className}
        suppressHydrationWarning
      >
        {new Date(date).toLocaleDateString(locale, options)}
      </time>
      <InlineScript
        html={`{var n=document.getElementById(${toScriptLiteral(id)});if(n)n.textContent=new Date(${toScriptLiteral(date)}).toLocaleDateString(${toScriptLiteral(locale)},${toScriptLiteral(options)})}`}
      />
    </>
  );
}
