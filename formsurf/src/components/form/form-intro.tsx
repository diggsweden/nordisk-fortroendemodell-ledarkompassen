/**
 * Intro row under a form's heading, linking out to the service's landing
 * page (HCG-52).
 *
 * Visitors arriving straight on the form (subdomain, search hit) otherwise
 * get no explanation of what the service is. The link opens in a new tab so
 * answers already entered are not lost; the accessible name says so.
 *
 * On wizard forms it shows on the first step only: it hides once the
 * `[data-wizard-page="1"]` section is `hidden`, so it must render inside the
 * `group/form-page` that also holds the wizard sections.
 */

import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

export type FormIntroProps = {
  text: string;
  linkLabel: string;
  linkAriaLabel: string;
  href: string;
};

export function FormIntro({
  text,
  linkLabel,
  linkAriaLabel,
  href,
}: FormIntroProps) {
  return (
    <div className="mt-6 bg-background border border-digg-black-10 sm:px-6 p-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between group-has-[[data-wizard-page='1'][hidden]]/form-page:hidden">
      <p className="text-brown-800">{text}</p>
      <Button asChild size="sm" className="shrink-0 sm:self-end">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={linkAriaLabel}
        >
          {linkLabel}
          <ExternalLink aria-hidden="true" />
        </a>
      </Button>
    </div>
  );
}
