"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { createSurgePass, isMoving, lightGraphics, type Surge } from "./surgePass";

type Props = {
  children: ReactNode;
  /** Omit for standalone use. With a host, the host draws the wave on its own canvas. */
  host?: Surge;
};

export default function ObsidianWaveTransition({ children, host }: Props) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const displacement = useRef<SVGFEDisplacementMapElement>(null);
  const filterId = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  useEffect(() => {
    const main = root.current!;
    const sections = Array.from(main.querySelectorAll<HTMLElement>(":scope > section"));
    if (sections.length < 2) return;
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const wave = host ?? { progress: 0, settle: 0 };
      const standalone = canvas.current;
      const lite = lightGraphics();
      let pass: ReturnType<typeof createSurgePass> | undefined;
      if (standalone) {
        if (!standalone.getContext("webgl2", { alpha: true })) return;
        pass = createSurgePass(standalone, false);
      }
      let lastDraw = 0;
      const draw = () => {
        if (!pass) return;
        const now = performance.now();
        if (isMoving(wave) && now - lastDraw < 1000 / (lite ? 30 : 60) - 1) return;
        pass.draw(wave, now / 1000);
        lastDraw = now;
      };
      const cursor = { position: 0 };
      let boundaries: number[] = [];
      let travel = 1;
      let height = 1;
      let distorted: HTMLElement | undefined;
      let settling: gsap.core.Tween | undefined;
      function measure() {
        height = window.innerHeight;
        travel = Math.max(1, main.offsetHeight - height);
        boundaries = sections.slice(1).map(section => section.offsetTop - main.offsetTop);
        if (standalone) {
          const dpr = Math.min(devicePixelRatio, lite ? 1 : 1.5,
            Math.sqrt(1_500_000 / (innerWidth * height)));
          standalone.width = Math.round(innerWidth * dpr);
          standalone.height = Math.round(height * dpr);
        }
      }
      function release() {
        if (!distorted) return;
        distorted.style.removeProperty("filter");
        distorted.style.removeProperty("translate");
        distorted = undefined;
      }
      function update() {
        const y = cursor.position * travel;
        const index = boundaries.findIndex(end => end > y + .5 && end - height < y - .5);
        // Leave a short clear margin at each endpoint for trackpad jitter.
        const raw = index < 0 ? 0 : 1 - (boundaries[index] - y) / height;
        const p = gsap.utils.clamp(0, 1, (raw - .04) / .92);
        if (p > 0 && p < 1) {
          settling?.kill();
          wave.settle = 0;
          wave.progress = p;
          const target = sections[index].querySelector<HTMLElement>("[data-refract]") ?? sections[index];
          if (target !== distorted) {
            release();
            distorted = target;
          }
          // DOM pixels cannot be sampled directly by WebGL. Warp the actual
          // card layer instead of uploading a screenshot on every scroll tick.
          const bend = Math.sin(Math.min(1, p / .43) * Math.PI);
          if (bend > .001) {
            if (lite) target.style.translate = `0 ${-10 * bend}px`;
            else {
              target.style.filter = `url(#${filterId})`;
              displacement.current?.setAttribute("scale", String(19 * bend));
            }
          } else release();
        } else {
          release();
          if (wave.progress > 0 && wave.progress < 1) {
            wave.progress = wave.progress < .5 ? 0 : 1;
            wave.settle = 1;
            settling = gsap.to(wave, {
              settle: 0, duration: 1, ease: "power2.out", onUpdate: draw,
            });
          }
        }
        draw();
      }
      measure();
      const animation = gsap.to(cursor, {
        position: 1, ease: "none", onUpdate: update,
        scrollTrigger: {
          trigger: main, start: "top top", end: "bottom bottom", scrub: .6,
          onRefresh: () => { measure(); update(); },
          // Don't strand the visitor behind the opaque crest when scrolling stops.
          snap: {
            snapTo(value) {
              const y = value * travel;
              const end = boundaries.find(edge => y > edge - .72*height && y < edge - .28*height);
              if (end === undefined) return value;
              return (y < end - height/2 ? end - height : end) / travel;
            },
            inertia: false, delay: .45, duration: .4, ease: "power1.inOut",
          },
        },
      });
      // A card can expand past one viewport, moving all subsequent boundaries.
      const resize = new ResizeObserver(() => {
        if (main.offsetHeight !== travel + height) animation.scrollTrigger?.refresh();
      });
      resize.observe(main);
      return () => {
        resize.disconnect();
        animation.scrollTrigger?.kill();
        animation.kill();
        settling?.kill();
        release();
        wave.progress = wave.settle = 0;
        draw();
        pass?.dispose();
      };
    });
    return () => media.revert();
  }, [filterId, host]);

  return (
    <main ref={root}>
      {!host && <canvas ref={canvas} aria-hidden="true" style={{
        position: "fixed", inset: 0, height: "100%", width: "100%", pointerEvents: "none", zIndex: 40,
      }} />}
      <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
        <filter id={filterId} x="-5%" y="-8%" width="110%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency=".006 .038" numOctaves="1" result="chop" />
          <feDisplacementMap ref={displacement} in="SourceGraphic" in2="chop"
            scale="0" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      {children}
    </main>
  );
}
