import { gsap } from "gsap";
import Lenis from "lenis";
import { experience } from "@/lib/experience-store";
import { oglStatus, swash } from "./swashStore";
import { COVERED, DOWN, OPENS, ramp, whirlAt } from "./whirlShape";
import { grasp, swimmer, whirl } from "./whirlStore";

/**
 * The way into a project. The diver reaches for its bubble; under his hands it
 * bursts, a whirlpool opens where it was, takes him and the page down with it,
 * and lets the project's own page out of its eye.
 */

/** Seconds he may take to get his hands on a bubble before it bursts anyway,
 *  and how long it takes where there is no diver. */
const PATIENCE = 1.6;
const ALONE = 0.35;
/** Seconds to wait for the next page before going there the plain way. */
const LOST = 15;

/** Whether there is water to open a whirlpool in. */
export const canWhirl = () =>
  oglStatus.get() && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where an element is and how big, in window heights from the middle. */
export function placeOf(element: HTMLElement) {
  const box = element.getBoundingClientRect();
  const high = window.innerHeight;
  return {
    x: (box.left + box.width / 2 - window.innerWidth / 2) / high,
    y: (high / 2 - box.top - box.height / 2) / high,
    radius: box.width / 2 / high,
  };
}

/* ── Reaching ──────────────────────────────────────────── */

let held: { element: HTMLElement; since: number; sure: boolean; burst: () => void } | null = null;

const dent = (element: HTMLElement) => {
  const { x, y } = grasp;
  element.style.setProperty("--press", grasp.press.toFixed(3));
  element.style.setProperty("--from", `${(-Math.atan2(swimmer.y - y, swimmer.x - x)).toFixed(3)}rad`);
};

function reaching() {
  if (!held) return;
  const { element, since, burst } = held;
  if (!element.isConnected || swash.on) {
    drop();
    return;
  }
  Object.assign(grasp, placeOf(element));
  dent(element);
  const waited = (performance.now() - since) / 1000;
  if (grasp.press < 1 && waited < (swimmer.here ? PATIENCE : ALONE)) return;
  drop();
  element.classList.add("is-burst");
  burst();
}

function drop() {
  if (!held) return;
  gsap.ticker.remove(reaching);
  held.element.style.removeProperty("--press");
  held = null;
  grasp.on = false;
  grasp.press = 0;
}

/** Sends the diver to a bubble. sure: it was pressed, so nothing calls him back. */
export function reachFor(element: HTMLElement, sure: boolean, burst: () => void) {
  if (whirl.on || swash.on) return;
  if (held?.element === element) {
    held.sure ||= sure;
    return;
  }
  if (held?.sure) return;
  drop();
  held = { element, since: performance.now(), sure, burst };
  Object.assign(grasp, placeOf(element), { on: true, press: 0, count: grasp.count + 1 });
  gsap.ticker.add(reaching);
}

/** The pointer has left it again. */
export function letGo(element: HTMLElement) {
  if (held?.element === element && !held.sure) drop();
}

/* ── Going down ────────────────────────────────────────── */

let last = 0;
let page: HTMLElement | null = null;
let go: (() => void) | null = null;
let done: ((arrived: boolean) => void) | null = null;
let landed = false;

const scroller = () => Lenis.get(document.documentElement);
/** Next.js keeps pages one has left in the document, hidden. */
const shownPage = () =>
  Array.from(document.querySelectorAll<HTMLElement>("main")).find((main) => main.offsetParent !== null) ?? null;
const calm = (element: HTMLElement | null) => {
  for (const name of ["transform", "transform-origin", "opacity", "visibility", "will-change"]) {
    element?.style.removeProperty(name);
  }
};

/** Opens a whirlpool. leave is called once the water hides the page, for the
 *  next one to be put in its place; see arriveBelow. finished says whether it
 *  ever came. */
export function openWhirl(from: typeof whirl.from, leave: () => void, finished: (arrived: boolean) => void) {
  if (whirl.on) return;
  drop();
  Object.assign(whirl, {
    on: true, count: whirl.count + 1, age: 0, opened: -1, from,
    diver: swimmer.here ? { x: swimmer.hipX, y: swimmer.hipY } : { x: from.x - from.radius - 0.1, y: from.y },
  });
  landed = false;
  go = leave;
  done = finished;
  page = shownPage();
  if (page) {
    const { x, y } = from;
    const box = page.getBoundingClientRect();
    const high = window.innerHeight;
    page.style.willChange = "transform, opacity";
    page.style.transformOrigin =
      `${window.innerWidth / 2 + x * high - box.left}px ${high / 2 - y * high - box.top}px`;
  }
  document.documentElement.classList.add("is-whirling");
  scroller()?.stop();
  experience.addRipple(0.5 + from.x * window.innerHeight / window.innerWidth, 0.5 - from.y, 1.2, 0.06);
  last = performance.now();
  gsap.ticker.add(turn);
}

/** The next page is in place under the water. */
export function arriveBelow() {
  if (!whirl.on || go) return false;
  calm(page);
  page = shownPage();
  if (page) {
    page.style.willChange = "transform, opacity";
    page.style.opacity = "0";
  }
  landed = true;
  const lenis = scroller();
  if (lenis) {
    lenis.resize();
    lenis.scrollTo(0, { immediate: true, force: true });
  } else window.scrollTo({ top: 0, behavior: "instant" });
  return true;
}

function turn() {
  const now = performance.now();
  // After a hitch it goes on from where it was, rather than leap ahead.
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  whirl.age += dt;
  const { age, from } = whirl;
  const high = window.innerHeight;

  if (go) {
    // The page is wound up and drawn into the eye with everything on it.
    const [x, y] = whirlAt(whirl, window.innerWidth / high).eye;
    if (page) {
      const pull = ramp(age, 0, COVERED);
      page.style.transform = `translate(${((x - from.x) * high).toFixed(1)}px, ${((from.y - y) * high).toFixed(1)}px) `
        + `rotate(${(-95 * pull * pull).toFixed(2)}deg) scale(${(1 - 0.8 * pull ** 1.4).toFixed(4)})`;
      page.style.opacity = (1 - ramp(age, 0.35, COVERED)).toFixed(3);
    }
    if (age >= COVERED) {
      if (page) page.style.visibility = "hidden";
      const leave = go;
      go = null;
      leave();
    }
    return;
  }
  if (!landed) {
    if (age > LOST) {
      gsap.ticker.remove(turn);
      done?.(false);
    }
    return;
  }
  if (age < DOWN) return;
  whirl.opened = Math.max(0, whirl.opened) + dt;
  const t = Math.min(1, whirl.opened / (OPENS * 1.25));
  const settle = 1 - (1 - t) ** 3;
  if (page) {
    page.style.transformOrigin = `50% ${high / 2}px`;
    page.style.transform = `rotate(${(-16 * (1 - settle)).toFixed(2)}deg) scale(${(0.62 + 0.38 * settle).toFixed(4)})`;
    page.style.opacity = ramp(whirl.opened, 0.05, 0.4).toFixed(3);
  }
  if (t === 1) surface();
}

/** The water has gone, and the page is there to be read. */
function surface() {
  gsap.ticker.remove(turn);
  whirl.on = false;
  whirl.opened = -1;
  calm(page);
  document.documentElement.classList.remove("is-whirling");
  scroller()?.start();
  page?.focus({ preventScroll: true });
  page = null;
  done?.(true);
}
