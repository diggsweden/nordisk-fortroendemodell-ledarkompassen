import Image, { type StaticImageData } from "next/image";
import { getTranslations } from "next-intl/server";
import heroImage from "./assets/hero-background.jpeg";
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
        <div className="absolute inset-0 bg-black/30" aria-hidden="true" />
        <div className="relative z-10 grid gap-6 md:grid-cols-3 max-w-5xl mx-auto p-8 min-h-[50vh] content-center">
          {cards.map(({ key, icon }) => (
            <article
              key={key}
              className="bg-brown-600/85 backdrop-blur-sm text-white rounded-xl p-6 flex flex-col items-start gap-4 ring-1 ring-white/10"
            >
              <div className="bg-digg-white rounded-full w-16 h-16 flex items-center justify-center shadow-sm overflow-hidden">
                <Image
                  src={icon}
                  alt=""
                  width={48}
                  height={48}
                  className="object-contain w-10 h-10"
                />
              </div>
              <h3 className="text-lg font-semibold leading-tight text-balance min-h-[2lh]">
                {t(`${key}.title`)}
              </h3>
              <p className="text-sm leading-relaxed text-white/90">
                {t(`${key}.body`)}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
