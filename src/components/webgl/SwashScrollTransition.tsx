"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import { runDarkness } from "./darkness";
import { runPassages } from "./passages";

/** The page's sections, with a set of waves to carry the visitor between them,
 *  and the dark in the deep ones. */
export default function SwashScrollTransition({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const main = root.current;
    if (!main) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const stops = [runPassages(main), runDarkness(main)];
      return () => stops.forEach((stop) => stop());
    });
    return () => media.revert();
  }, []);

  return <main ref={root} data-swash>{children}</main>;
}
