"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { experience } from "@/lib/experience-store";

type Props = {
  children: ReactNode;
  className?: string;
  amplitude?: number;
  phase?: number;
  as?: "section" | "div" | "article";
  id?: string;
};

export default function FloatingSection({
  children,
  className = "",
  amplitude = 1,
  phase = 0,
  as: Tag = "section",
  id,
}: Props) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const tick = () => {
      const bob = experience.waveOffset * 0.12 * amplitude;
      const drift =
        Math.sin(experience.scrollY * 0.0025 + phase) * 5 * amplitude;
      el.style.transform = `translate3d(0, ${bob + drift}px, 0)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [amplitude, phase]);

  return (
    <Tag
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ref={ref as any}
      id={id}
      className={`float-section ${className}`}
    >
      {children}
    </Tag>
  );
}
