"use client";

import { useEffect, useRef } from "react";
import { experience } from "@/lib/experience-store";

/** Applies soft wind-wave bobbing to a content element. */
export function useWaveBob(amplitude = 1, phase = 0) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let raf = 0;
    const tick = () => {
      const bob = experience.waveOffset * amplitude;
      const scrollLift = Math.sin(experience.scrollY * 0.003 + phase) * 4 * amplitude;
      el.style.transform = `translate3d(0, ${bob * 0.15 + scrollLift}px, 0)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [amplitude, phase]);

  return ref;
}
