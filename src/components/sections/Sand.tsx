"use client";

import { useEffect, useRef } from "react";
import { useExperiencePhase } from "@/hooks/useExperiencePhase";

/** Sand over everything around it that is marked data-buried. */
export default function Sand() {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Not before the dive is over: until then every shader has to wait its turn.
  const ready = useExperiencePhase() !== "splash";
  useEffect(() => {
    if (!ready || !canvas.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const stop = new AbortController();
    const { current } = canvas;
    void import("@/components/webgl/sand").then(({ spreadSand }) => {
      if (!stop.signal.aborted) void spreadSand(current, stop.signal);
    });
    return () => stop.abort();
  }, [ready]);
  return <canvas ref={canvas} className="sand" aria-hidden="true" />;
}
