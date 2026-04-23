import { getTranslations } from "next-intl/server";

export async function InfoBoxes() {
  const t = await getTranslations("home.boxes");

  const dimensionKeys = ["governance", "services", "innovation"] as const;
  const principleNumbers = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;

  return (
    <aside
      aria-label={t("principles.title")}
      className="bg-digg-white border border-digg-black-10 rounded-lg p-8 divide-y divide-digg-black-10 lg:h-full lg:overflow-y-auto lg:min-h-0"
    >
      {/* Box 1 — Research */}
      <section className="pb-6">
        <h2 className="text-base font-semibold mb-2 text-digg-text">
          {t("research.title")}
        </h2>
        <p className="text-sm leading-relaxed text-digg-text">
          {t("research.body")}
        </p>
      </section>

      {/* Box 2 — 3 key dimensions */}
      <section className="py-6">
        <h2 className="text-base font-semibold mb-3 text-digg-text">
          {t("dimensions.title")}
        </h2>
        <dl className="space-y-2.5">
          {dimensionKeys.map((key) => (
            <div key={key}>
              <dt className="text-sm font-medium text-digg-text">
                {t(`dimensions.${key}.title`)}
              </dt>
              <dd className="text-sm text-muted-foreground leading-snug">
                {t(`dimensions.${key}.body`)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground italic mt-4 leading-relaxed">
          {t("dimensions.intro")}
        </p>
      </section>

      {/* Box 3 — 8 principles */}
      <section className="pt-6">
        <h2 className="text-base font-semibold mb-2 text-digg-text">
          {t("principles.title")}
        </h2>
        <p className="text-sm text-digg-text mb-3 leading-relaxed">
          {t("principles.intro")}
        </p>
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm text-digg-text tabular-nums">
          {principleNumbers.map((n) => (
            <li key={n} className="flex gap-2">
              <span className="text-muted-foreground font-medium w-4 shrink-0">
                {n}.
              </span>
              <span className="leading-snug">{t(`principles.items.${n}`)}</span>
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}
