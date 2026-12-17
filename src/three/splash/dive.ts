import { gsap } from "gsap";
import { lightGraphics } from "@/surge/surgePass";

export const IMPACT = 1.3;
export const PLUNGE = 2.2;
export const LOOK_BACK = 3.2;
export const REVEAL = 4;
export const END = 5.5;

// Owned by the shell, sampled by R3F. A negative time is the calm, pre-click view.
export function createShot() {
  return { time: -1, fall: 0, y: 3.4, z: 3.4, pitch: -45 };
}

export type Shot = ReturnType<typeof createShot>;

export function levelShot(shot: Shot) {
  Object.assign(shot, { time: END, fall: 1, y: -2.4, z: -1.6, pitch: 0 });
}

export function diveTimeline(
  shot: Shot,
  page: HTMLElement,
  displacement: SVGFEDisplacementMapElement,
  impact: () => void,
  submerge: () => void,
  complete: () => void
) {
  shot.time = 0;
  const tl = gsap.timeline({ paused: true, onComplete: complete });
  tl.to(shot, { time: END, duration: END, ease: "none" }, 0)
    .to(shot, { fall: 0.995, duration: 1.2, ease: "power3.in" }, 0)
    .to(shot, { fall: 1, duration: 0.1, ease: "none" }, 1.2)
    .call(impact, [], IMPACT)
    // Z stays in motion as the lens breaks the surface. Pitch never flips axes.
    .to(shot, { y: 2.85, z: 2.85, duration: 0.9, ease: "power2.in" }, IMPACT)
    .to(shot, { y: -2.4, z: -1.6, duration: 1, ease: "sine.inOut" }, PLUNGE)
    .to(shot, { pitch: -8, duration: 0.52, ease: "sine.inOut" }, PLUNGE)
    .call(submerge, [], 2.72)
    .to(shot, { pitch: 90, duration: 0.8, ease: "sine.inOut" }, LOOK_BACK)
    .to(shot, { pitch: 0, duration: 1.21, ease: "sine.inOut" }, REVEAL);

  // Let the window start moving out of view before bringing the text into
  // focus. Each line emerges through its own waterline, without a page fade.
  const enter = REVEAL + .39;
  const content = page.querySelector(".hero-content, .content-page__inner, .sea-inner") ??
    page.querySelector("main");
  const nav = page.querySelector(".site-nav");
  const globe = page.querySelector(".tide-globe");
  const submerged = "inset(0% -10% 100% -10%)";
  const clear = "inset(-20% -10% -20% -10%)";
  if (content) {
    const lines = Array.from(content.children);
    const stagger = Math.min(.1, .3 / Math.max(1, lines.length - 1));
    tl.set(lines, { y: "8vh", clipPath: submerged }, enter)
      .to(lines, {
        y: "0vh", clipPath: clear, stagger, duration: .79, ease: "sine.inOut",
      }, enter);
    if (!lightGraphics()) {
      tl.set(content, { filter: "url(#dive-refraction) blur(6px)" }, enter)
        .to(displacement, { attr: { scale: 0 }, duration: .97, ease: "sine.inOut" }, enter)
        .to(content, {
          filter: "url(#dive-refraction) blur(0px)", duration: .94, ease: "sine.inOut",
        }, enter);
    }
  }
  if (globe) {
    tl.set(globe, { scale: 0 }, enter)
      .to(globe, { scale: 1, duration: 1.05, ease: "power2.inOut" }, enter);
  }
  if (nav) {
    tl.set(nav, { y: -22, clipPath: submerged }, enter)
      .to(nav, { y: 0, clipPath: clear, duration: .67, ease: "sine.inOut" }, enter + .37);
  }
  tl.set(page, { visibility: "visible" }, enter);
  return tl;
}
