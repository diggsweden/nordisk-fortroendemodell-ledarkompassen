import Image from "next/image";
import { getTranslations } from "next-intl/server";
import heroImage from "./assets/Hero.webp";

type CardKey = "competence" | "ethics" | "governance" | "transparency";

const cardKeys: CardKey[] = [
  "competence",
  "ethics",
  "governance",
  "transparency",
];

export async function FeatureCards() {
  const t = await getTranslations("home.cards");

  return (
    <div className="p-6 w-full">
      <div className="relative w-full min-h-[50vh] z-10 p-4 flex items-center justify-center">
        <div className="w-full h-[80%] flex flex-row flex-wrap gap-4 justify-center py-4 relative z-10">
          {cardKeys.map((key) => (
            <div
              key={key}
              className="bg-brown-600 text-white rounded-lg p-4 w-72 min-h-72 flex flex-col items-start justify-start gap-2"
            >
              <h2 className="text-lg mt-2">{t(`${key}.title`)}</h2>
              <p className="text-sm mt-2">{t(`${key}.description`)}</p>
            </div>
          ))}
        </div>

        <Image
          className="absolute top-0 left-0 w-full h-full object-cover z-0 rounded-2xl"
          src={heroImage}
          alt="FormSurf AI"
          fill
          sizes="100vw"
          preload
        />
      </div>
    </div>
  );
}
