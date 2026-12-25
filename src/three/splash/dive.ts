import { gsap } from "gsap";
import { MathUtils, Vector3 } from "three";
import { lightGraphics } from "@/surge/surgePass";
import { curve } from "./curve";
import { ARRIVAL, SCALE, aimSwim, hipsAt } from "./diverMotion";
import { DEEP, sea } from "./sea";

export const IMPACT = 2.4;
/** The moment the middle of the lens crosses the waterline: while the splash
 *  is still erupting, so the diver and the viewer go in as one event. */
export const SUBMERGE = IMPACT + 0.49;
/** He reaches the light on the bottom, and it opens. */
export const FOUND = IMPACT + ARRIVAL + 0.12;
export const END = FOUND + 1.45;

/** Where the camera starts, breaks the surface, and comes to rest. */
const START = { y: 2.3, z: 3.98 };
const ENTRY = { y: 0, z: 1.25 };
const REST = { x: 0, y: -2.4 - DEEP, z: -13, pitch: 0, fov: 60 };
const FALL_START = IMPACT - 1.15;
const FALL = 3 / (SUBMERGE - FALL_START);
const THERE = FOUND - SUBMERGE;
/**
 * The camera under water, in seconds since it went under. It goes in with him
 * at the speed of the fall, and then hangs back below the surface, looking down
 * after him while he gets smaller and smaller. Only when something begins to
 * glow down there does it follow, and it comes level in front of the light.
 */
const sinking = {
  y: curve([[0, ENTRY.y], [0.5, -1.35], [1.2, -2.25], [2.5, -3.2], [3.35, -8.4], [4.25, -18.9], [THERE - 0.15, -22.25], [THERE + 0.5, REST.y]],
    (ENTRY.y - START.y) * FALL),
  z: curve([[0, ENTRY.z], [0.5, -0.15], [1.2, -0.75], [2.5, -1.35], [3.35, -4.7], [4.25, -11.1], [THERE - 0.15, -12.9], [THERE + 0.5, REST.z]],
    (ENTRY.z - START.z) * FALL),
  pitch: curve([[0, -11], [0.35, -21], [1.1, -51], [2.6, -54], [3.5, -48], [4.35, -16], [THERE - 0.1, -1.5], [THERE + 0.4, REST.pitch]], -15),
  fov: curve([[0, 65], [0.45, 66], [1.5, 57], [2.7, 54], [3.7, 66], [THERE, REST.fov]], 8),
};

/** How strongly the light shines: it stirs, wavers, answers his torch, and
 *  bursts open when he touches it. */
const glowing = curve([
  [0, 0], [1.55, 0], [1.85, 0.42], [2.0, 0.16], [2.4, 0.66], [2.55, 0.5], [4.2, 1.05], [THERE - 0.1, 1.15],
  [THERE + 0.14, 2.6], [THERE + 1.3, 0],
]);
/** How much of the globe is nothing but light. It takes shape as he gets close. */
const blinding = curve([
  [0, 1], [3.1, 1], [THERE - 0.75, 0.24], [THERE - 0.02, 0.3], [THERE + 0.16, 1], [THERE + 1.05, 0.035],
]);

/** How far from the camera at rest the light hangs. */
const AHEAD = 5.6;
/** On the page: where its globe is, in window heights from the middle. */
const globeAt = { x: 0.42, y: 0, size: 0.6 };

/** Hangs the light where the page has its globe, and sends him there. */
function placeLight(globe: HTMLElement | null) {
  const { innerWidth: w, innerHeight: h } = window;
  const box = globe?.getBoundingClientRect();
  if (box && box.width > 0) {
    globeAt.x = (box.left + box.width / 2 - w / 2) / h;
    globeAt.y = 0.5 - (box.top + box.height / 2) / h;
    globeAt.size = box.width / h;
  }
  const unit = 2 * Math.tan(MathUtils.degToRad(REST.fov / 2)) * AHEAD;
  const { value: orb } = sea.uOrb;
  orb.set(REST.x + globeAt.x * unit, REST.y + globeAt.y * unit, REST.z - AHEAD, 0);
  // Beside it, near enough to touch it with his hands stretched out. A narrow
  // window has no room for him there, so he comes in at a slant.
  const narrow = MathUtils.clamp(1.5 - 1.2 * (w / h), 0, 1);
  const slant = MathUtils.degToRad(4 + 20 * narrow);
  const reach = globeAt.size / 2 + (0.95 * SCALE + 0.12) / unit;
  aimSwim(
    new Vector3(orb.x - Math.cos(slant) * reach * unit, orb.y + Math.sin(slant) * reach * unit, orb.z + 0.35),
    MathUtils.lerp(1.15, 0.6, narrow), 0.42
  );
}

/** How far the light has spread over the window, in window heights. */
const spreading = (sub: number) => {
  if (sub < THERE) return -1;
  const far = Math.hypot(Math.abs(globeAt.x) + window.innerWidth / window.innerHeight / 2, Math.abs(globeAt.y) + 0.5);
  const u = Math.min(1, (sub - THERE) / (END - FOUND - 0.12));
  return (far + 0.45) * (0.35 * u + 0.65 * u * u * (3 - 2 * u));
};

/** Sets the light of the deep for a moment of the dive, or for the page. */
export function lightSea(time: number, live: boolean) {
  const sub = time - SUBMERGE;
  sea.uGloom.value = live ? 0 : 1 - MathUtils.smoothstep(sub, THERE + 0.1, THERE + 1.2);
  sea.uOrb.value.w = live ? 0 : glowing(sub);
  sea.uFound.value.set(globeAt.x, globeAt.y, live ? 9 : spreading(sub));
}

// Owned by the shell, sampled by R3F. A negative time is the calm, pre-click
// view. Boom pulls the camera back from its path to take in the whole cliff.
export function createShot() {
  return { time: -1, x: -1.7, boom: 1.12, ...START, pitch: -9, roll: 0, fov: 52 };
}

/**
 * How fast the scene runs at each of its own seconds. The leap is close to real
 * time, the splash and the way under are in slow motion, and so is the moment
 * he finds the light. Everything reads the same clock, so the diver, the water
 * and the camera slow down together.
 */
const PACE: [time: number, speed: number][] = [
  [0, 0.8], [IMPACT - 0.55, 0.78], [IMPACT - 0.05, 0.34], [SUBMERGE + 0.05, 0.36],
  [SUBMERGE + 0.7, 0.72], [SUBMERGE + 1.9, 0.95], [FOUND - 0.9, 0.95], [FOUND, 0.72], [FOUND + 0.5, 0.95], [END, 1],
];

export function paceAt(time: number) {
  let i = 0;
  while (i < PACE.length - 2 && time > PACE[i + 1][0]) i++;
  const [from, a] = PACE[i];
  const [to, b] = PACE[i + 1];
  const u = Math.min(1, Math.max(0, (time - from) / (to - from)));
  return a + (b - a) * u * u * (3 - 2 * u);
}

/** Seconds on the viewer's clock at evenly spaced moments of the scene. */
const CLOCK = (() => {
  const steps = 480;
  const clock = [0];
  for (let i = 0; i < steps; i++) {
    clock.push(clock[i] + END / steps / paceAt(((i + 0.5) / steps) * END));
  }
  return clock;
})();
export const RUNNING_TIME = CLOCK[CLOCK.length - 1];

const clockAt = (time: number) => CLOCK[Math.round((time / END) * (CLOCK.length - 1))];

/** Fraction of the scene that has played after a fraction of the running time. */
function played(progress: number) {
  const now = progress * RUNNING_TIME;
  let low = 0;
  let high = CLOCK.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (CLOCK[middle] <= now) low = middle;
    else high = middle;
  }
  return (low + (now - CLOCK[low]) / (CLOCK[high] - CLOCK[low])) / (CLOCK.length - 1);
}

export type Shot = ReturnType<typeof createShot>;

export function levelShot(shot: Shot) {
  Object.assign(shot, { time: END, boom: 0, roll: 0, ...REST });
}

/** What the light uncovers when it spreads over the page. */
function arrivals(page: HTMLElement) {
  const content = page.querySelector<HTMLElement>(".hero-content, .content-page__inner, .sea-inner") ??
    page.querySelector<HTMLElement>("main");
  return {
    content,
    nav: page.querySelector<HTMLElement>(".site-nav"),
    globe: page.querySelector<HTMLElement>(".tide-globe"),
  };
}

const REFRACTED = "url(#dive-refraction)";
// How far the light has come over the text, and its blur. Browsers build a
// separate GPU program for each kernel size, so every size it passes is here.
const REHEARSAL = [
  [0.2, 6], [0.4, 5], [0.6, 4], [0.75, 3], [0.9, 2.2],
  [1, 1.5], [1.05, 1], [1.1, 0.5], [1.15, 0.2], [1.2, 0],
] as const;

/** The lit part of an element: a circle round the light, in its own terms. */
function litPart(element: HTMLElement, radius: number) {
  const { innerWidth: w, innerHeight: h } = window;
  const box = element.getBoundingClientRect();
  const x = w / 2 + globeAt.x * h - box.left;
  const y = h / 2 - globeAt.y * h - box.top;
  const edge = (at: number) => `${Math.max(0, at * h).toFixed(0)}px`;
  return `radial-gradient(circle at ${x.toFixed(0)}px ${y.toFixed(0)}px, #000 ${edge(radius - 0.24)}, #0000 ${edge(radius)})`;
}

/** The blurs of a section surfacing behind a scroll wave. */
const SURFACING = [6, 5, 4, 3, 2.5, 2, 1.5, 1, 0.5];

/**
 * Runs through the page's arrival once, too faint to see, and through the
 * first scroll wave's. The first time a
 * browser paints it, it stalls for up to a quarter second at a time; that
 * belongs in the wait before the dive rather than at the end of it.
 */
export async function rehearseArrival(page: HTMLElement, signal: AbortSignal) {
  const { content, nav, globe } = arrivals(page);
  const before = new Map<HTMLElement, Map<string, string>>();
  const wear = (element: HTMLElement | null, name: string, value: string) => {
    if (!element) return;
    const own = before.get(element) ?? new Map<string, string>();
    before.set(element, own);
    if (!own.has(name)) own.set(name, element.style.getPropertyValue(name));
    element.style.setProperty(name, value);
  };
  const soft = !lightGraphics();
  const nextFrame = () => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
  // The globe hangs in the deep by itself, long before the rest of the page.
  for (const [size, lit] of [[0.2, 1], [0.35, 0.8], [0.6, 0.4], [1, 0.2]]) {
    if (signal.aborted) break;
    wear(globe, "visibility", "visible");
    wear(globe, "opacity", "0.004");
    wear(globe, "scale", String(size));
    wear(globe, "--lit", String(lit));
    await nextFrame();
  }
  wear(globe, "opacity", "1");
  for (const [shown, blur] of REHEARSAL) {
    if (signal.aborted) break;
    wear(page, "visibility", "visible");
    wear(page, "opacity", "0.002");
    if (soft) wear(content, "filter", `${REFRACTED} blur(${blur}px)`);
    if (content) wear(content, "mask-image", litPart(content, shown * 1.4));
    if (nav) wear(nav, "mask-image", litPart(nav, shown * 1.4));
    wear(globe, "scale", Math.min(1, shown * 0.8).toFixed(2));
    await nextFrame();
  }
  const main = page.querySelector<HTMLElement>("main[data-swash]");
  const below = main?.querySelectorAll<HTMLElement>(":scope > section")[1];
  if (main && below) {
    const layer = below.querySelector<HTMLElement>("[data-swash-layer]") ?? below;
    wear(main, "transform", `translateY(${-below.offsetTop}px)`);
    wear(layer, "clip-path", "polygon(0% 100%, 0% 6%, 40% 2%, 100% 5%, 100% 100%)");
    for (const blur of SURFACING) {
      if (signal.aborted) break;
      if (soft) wear(layer.querySelector<HTMLElement>("[data-refract]"), "filter", `blur(${blur}px)`);
      await nextFrame();
    }
  }
  for (const [element, own] of before) {
    for (const [name, value] of own) {
      if (value) element.style.setProperty(name, value);
      else element.style.removeProperty(name);
    }
  }
}

/** Shows the globe out in the deep, where the camera has the light just now. */
function hangGlobe(globe: HTMLElement, shot: Shot) {
  const sub = shot.time - SUBMERGE;
  if (sub > THERE + 0.6) {
    // The camera has come to rest: from here on it hangs where the page has it.
    for (const name of ["translate", "scale", "opacity"]) globe.style.removeProperty(name);
    globe.style.setProperty("--lit", blinding(sub).toFixed(3));
    return;
  }
  const { value: orb } = sea.uOrb;
  const { innerHeight: h } = window;
  const pitch = MathUtils.degToRad(shot.pitch);
  const [x, y, z] = [orb.x - shot.x, orb.y - shot.y, orb.z - shot.z];
  const depth = y * Math.sin(pitch) - z * Math.cos(pitch);
  if (depth < 0.5 || glowing(sub) <= 0) {
    globe.style.opacity = "0";
    return;
  }
  const half = Math.tan(MathUtils.degToRad(shot.fov / 2)) * depth;
  const size = (Math.tan(MathUtils.degToRad(REST.fov / 2)) * AHEAD) / half;
  const dx = (x / half) * h / 2 - globeAt.x * h;
  const dy = globeAt.y * h - ((y * Math.cos(pitch) + z * Math.sin(pitch)) / half) * h / 2;
  // Scaling also shrinks the shift its own transform gives it.
  const own = new DOMMatrix(getComputedStyle(globe).transform).f;
  globe.style.translate = `${dx.toFixed(1)}px ${(dy + own * (1 - size)).toFixed(1)}px`;
  globe.style.scale = size.toFixed(4);
  globe.style.opacity = Math.min(1, Math.exp((AHEAD - depth) * 0.17) * 1.15 * Math.min(1, glowing(sub))).toFixed(3);
  globe.style.setProperty("--lit", blinding(sub).toFixed(3));
}

export function diveTimeline(
  shot: Shot,
  page: HTMLElement,
  displacement: SVGFEDisplacementMapElement,
  log: HTMLElement | null,
  cues: { impact: () => void; submerge: (seconds: number) => void; found: () => void; complete: () => void }
) {
  const { content, nav, globe } = arrivals(page);
  placeLight(globe);
  shot.time = 0;
  const tl = gsap.timeline({ paused: true });
  tl.to(shot, { time: END, duration: END, ease: "none" }, 0)
    .call(cues.impact, [], IMPACT)
    // Close in as he leaves the rock, and follow him down to the water.
    .to(shot, { boom: 0, duration: 1.6, ease: "sine.inOut" }, IMPACT - 1.55)
    .to(shot, { x: 0, duration: 1.5, ease: "sine.inOut" }, IMPACT - 1.4)
    .to(shot, { fov: 54, duration: 1.1, ease: "sine.inOut" }, IMPACT - 1.5)
    .to(shot, { pitch: -21, duration: 1, ease: "sine.inOut" }, IMPACT - 1)
    // The camera falls with him and never stops: one accelerating dive through
    // the crown and the surface.
    .to(shot, { ...ENTRY, duration: SUBMERGE - FALL_START, ease: "power2.in" }, FALL_START)
    .to(shot, { pitch: -9, duration: 0.6, ease: "sine.inOut" }, IMPACT)
    // The view widens and tips as the lens goes under, then steadies.
    .to(shot, { fov: 66, duration: 0.7, ease: "sine.inOut" }, IMPACT)
    .to(shot, { roll: 3.2, duration: 0.55, ease: "sine.inOut" }, IMPACT)
    .to(shot, { roll: 0, duration: 1.3, ease: "sine.inOut" }, IMPACT + 0.55)
    .call(cues.submerge, [RUNNING_TIME - clockAt(SUBMERGE)], SUBMERGE)
    .call(cues.found, [], FOUND)
    .set(page, { visibility: "visible" }, FOUND);
  if (content && !lightGraphics()) {
    // Seen through moving water at first.
    tl.set(content, { filter: `${REFRACTED} blur(6px)` }, FOUND)
      .to(displacement, { attr: { scale: 0 }, duration: 1.15, ease: "sine.inOut" }, FOUND + 0.12)
      .to(content, { filter: `${REFRACTED} blur(0px)`, duration: 1.1, ease: "sine.inOut" }, FOUND + 0.15);
  }
  if (globe) globe.style.visibility = "visible";
  const hips = new Vector3();
  const lit = [content, nav].filter((element) => element !== null);
  // What cannot be a tween: the path under water, and the page it leads to.
  tl.eventCallback("onUpdate", () => {
    const sub = shot.time - SUBMERGE;
    if (sub > 0) {
      shot.y = sinking.y(sub);
      shot.z = sinking.z(sub);
      shot.pitch = sinking.pitch(sub);
      shot.fov = sinking.fov(sub);
    }
    sea.uOrb.value.w = glowing(sub);
    if (globe) hangGlobe(globe, shot);
    const radius = spreading(sub) - 0.1;
    if (radius > -1) for (const element of lit) element.style.maskImage = litPart(element, radius);
    if (log?.firstElementChild) {
      const metres = Math.max(0, Math.round(-hipsAt(shot.time - IMPACT, hips).y / SCALE));
      log.firstElementChild.textContent = `${metres} m`;
      log.dataset.stage = sub < 0.35 || sub > THERE ? "" : sub < 2 ? "deep" : "glow";
    }
  });
  const clock = gsap.to(tl, {
    time: END, duration: RUNNING_TIME, ease: played, paused: true, onComplete: cues.complete,
  });
  return {
    scene: tl,
    play: () => clock.play(),
    revert() {
      clock.kill();
      tl.eventCallback("onUpdate", null);
      tl.revert();
      for (const element of lit) element.style.removeProperty("mask-image");
      if (globe) for (const name of ["translate", "scale", "opacity", "visibility", "--lit"]) globe.style.removeProperty(name);
    },
  };
}
