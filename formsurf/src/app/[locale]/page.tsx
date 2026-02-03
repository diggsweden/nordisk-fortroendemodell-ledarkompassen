import { FeatureCards } from "@/components/home/feature-cards";
import { HeroSection } from "@/components/home/hero-section";

export default async function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-digg-background">
      <HeroSection />
      <FeatureCards />
    </main>
  );
}
