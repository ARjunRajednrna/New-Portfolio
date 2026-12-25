"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { gsap } from "gsap";
import { hoverRipple } from "@/components/webgl/swashStore";
import type { Project } from "@/data/portfolioData";
import { Artwork } from "./ProjectShowcase";

type Props = { project: Project; index: number; total: number; onOpen: () => void };

const pad = (value: number) => String(value).padStart(2, "0");

export default function ProjectCard({ project, index, total, onOpen }: Props) {
  const card = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = card.current!;
    const image = preview.current!;
    const media = gsap.matchMedia();
    media.add("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)", () => {
      // Slow followers read as mass: the card lags the pointer, then settles.
      const float = { duration: 1.1, ease: "power3.out" };
      const x = gsap.quickTo(element, "x", float);
      const y = gsap.quickTo(element, "y", float);
      const tilt = gsap.quickTo(element, "rotation", { duration: 1.5, ease: "power3.out" });
      const onMove = (event: PointerEvent) => {
        const box = element.getBoundingClientRect();
        const dx = (event.clientX - box.left) / box.width - 0.5;
        const dy = (event.clientY - box.top) / box.height - 0.5;
        x(dx * 12);
        y(dy * 10 - 6);
        tilt(dx * 0.7);
        const art = image.getBoundingClientRect();
        const px = (event.clientX - art.left) / art.width;
        const py = (event.clientY - art.top) / art.height;
        const inside = px >= 0 && px <= 1 && py >= 0 && py <= 1;
        if (inside) {
          if (hoverRipple.element !== image) hoverRipple.strength = 0;
          hoverRipple.element = image;
          hoverRipple.x = px;
          hoverRipple.y = py;
        }
        if (hoverRipple.element === image) hoverRipple.target = inside ? 1 : 0;
      };
      const onLeave = () => {
        x(0); y(0); tilt(0);
        if (hoverRipple.element === image) hoverRipple.target = 0;
      };
      element.addEventListener("pointermove", onMove);
      element.addEventListener("pointerleave", onLeave);
      return () => {
        element.removeEventListener("pointermove", onMove);
        element.removeEventListener("pointerleave", onLeave);
        if (hoverRipple.element === image) {
          hoverRipple.element = null;
          hoverRipple.strength = hoverRipple.target = 0;
        }
      };
    });
    return () => media.revert();
  }, []);

  return (
    <button ref={card} type="button" className="project-card" aria-haspopup="dialog" onClick={() => {
      hoverRipple.target = 0;
      onOpen();
    }}>
      <span ref={preview} className={`project-card__preview preview-${project.slug}`}>
        {project.image
          ? <Image src={project.image} alt="" fill loading="eager" sizes="(max-width: 760px) 90vw, 38rem" />
          : <Artwork index={index - 1} />}
      </span>
      <span className="project-card__meta">
        <span>{pad(index + 1)} / {pad(total)}</span>
        <span>{[project.type, project.year].filter(Boolean).join(", ")}</span>
      </span>
      <span className="project-card__title">{project.title}</span>
      <span className="project-card__summary">{project.summary}</span>
      <span className="project-card__open">Open case study</span>
    </button>
  );
}
