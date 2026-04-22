import { getTranslations } from "next-intl/server";

export async function InfoBoxes() {
  const t = await getTranslations("home.boxes");

  const dimensionKeys = ["governance", "services", "innovation"] as const;
  const principleNumbers = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;

  return (
    <section className="px-10 py-6 w-full">
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Box 1 — Research */}
        <article className="bg-digg-white border border-digg-black-10 p-6 rounded-lg">
          <h2 className="text-lg font-semibold mb-3 text-digg-text">
            {t("research.title")}
          </h2>
          <p className="text-sm text-digg-text">{t("research.body")}</p>
        </article>

        {/* Box 2 — 3 key dimensions */}
        <article className="bg-digg-white border border-digg-black-10 p-6 rounded-lg">
          <h2 className="text-lg font-semibold mb-3 text-digg-text">
            {t("dimensions.title")}
          </h2>
          <ul className="space-y-3 mb-4">
            {dimensionKeys.map((key) => (
              <li key={key}>
                <h3 className="text-sm font-medium text-digg-text">
                  {t(`dimensions.${key}.title`)}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t(`dimensions.${key}.body`)}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground italic">
            {t("dimensions.intro")}
          </p>
        </article>

        {/* Box 3 — 8 principles */}
        <article className="bg-digg-white border border-digg-black-10 p-6 rounded-lg">
          <h2 className="text-lg font-semibold mb-3 text-digg-text">
            {t("principles.title")}
          </h2>
          <p className="text-sm text-digg-text mb-3">{t("principles.intro")}</p>
          <ol className="list-decimal pl-5 space-y-1 text-sm text-digg-text">
            {principleNumbers.map((n) => (
              <li key={n}>{t(`principles.items.${n}`)}</li>
            ))}
          </ol>
        </article>
      </div>
    </section>
  );
}
