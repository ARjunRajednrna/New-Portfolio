"use client";

import CursorRipples from "@/components/CursorRipples";
import Navigation from "@/components/Navigation";
import { PageTransitionProvider } from "@/components/PageTransition";
import SplashScreen from "@/components/SplashScreen";
import WaterBackground from "@/components/WaterBackground";
import { useExperiencePhase } from "@/hooks/useExperiencePhase";
import { useLenis } from "@/hooks/useLenis";

export default function ExperienceShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const phase = useExperiencePhase();
  const ready = phase !== "splash";

  useLenis(ready);

  return (
    <PageTransitionProvider>
      <WaterBackground />
      {/* DOM stays mounted under the transparent splash canvas for the dive reveal */}
      <div
        className={`page-shell${ready ? " is-ready" : " is-waiting is-under-curtain"}`}
        aria-hidden={!ready}
      >
        <Navigation />
        {children}
      </div>
      <SplashScreen />
      {ready && <CursorRipples />}
    </PageTransitionProvider>
  );
}
