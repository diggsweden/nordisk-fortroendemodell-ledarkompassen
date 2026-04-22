import Image, { type StaticImageData } from "next/image";
import { getTranslations } from "next-intl/server";
import iconAssess from "./assets/icon-assess.png";
import iconHands from "./assets/icon-hands.png";
import iconInsight from "./assets/icon-insight.png";

type CardKey = "assess" | "identify" | "support";

const cards: { key: CardKey; icon: StaticImageData }[] = [
  { key: "assess", icon: iconAssess },
  { key: "identify", icon: iconInsight },
  { key: "support", icon: iconHands },
];

export async function FeatureCards() {
  const t = await getTranslations("home.whatYouGet");

  return (
    <section className="px-10 py-10 w-full">
      <h2 className="text-2xl font-bold mb-6 font-heading text-digg-text">
        {t("title")}
      </h2>
      <div className="grid gap-6 md:grid-cols-3">
        {cards.map(({ key, icon }) => (
          <article
            key={key}
            className="bg-digg-white border border-digg-black-10 p-6 rounded-lg flex flex-col items-start"
          >
            <Image src={icon} alt="" width={64} height={64} className="mb-4" />
            <h3 className="text-lg font-semibold mb-2 text-digg-text">
              {t(`${key}.title`)}
            </h3>
            <p className="text-sm text-digg-text">{t(`${key}.body`)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
