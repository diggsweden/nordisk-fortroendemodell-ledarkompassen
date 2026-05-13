import { getTranslations } from "next-intl/server";

export async function InfoBoxes() {
  const t = await getTranslations("home.boxes");

  const dimensionKeys = ["governance", "services", "innovation"] as const;
  const principleNumbers = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;

  return (
    <aside
      aria-label={t("principles.title")}
      className="bg-digg-white border border-digg-black-10 rounded-lg p-6 divide-y divide-digg-black-10"
    >
      {/* Box 1 — Research */}
      <section className="pb-4">
        <h2 className="text-sm font-semibold mb-1.5 text-digg-text">
          {t("research.title")}
        </h2>
        <p className="text-sm leading-snug text-digg-text">
          {t("research.body")}
        </p>
      </section>

      {/* Box 2 — 3 key dimensions */}
      <section className="py-4">
        <h2 className="text-sm font-semibold mb-2 text-digg-text">
          {t("dimensions.title")}
        </h2>
        <dl className="space-y-1.5">
          {dimensionKeys.map((key) => (
            <div key={key} className="text-sm leading-snug">
              <dt className="inline font-medium text-digg-text">
                {t(`dimensions.${key}.title`)}:
              </dt>{" "}
              <dd className="inline text-muted-foreground">
                {t(`dimensions.${key}.body`)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Box 3 — 8 principles */}
      <section className="pt-4">
        <h2 className="text-sm font-semibold mb-2 text-digg-text">
          {t("principles.title")}
        </h2>
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-1 text-sm text-digg-text tabular-nums">
          {principleNumbers.map((n) => (
            <li key={n} className="flex gap-1.5">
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
