"use client";

import { useEffect, useRef } from "react";
import { experience } from "@/lib/experience-store";

/**
 * Tracks pointer globally for the fluid water sim, injects click/splash
 * stamps into the height field, and drives a custom liquid cursor ring.
 */
export default function CursorRipples() {
  const cursor = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const target = useRef({ x: 0, y: 0 });
  const current = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (fine && !reduced) {
      document.documentElement.classList.add("has-custom-cursor");
    }

    const onMove = (e: PointerEvent) => {
      const nx = e.clientX / window.innerWidth;
      const ny = e.clientY / window.innerHeight;
      experience.setPointer(nx, ny, true);
      target.current.x = e.clientX;
      target.current.y = e.clientY;
    };

    const onDown = (e: PointerEvent) => {
      const nx = e.clientX / window.innerWidth;
      const ny = e.clientY / window.innerHeight;
      experience.setPointer(nx, ny, true);
      experience.addRipple(nx, ny, 0.95, 0.04);
      experience.addRipple(nx + 0.01, ny - 0.01, 0.4, 0.055);
    };

    const onLeave = () => {
      experience.setPointer(experience.pointer.x, experience.pointer.y, false);
    };

    const tick = () => {
      if (fine && !reduced) {
        current.current.x += (target.current.x - current.current.x) * 0.22;
        current.current.y += (target.current.y - current.current.y) * 0.22;
        if (cursor.current) {
          cursor.current.style.transform = `translate3d(${current.current.x}px, ${current.current.y}px, 0)`;
        }
      }
      raf.current = requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerleave", onLeave);
    raf.current = requestAnimationFrame(tick);

    return () => {
      document.documentElement.classList.remove("has-custom-cursor");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(raf.current);
    };
  }, []);

  return (
    <div ref={cursor} className="liquid-cursor" aria-hidden="true">
      <span className="liquid-cursor__ring" />
      <span className="liquid-cursor__dot" />
    </div>
  );
}
