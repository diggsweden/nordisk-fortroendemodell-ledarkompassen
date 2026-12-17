/**
 * BETA marker shown beside a product title (HCG-51).
 *
 * Both products ship as betas, and the terms and privacy copy already say so
 * in every locale. This surfaces that to someone who reads no further than
 * the heading.
 *
 * Rendered as a sibling of the heading rather than inside it, so the
 * accessible name of the <h1> stays the product name and screen-reader users
 * get "beta" once, from the visually hidden description, instead of hearing
 * it spliced into every heading announcement.
 */

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function BetaBadge({ className }: { className?: string }) {
  const t = useTranslations("common.beta");

  return (
    <Badge
      className={cn("align-middle tracking-wide uppercase", className)}
      variant="default"
    >
      <span aria-hidden="true">{t("label")}</span>
      <span className="sr-only">{t("description")}</span>
    </Badge>
  );
}
