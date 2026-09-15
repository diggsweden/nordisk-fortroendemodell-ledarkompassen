"use client";

import { useId } from "react";
import { InlineScript, toScriptLiteral } from "./inline-script";

type LocalDateTimeProps = {
  /** ISO 8601 timestamp. */
  date: string;
  locale: string;
  options?: Intl.DateTimeFormatOptions;
  className?: string;
};

/**
 * A date and time formatted in the visitor's time zone, without a hydration
 * mismatch and without a flash of the server-formatted value.
 *
 * Same mechanism as `LocalDate`, formatted with `toLocaleString` so
 * `timeStyle` and time fields are accepted (`toLocaleDateString` rejects
 * them).
 * https://nextjs.org/docs/app/guides/preventing-flash-before-hydration
 */
export function LocalDateTime({
  date,
  locale,
  options,
  className,
}: LocalDateTimeProps) {
  const id = useId();

  return (
    <>
      <time
        id={id}
        dateTime={date}
        className={className}
        suppressHydrationWarning
      >
        {new Date(date).toLocaleString(locale, options)}
      </time>
      <InlineScript
        html={`{var n=document.getElementById(${toScriptLiteral(id)});if(n)n.textContent=new Date(${toScriptLiteral(date)}).toLocaleString(${toScriptLiteral(locale)},${toScriptLiteral(options)})}`}
      />
    </>
  );
}
