"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useDiveTransition } from "@/components/PageTransition";
import { letGo } from "@/components/webgl/whirlpool";
import type { Project } from "@/data/portfolioData";
import Glyph from "./Glyph";

/**
 * A project, adrift in a bubble. Move the pointer onto it and the diver reaches
 * for it; under his hands it bursts and takes him down to the project's page. A
 * press does the same. To everything else it is a plain link.
 */
export default function ProjectBubble({ project }: { project: Project }) {
  const bubble = useRef<HTMLAnchorElement>(null);
  const { enter } = useDiveTransition();
  const { slug, title, type } = project;
  const href = `/work/${slug}`;
  // It is whole again when one comes back. The page was only hidden meanwhile.
  useEffect(() => bubble.current?.classList.remove("is-burst"), []);
  return (
    <Link
      ref={bubble} href={href} className="bubble" data-bubble={slug}
      // A pointer at rest is not reaching for anything, even if a bubble drifts
      // under it. So it takes a real move to call him.
      onPointerMove={(event) => {
        if (event.pointerType !== "touch" && bubble.current) enter(href, bubble.current, false);
      }}
      onPointerLeave={() => bubble.current && letGo(bubble.current)}
      onNavigate={(event) => {
        if (!bubble.current) return;
        event.preventDefault();
        enter(href, bubble.current, true);
      }}
    >
      <span className="bubble__skin" />
      <Glyph slug={slug} />
      <span className="bubble__name">{title}</span>
      <span className="bubble__type">{type}</span>
    </Link>
  );
}
