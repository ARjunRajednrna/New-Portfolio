"use client";

import { useEffect } from "react";
import { experience } from "@/lib/experience-store";

const CONTROLS = "a, button, input, textarea, select, label, [role='option']";

/**
 * Tracks the pointer for the water simulation and for the diver, who takes the
 * mouse pointer's place on the page (see splash/diver.ts), and sends ripples
 * out from every press.
 */
export default function CursorRipples() {
  useEffect(() => {
    const track = (event: PointerEvent) => {
      const x = event.clientX / window.innerWidth;
      const y = event.clientY / window.innerHeight;
      const onControl = event.target instanceof Element && event.target.closest(CONTROLS) !== null;
      experience.setPointer(x, y, true, event.pointerType !== "touch", onControl);
      return { x, y };
    };
    const onDown = (event: PointerEvent) => {
      const { x, y } = track(event);
      experience.addRipple(x, y, 0.95, 0.04);
      experience.addRipple(x + 0.01, y - 0.01, 0.4, 0.055);
    };
    const onLeave = () => {
      const { x, y, mouse, known } = experience.pointer;
      if (known) experience.setPointer(x, y, false, mouse, false);
    };

    window.addEventListener("pointermove", track, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return null;
}
