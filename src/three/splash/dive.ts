import { gsap } from "gsap";
import { lightGraphics } from "@/surge/surgePass";

export const IMPACT = 1.15;
export const PLUNGE = 2.55;
/** The moment the middle of the lens crosses the waterline. */
export const SUBMERGE = 3.02;
export const LOOK_BACK = 3.5;
export const REVEAL = 4.75;
export const END = 6.25;

// Owned by the shell, sampled by R3F. A negative time is the calm, pre-click view.
export function createShot() {
  return { time: -1, y: 2.3, z: 3.98, pitch: -30, roll: 0, fov: 46 };
}

export type Shot = ReturnType<typeof createShot>;

export function levelShot(shot: Shot) {
  Object.assign(shot, { time: END, y: -2.4, z: -1.6, pitch: 0, roll: 0, fov: 60 });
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
    .call(impact, [], IMPACT)
    // A slow push in on the crown, so the plunge starts from a moving camera.
    .to(shot, { y: 1.72, z: 3.05, duration: PLUNGE, ease: "sine.inOut" }, 0)
    .to(shot, { y: -2.4, z: -1.6, duration: 1.12, ease: "sine.inOut" }, PLUNGE)
    .to(shot, { pitch: -9, duration: 0.6, ease: "sine.inOut" }, PLUNGE)
    // The view widens and tips as the lens goes under, then steadies.
    .to(shot, { fov: 66, duration: 0.7, ease: "sine.inOut" }, PLUNGE)
    .to(shot, { roll: 3.2, duration: 0.55, ease: "sine.inOut" }, PLUNGE)
    .to(shot, { roll: 0, duration: 1.3, ease: "sine.inOut" }, PLUNGE + 0.55)
    .call(submerge, [], SUBMERGE)
    // Wide enough to see the whole bright window overhead and its dark rim.
    .to(shot, { pitch: 90, duration: 0.95, ease: "sine.inOut" }, LOOK_BACK)
    .to(shot, { fov: 94, duration: 0.95, ease: "sine.inOut" }, LOOK_BACK)
    .to(shot, { pitch: 0, fov: 60, duration: 1.3, ease: "sine.inOut" }, REVEAL - 0.1);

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
