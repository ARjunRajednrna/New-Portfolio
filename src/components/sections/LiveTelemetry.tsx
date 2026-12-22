"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { oglStatus } from "@/components/webgl/swashStore";

const SAMPLES = 32;

function subscribeLoad(update: () => void) {
  if (document.readyState === "complete") return () => {};
  // loadEventEnd is only filled in after the load handlers return.
  const onLoad = () => setTimeout(update);
  window.addEventListener("load", onLoad);
  return () => window.removeEventListener("load", onLoad);
}

function readLoad() {
  const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  const end = entry?.domContentLoadedEventEnd ?? 0;
  return end > 0 ? Math.round(end - entry.startTime) : null;
}

export default function LiveTelemetry() {
  const root = useRef<HTMLElement>(null);
  const [samples, setSamples] = useState<number[]>([]);
  const load = useSyncExternalStore(subscribeLoad, readLoad, () => null);
  const ogl = useSyncExternalStore(oglStatus.subscribe, oglStatus.get, () => false);

  useEffect(() => {
    let id = 0;
    let frames = 0;
    let since = 0;
    const tick = (now: number) => {
      if (!since) since = now;
      else frames++;
      const elapsed = now - since;
      if (elapsed >= 500) {
        const fps = Math.round((frames * 1000) / elapsed);
        setSamples((previous) => [...previous.slice(1 - SAMPLES), fps]);
        frames = 0;
        since = now;
      }
      id = requestAnimationFrame(tick);
    };
    // Measuring costs a loop, so only run it while someone can see the result.
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(id);
      frames = since = 0;
      if (entry.isIntersecting) id = requestAnimationFrame(tick);
    });
    observer.observe(root.current!);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(id);
    };
  }, []);

  const fps = samples.at(-1);
  const top = Math.max(60, ...samples);
  const points = samples
    .map((value, index) => `${((SAMPLES - samples.length + index) / (SAMPLES - 1)) * 200},${46 - (value / top) * 42}`)
    .join(" ");

  return (
    <aside ref={root} className="telemetry glass" aria-label="Live browser telemetry">
      <h3>Your browser, right now</h3>
      <p className="telemetry__fps"><strong>{fps ?? "--"}</strong> FPS</p>
      <svg viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={points} vectorEffect="non-scaling-stroke" />
      </svg>
      <dl>
        <div><dt>DOM ready</dt><dd>{load === null ? "--" : `${load.toLocaleString("en-US")} ms`}</dd></div>
        <div><dt>WebGL</dt><dd data-on={ogl}>{ogl ? "OGL Active" : "OGL Off"}</dd></div>
      </dl>
    </aside>
  );
}
