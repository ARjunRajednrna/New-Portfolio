"use client";

import { createPortal } from "react-dom";
import CommandPalette from "@/components/CommandPalette";
import DepthsSection from "@/components/sections/DepthsSection";
import ShoreSection from "@/components/sections/ShoreSection";
import SurfaceSection from "@/components/sections/SurfaceSection";
import TideSection from "@/components/sections/TideSection";
import DepthScrollbar from "@/components/ui/DepthScrollbar";
import Toaster from "@/components/ui/Toaster";
import SwashScrollTransition from "@/components/webgl/SwashScrollTransition";
import { useExperiencePhase } from "@/hooks/useExperiencePhase";

export default function Portfolio() {
  // The splash phase is also the server snapshot, so document is safe below.
  const ready = useExperiencePhase() === "ready";
  return (
    <>
      <SwashScrollTransition>
        <SurfaceSection />
        <DepthsSection />
        <TideSection />
        <ShoreSection />
      </SwashScrollTransition>
      {/* Above the water canvas, which itself sits above the page shell. */}
      {ready && createPortal(
        <>
          <DepthScrollbar />
          <CommandPalette />
          <Toaster />
        </>,
        document.body
      )}
    </>
  );
}
