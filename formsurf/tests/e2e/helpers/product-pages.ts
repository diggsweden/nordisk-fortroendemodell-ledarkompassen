/**
 * Every route that paints product UI, shared by the accessibility specs so a
 * new route is added once and every audit picks it up.
 *
 * `defaultLocale` is "en" with `localePrefix: "as-needed"`, so English paths
 * carry no prefix, and `/about` is pathname-mapped to `/privacy-policy` in
 * English (see i18n/routing.ts).
 */
export const PRODUCT_PAGES = [
  {
    name: "form info (hcg-self-assessment)",
    path: "/form/hcg-self-assessment",
  },
  { name: "form info (ai-risk-assessment)", path: "/form/ai-risk-assessment" },
  {
    name: "wizard (hcg-self-assessment)",
    path: "/form/hcg-self-assessment/form",
  },
  {
    name: "wizard (ai-risk-assessment)",
    path: "/form/ai-risk-assessment/form",
  },
  { name: "privacy policy", path: "/privacy-policy" },
] as const;
