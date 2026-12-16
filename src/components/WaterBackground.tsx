"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { experience } from "@/lib/experience-store";
import WaterScene from "@/three/WaterScene";

export default function WaterBackground() {
  const [mounted, setMounted] = useState(false);
  const live = useSyncExternalStore(
    experience.subscribe,
    () => experience.waterLive,
    () => false
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div className="water-background" aria-hidden="true">
      {mounted ? <WaterScene paused={!live} /> : null}
      <div className="water-mist" />
      <div className="water-grain" />
    </div>
  );
}
