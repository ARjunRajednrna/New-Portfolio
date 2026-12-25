import { gsap } from "gsap";
import { experience } from "@/lib/experience-store";
import { finds } from "@/lib/finds";
import { whirl, swimmer } from "./whirlStore";

/**
 * It is dark down there. The water shader draws the darkness over the page and
 * leaves out what is lit: the diver's surroundings, and everything he has found.
 * Without that shader there is no darkness, and nothing on the page is hidden.
 *
 * In the document, data-dark on a section says how dark it is in there, 0 to 1.
 * data-lit marks what can always be seen, and data-find, with a name, what has
 * to be found. What is data-buried as well is not found by looking (see sand.ts).
 */

/** So many things can be lit at once. */
export const LAMPS = 12;
export const dark = {
  level: 0,
  /** When the water was last drawn. Without it nothing is dark. */
  drawnAt: -Infinity,
  /** What is lit: the middle of it and half its size, in window heights from
   *  the middle of the window, y up. */
  lamps: new Float32Array(LAMPS * 4),
  /** How brightly, and over how far that dies away. */
  glow: new Float32Array(LAMPS * 2),
};

/** How far his lamp has to come toward the middle of a thing to find it, beyond
 *  its own edge, in window heights. */
const NEAR = 0.05;
/** On a touch screen, what stays in the middle of it for so long is found. */
const LOOKED = 0.35;

type Thing = { element: HTMLElement; id: string | null; buried: boolean; glow: number; seen: number };

/** Runs the darkness for the sections in main. */
export function runDarkness(main: HTMLElement) {
  const html = document.documentElement;
  const touch = window.matchMedia("(hover: none)");
  const sections = Array.from(main.querySelectorAll<HTMLElement>("[data-dark]")).map((element) => ({
    element, level: Number(element.dataset.dark),
    things: Array.from(element.querySelectorAll<HTMLElement>("[data-find], [data-lit]")).slice(0, LAMPS)
      .map((thing): Thing => ({
        element: thing, id: thing.dataset.find ?? null, buried: "buried" in thing.dataset, glow: 0, seen: 0,
      })),
  }));
  let last = performance.now();
  gsap.killTweensOf(dark);

  const tick = () => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const high = window.innerHeight;
    const wide = window.innerWidth;
    let level = 0;
    let within: (typeof sections)[number] | null = null;
    for (const section of sections) {
      const { top, bottom } = section.element.getBoundingClientRect();
      // How much of the middle half of the window it takes up.
      const cover = Math.max(0, Math.min(bottom, high * 0.75) - Math.max(top, high * 0.25)) / (high * 0.5);
      level += cover * section.level;
      if (cover > 0 && (!within || top <= 0)) within = section;
    }
    if (now - dark.drawnAt > 1500) level = 0;
    // In a dialog the water lies over everything, and may not hide it.
    const raised = html.classList.contains("is-water-raised");
    dark.level += ((raised ? 0 : level) - dark.level) * (1 - Math.exp(-dt * (raised ? 12 : 3.2)));
    if (dark.level < 0.004) dark.level = 0;
    for (const { element } of sections) element.classList.toggle("is-dark", dark.level > 0.05);
    if (!within || dark.level === 0) {
      dark.glow.fill(0);
      return;
    }
    const { known } = experience.pointer;
    within.things.forEach((thing, i) => {
      const box = thing.element.getBoundingClientRect();
      const x = (box.left + box.width / 2 - wide / 2) / high;
      const y = (high / 2 - box.top - box.height / 2) / high;
      const [w, h] = [box.width / 2 / high, box.height / 2 / high];
      const here = Math.abs(y) - h < 0.5;
      if (thing.id && !thing.buried && here && dark.level > 0.3 && !finds.has(thing.id)) {
        const away = Math.hypot(Math.max(0, Math.abs(swimmer.x - x) - w), Math.max(0, Math.abs(swimmer.y - y) - h));
        thing.seen = touch.matches && Math.abs(y) < 0.28 ? thing.seen + dt : 0;
        if ((swimmer.here && known && away < NEAR) || thing.seen > LOOKED) {
          finds.add(thing.id);
          experience.addRipple(0.5 + x * high / wide, 0.5 - y, 0.35, 0.05);
        }
      }
      const lit = !thing.id || finds.has(thing.id);
      // What has not been found glimmers, just enough to be looked for.
      const goal = lit ? 1 : 0.05 + 0.04 * Math.sin(now * 0.0016 + i * 2.4);
      thing.glow += (goal - thing.glow) * (1 - Math.exp(-dt * (lit ? 3.4 : 6)));
      // A round thing is lit from its middle, a block of text from behind it.
      const lamp = Math.abs(w - h) < 0.01
        ? [x, y, w * 0.5, h * 0.5] : [x, y, Math.max(0, w - 0.08), Math.max(0, h - 0.07)];
      dark.lamps.set(lamp, i * 4);
      dark.glow.set([here ? thing.glow : 0, Math.abs(w - h) < 0.01 ? 0.13 : 0.27], i * 2);
    });
    dark.glow.fill(0, within.things.length * 2);
  };

  const onFocus = ({ target }: FocusEvent) => {
    const id = target instanceof Element && target.closest<HTMLElement>("[data-find]")?.dataset.find;
    if (id) finds.add(id);
  };
  main.addEventListener("focusin", onFocus);
  gsap.ticker.add(tick);
  return () => {
    gsap.ticker.remove(tick);
    main.removeEventListener("focusin", onFocus);
    // Under a whirlpool nobody sees the light come on.
    if (whirl.on) dark.level = 0;
    else gsap.to(dark, { level: 0, duration: 0.5 });
  };
}
