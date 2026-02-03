import { HeroSection } from "@/components/home/hero-section";
import { FeatureCards } from "@/components/home/feature-cards";

export default async function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-digg-background">
      <HeroSection />
      <FeatureCards />
    </main>
  );
}
