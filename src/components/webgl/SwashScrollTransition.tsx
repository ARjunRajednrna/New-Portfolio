"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { lightGraphics } from "@/surge/surgePass";
import { swash } from "./swashStore";
import { crest } from "./waveShape";

/** Points along the clipped edge. The foam covers the straight runs between them. */
const EDGE_STEPS = 28;
/** The sections swap this far below the lip, where the water is opaque. */
const SEAM_DEPTH = 0.07;

const pinned = ["position", "top", "left", "width", "height", "clip-path", "visibility"];

/**
 * Sends one large wave up the screen at each section boundary.
 *
 * Only the wave moves. While it passes, both sections' layers are fixed in
 * place, the outgoing one clipped above the crest and the incoming one below
 * it. The <section> elements never leave the document flow, so anything that
 * measures them (header, depth scale, hash links) keeps working untouched.
 * The water itself is painted by the persistent canvas; see swashPass.ts.
 */
export default function SwashScrollTransition({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const main = root.current;
    if (!main) return;
    const sections = Array.from(main.querySelectorAll<HTMLElement>(":scope > section"));
    const layers = sections.map((section) =>
      section.querySelector<HTMLElement>("[data-swash-layer]") ?? section);
    if (sections.length < 2) return;
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();

    media.add("(prefers-reduced-motion: no-preference)", () => {
      const lite = lightGraphics();
      /** Index of the outgoing section whose wave is on screen, or -1. */
      let owner = -1;

      // Nothing follows the shore. One low, timed wave laps the last edge of
      // the page instead, once the wave that carried the visitor has gone.
      let lapDue = false;
      const lap = gsap.fromTo(swash, { progress: 0 }, {
        progress: 0.115, duration: 1.5, ease: "sine.inOut", yoyo: true, repeat: 1,
        paused: true, immediateRender: false,
        onStart: () => { swash.seed = sections.length; },
        onComplete: () => { swash.progress = 0; },
      });
      const tryLap = () => {
        if (!lapDue || owner !== -1) return;
        lapDue = false;
        lap.restart();
      };

      const release = (index: number) => {
        for (const i of [index, index + 1]) {
          for (const name of pinned) layers[i].style.removeProperty(name);
          sections[i].style.removeProperty("height");
          layers[i].querySelector<HTMLElement>("[data-refract]")?.style.removeProperty("filter");
        }
      };

      // GSAP renders each tween as it is created, so sync() may run mid-loop.
      type Wave = { state: { progress: number }; tween: gsap.core.Tween; trigger: ScrollTrigger };
      const waves: Wave[] = [];
      sections.slice(0, -1).forEach((section, index) => {
        const state = { progress: 0 };
        const tween = gsap.fromTo(state, { progress: 0 }, {
          progress: 1,
          ease: "none",
          onUpdate: () => sync(),
          scrollTrigger: {
            trigger: section,
            start: "bottom bottom",
            endTrigger: sections[index + 1],
            end: "top top",
            scrub: 0.6,
            onUpdate(self) {
              swash.velocityTarget = gsap.utils.clamp(-1, 1, self.getVelocity() / 2600);
            },
            // A wave never hangs: it finishes in the direction it was sent.
            snap: {
              snapTo(value, self) {
                if (swash.holdSnap || value <= 0 || value >= 1) return value;
                return (self?.direction ?? 1) > 0 ? (value > 0.12 ? 1 : 0) : (value < 0.88 ? 0 : 1);
              },
              inertia: false, delay: 0.25, duration: { min: 0.4, max: 1.3 }, ease: "power1.inOut",
            },
          },
        });
        waves.push({ state, tween, trigger: tween.scrollTrigger! });
      });

      /** Clip both layers along the crest, in each layer's own coordinates. */
      const reveal = (index: number, progress: number, outgoingTop: number, incomingTop: number) => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        const above: string[] = [];
        const below: string[] = [];
        for (let i = 0; i <= EDGE_STEPS; i++) {
          const x = (i / EDGE_STEPS) * width;
          const y = (1 - crest((x - width / 2) / height, progress, index) + SEAM_DEPTH) * height;
          above.push(`${x.toFixed(1)}px ${(y - outgoingTop).toFixed(1)}px`);
          below.push(`${x.toFixed(1)}px ${(y - incomingTop).toFixed(1)}px`);
        }
        const far = height * 3;
        const ceiling = -outgoingTop - far;
        const floor = height - incomingTop + far;
        layers[index].style.clipPath =
          `polygon(0px ${ceiling}px, ${above.join(", ")}, ${width}px ${ceiling}px)`;
        layers[index + 1].style.clipPath =
          `polygon(0px ${floor}px, ${below.join(", ")}, ${width}px ${floor}px)`;
      };

      const hold = (index: number, layerTop: number | null) => {
        const { style } = layers[index];
        if (layerTop === null) {
          for (const name of ["position", "top", "left", "width", "height"]) style.removeProperty(name);
        } else {
          style.position = "fixed";
          style.top = `${layerTop}px`;
          style.left = "0px";
          style.width = "100%";
          style.height = sections[index].style.height;
        }
      };

      /** Bring layers, clip and shader in line with the current scroll position. */
      function sync() {
        const y = window.scrollY;
        // The scrubbed value trails the scroll, so a wave stays live until both agree.
        const active = waves.findIndex(({ state, trigger }) =>
          (state.progress > 0 && state.progress < 1) || (y > trigger.start && y < trigger.end));
        if (owner !== -1 && owner !== active) {
          release(owner);
          owner = -1;
          swash.progress = swash.velocity = swash.velocityTarget = 0;
        }
        if (active === -1) {
          tryLap();
          return;
        }
        const outgoing = sections[active];
        const incoming = sections[active + 1];
        if (owner === -1) {
          lap.pause();
          owner = active;
          swash.seed = active;
          // Fixed layers leave their section empty, so keep its place first.
          const heights = [outgoing.offsetHeight, incoming.offsetHeight];
          outgoing.style.height = `${heights[0]}px`;
          incoming.style.height = `${heights[1]}px`;
        }
        const { state, trigger } = waves[active];
        const progress = state.progress;
        swash.progress = progress;

        // Outside the range, a layer is already where the document puts it.
        const outgoingRest = window.innerHeight - outgoing.offsetHeight;
        const outgoingHeld = y >= trigger.start;
        const incomingHeld = y <= trigger.end;
        hold(active, outgoingHeld ? outgoingRest : null);
        hold(active + 1, incomingHeld ? 0 : null);
        reveal(active, progress,
          outgoingHeld ? outgoingRest : outgoingRest + trigger.start - y,
          incomingHeld ? 0 : trigger.end - y);

        // Seen through moving water at first, sharp before the tail has passed.
        const blur = lite ? 0 : Math.round(12 * (1 - gsap.utils.clamp(0, 1, (progress - 0.25) / 0.5))) / 2;
        const content = layers[active + 1].querySelector<HTMLElement>("[data-refract]");
        if (content) content.style.filter = blur > 0 ? `blur(${blur}px)` : "";
      }

      // Lenis reports a new position in the frame that sets it, which lets the
      // layers lock without a visible hop. Native scrolling uses the DOM event.
      let lenis: Lenis | undefined;
      const onScroll = () => {
        const current = Lenis.get(document.documentElement);
        if (current !== lenis) {
          lenis?.off("scroll", sync);
          lenis = current;
          lenis?.on("scroll", sync);
        }
        sync();
      };
      window.addEventListener("scroll", onScroll, { passive: true });

      const last = sections[sections.length - 1];
      const shoreline = ScrollTrigger.create({
        trigger: last,
        start: "bottom bottom+=2",
        end: "bottom top",
        onEnter: () => { lapDue = true; tryLap(); },
        onLeaveBack: () => {
          lapDue = false;
          lap.pause();
          if (owner === -1) swash.progress = 0;
        },
      });

      // Section heights are locked during a wave; let them reflow on resize.
      const unlock = () => {
        if (owner === -1) return;
        release(owner);
        owner = -1;
      };
      window.addEventListener("resize", unlock);
      ScrollTrigger.addEventListener("refresh", sync);

      // Late fonts or wrapped copy move every boundary below them.
      let height = main.offsetHeight;
      const resize = new ResizeObserver(() => {
        if (main.offsetHeight === height) return;
        height = main.offsetHeight;
        ScrollTrigger.refresh();
      });
      resize.observe(main);

      return () => {
        resize.disconnect();
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", unlock);
        ScrollTrigger.removeEventListener("refresh", sync);
        lenis?.off("scroll", sync);
        shoreline.kill();
        lap.kill();
        waves.forEach(({ tween, trigger }) => {
          trigger.kill();
          tween.kill();
        });
        if (owner !== -1) release(owner);
        swash.progress = swash.velocity = swash.velocityTarget = 0;
      };
    });
    return () => media.revert();
  }, []);

  return <main ref={root} data-swash>{children}</main>;
}
