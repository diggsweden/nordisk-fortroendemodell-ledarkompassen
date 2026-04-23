import Image, { type StaticImageData } from "next/image";
import { getTranslations } from "next-intl/server";
import heroImage from "./assets/Hero.webp";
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
    <section className="px-6 py-10 w-full">
      <h2 className="text-2xl font-bold mb-6 font-heading text-digg-text px-4">
        {t("title")}
      </h2>
      <div className="relative w-full min-h-[50vh] rounded-2xl overflow-hidden">
        <Image
          className="absolute inset-0 w-full h-full object-cover"
          src={heroImage}
          alt=""
          fill
          sizes="100vw"
          placeholder="blur"
        />
        <div className="absolute inset-0 bg-black/20" aria-hidden="true" />
        <div className="relative z-10 flex flex-row flex-wrap gap-4 justify-center items-center p-8 min-h-[50vh]">
          {cards.map(({ key, icon }) => (
            <article
              key={key}
              className="bg-brown-600/90 backdrop-blur-sm text-white rounded-lg p-6 w-72 min-h-64 flex flex-col items-start gap-3"
            >
              <Image
                src={icon}
                alt=""
                width={48}
                height={48}
                className="bg-white/90 rounded-md p-1"
              />
              <h3 className="text-lg font-semibold">{t(`${key}.title`)}</h3>
              <p className="text-sm">{t(`${key}.body`)}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
