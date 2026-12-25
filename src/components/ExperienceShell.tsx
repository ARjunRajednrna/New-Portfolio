"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import CommandPalette from "@/components/CommandPalette";
import CursorRipples from "@/components/CursorRipples";
import Navigation from "@/components/Navigation";
import { PageTransitionProvider } from "@/components/PageTransition";
import SplashScreen from "@/components/SplashScreen";
import Toaster from "@/components/ui/Toaster";
import WaterBackground from "@/components/WaterBackground";
import { useExperiencePhase } from "@/hooks/useExperiencePhase";
import { useLenis } from "@/hooks/useLenis";
import { experience } from "@/lib/experience-store";
import { createShot, levelShot } from "@/three/splash/dive";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(update: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

export default function ExperienceShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const phase = useExperiencePhase();
  const ready = phase !== "splash";
  const page = useRef<HTMLDivElement>(null);
  const [shot] = useState(createShot);
  const [warmed, setWarmed] = useState(false);
  const reduced = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(motionQuery).matches,
    () => null
  );
  const complete = useCallback(() => {
    if (experience.phase !== "splash") return;
    levelShot(shot);
    experience.setWaterLive(true);
    experience.setPhase("ready");
  }, [shot]);

  useLenis(ready && reduced === false);

  return (
    <PageTransitionProvider>
      <WaterBackground
        enabled={reduced === false}
        live={ready}
        shot={shot}
        onReady={() => setWarmed(true)}
        onFailure={complete}
      />
      <div
        ref={page}
        className={`page-shell ${ready ? "is-ready" : "is-waiting"}`}
        inert={!ready}
        aria-hidden={!ready}
      >
        <Navigation />
        {children}
      </div>
      {ready && <CommandPalette />}
      <Toaster />
      {!ready && (
        <SplashScreen
          page={page}
          shot={shot}
          warmed={warmed}
          reduced={reduced}
          onComplete={complete}
        />
      )}
      {reduced === false && <CursorRipples />}
    </PageTransitionProvider>
  );
}
