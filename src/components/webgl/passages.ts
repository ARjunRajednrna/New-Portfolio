import { gsap } from "gsap";
import Lenis from "lenis";
import { experience } from "@/lib/experience-store";
import { lightGraphics } from "@/surge/surgePass";
import { oglStatus, swash } from "./swashStore";
import { PASSAGE, lineupAt, seamAt } from "./waveShape";
import { whirl } from "./whirlStore";

/** Points along the edge the page is cut at. The water covers it. */
const EDGE_STEPS = 24;
/** So many window heights of scrolling take the set all the way across. */
const REACH = 1.5;
/** Left alone it goes on the way it was last sent, at its own pace. However
 *  hard it is pushed, a passage takes this many seconds. */
const QUICKEST = 1.9;
/** How closely it follows the scrolling, per second. */
const GRIP = 7;
/** Pushed no further than this many pixels, the set sinks back again. While the
 *  mouse is on the move it takes more: its wheel is easily brushed. */
const NUDGE = 60;
const BRUSH = 160;
/** Somebody has stopped scrolling after this many ms. */
const PATIENCE = 250;
/** Scroll positions are rounded by the browser, so the ends of sections are too. */
const SLACK = 1.5;
/** Without water there is only a plain wipe, which takes this long. */
const WIPE = 0.9;
/** How far the set has come when the next section first shows behind it, and
 *  when the last one is gone. In between, both are cut along the big wave; the
 *  rest of the time the water hides the edge, and the page need not be painted
 *  again and again. */
const SHOWS = { rising: 0.9, falling: 0.8 };
const GONE = { rising: 1.12, falling: 1.3 };

const NOT_SCROLLING = "input, textarea, select, [contenteditable], [role=slider], [role=tablist], [role=dialog]";

type Place = {
  /** Where the section is in the document. */
  top: number;
  height: number;
  /** The scroll positions it is read at, from its beginning to its end. */
  first: number;
  last: number;
};
type Trip = {
  from: number;
  to: number;
  start: number;
  goal: number;
  arrived?: () => void;
  /** How far scrolling has sent the set, and which way: 1 is onward. */
  aim: number;
  way: 1 | -1;
  /** Pixels scrolled one way without turning round. */
  pushed: number;
  pushedAt: number;
  /** Pushed far enough to go on by itself. */
  called: boolean;
  /** How much faster than its own pace it goes. */
  pace: number;
  /** The scroll position has gone ahead, out of sight. */
  moved: boolean;
};

const { clamp } = gsap.utils;
const ramp = (x: number, from: number, to: number) => {
  const t = clamp(0, 1, (x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const scroller = () => Lenis.get(document.documentElement);

function jump(y: number) {
  const lenis = scroller();
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo({ top: y, behavior: "instant" });
}

/**
 * Carries the visitor from section to section on a set of waves.
 *
 * Inside a section the page scrolls as usual. Past its end, scrolling moves the
 * waves instead: onward they come in, back they draw out again. They never hang
 * half way, for left alone they go on the way they were last sent. While they
 * pass, the two sections stand still, one cut off along the big wave and the
 * other behind it, and the scroll position follows out of sight. The <section>
 * elements never leave the document flow, so anything that measures them
 * (header, depth scale, hash links) keeps working untouched.
 */
export function runPassages(main: HTMLElement) {
  const sections = Array.from(main.querySelectorAll<HTMLElement>(":scope > section"));
  const layers = sections.map((section) => section.querySelector<HTMLElement>("[data-swash-layer]") ?? section);
  const contents = layers.map((layer) => layer.querySelector<HTMLElement>("[data-refract]"));
  const lite = lightGraphics();

  let places: Place[] = [];
  /** The section being read. */
  let here = 0;
  let trip: Trip | null = null;
  let queued: { y: number; arrived?: () => void } | null = null;
  let loose = true;

  const measure = () => {
    const y = window.scrollY;
    const most = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    places = sections.map((section) => {
      const box = section.getBoundingClientRect();
      const top = box.top + y;
      const first = clamp(0, most, Math.round(top));
      return { top, height: box.height, first, last: clamp(first, most, Math.round(top + box.height - window.innerHeight)) };
    });
  };
  const nearest = (y: number) => {
    const gaps = places.map(({ first, last }) => Math.max(first - y, y - last, 0));
    return gaps.indexOf(Math.min(...gaps));
  };
  const within = (index: number, y: number) => clamp(places[index].first, places[index].last, y);

  /* ── Holding sections still ────────────────────────────── */

  const pin = (index: number, rest: number) => {
    const { top, height } = places[index];
    // A fixed layer leaves its section empty, so keep its place first.
    sections[index].style.height = `${height}px`;
    Object.assign(layers[index].style, {
      position: "fixed", top: `${top - rest}px`, left: "0px", width: "100%", height: `${height}px`,
    });
    loose = false;
  };
  const release = () => {
    if (loose) return;
    loose = true;
    sections.forEach((section, i) => {
      for (const name of ["height", "visibility"]) section.style.removeProperty(name);
      for (const name of ["position", "top", "left", "width", "height", "clip-path", "visibility"]) {
        layers[i].style.removeProperty(name);
      }
      contents[i]?.style.removeProperty("filter");
    });
  };

  /* ── Under way ─────────────────────────────────────────── */

  const hold = ({ from, to, start, goal }: Trip) => {
    sections.forEach((section, i) => {
      if (i !== from && i !== to) section.style.visibility = "hidden";
    });
    pin(from, start);
    pin(to, goal);
  };

  let last = 0;
  /** Every frame: the set follows the scrolling, or goes on by itself. */
  function roll() {
    if (!trip) return;
    if (swash.held) {
      stop();
      return;
    }
    const now = performance.now();
    const dt = clamp(0, 0.1, (now - last) / 1000);
    last = now;
    if (dt === 0) return;
    const own = trip.pace / (oglStatus.get() ? PASSAGE : WIPE);
    if (!trip.called && trip.way > 0 && now - trip.pushedAt > PATIENCE) trip.way = -1;
    if (trip.called || trip.way < 0) trip.aim = clamp(0, 1, trip.aim + trip.way * own * (trip.way < 0 ? 1.6 : 1) * dt);
    const most = Math.max(1 / QUICKEST, own) * dt;
    const step = clamp(-most, most, (trip.aim - swash.u) * (1 - Math.exp(-GRIP * dt)));
    swash.u += step;
    swash.rate += (step / dt - swash.rate) * (1 - Math.exp(-14 * dt));
    if (trip.aim === 1 && swash.u > 0.985) arrive(trip.to);
    else if (trip.aim === 0 && swash.u < 0.004) arrive(trip.from);
    else draw();
  }

  function draw() {
    if (!trip) return;
    const { from, to, start, goal } = trip;
    const { u, fromTop, flip, seed } = swash;
    const lenis = scroller();
    if (lenis && !lenis.isStopped) lenis.stop();
    if (trip.moved !== u > 0.5) {
      trip.moved = !trip.moved;
      jump(trip.moved ? goal : start);
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    const lineup = lineupAt(u, fromTop, width / height);
    const dry = !oglStatus.get();
    const way = fromTop ? "falling" : "rising";
    const shown = [dry || lineup.lead < GONE[way], dry || lineup.lead > SHOWS[way]];
    const edge = shown[0] && shown[1] && Array.from({ length: EDGE_STEPS + 1 }, (_, i) => {
      const x = (i / EDGE_STEPS) * width;
      return [x, (1 - seamAt(((x - width / 2) / height) * flip, lineup, seed)) * height];
    });
    const above = fromTop ? to : from;
    [from, to].forEach((index, i) => {
      const { style } = layers[index];
      style.visibility = shown[i] ? "" : "hidden";
      if (!edge) {
        style.clipPath = "";
        return;
      }
      const top = places[index].top - (index === from ? start : goal);
      const cut = edge.map(([x, y]) => `${x.toFixed(1)}px ${(y - top).toFixed(1)}px`).join(", ");
      const far = (index === above ? -height * 2 : height * 3) - top;
      style.clipPath = `polygon(0px ${far}px, ${cut}, ${width}px ${far}px)`;
    });
    // Seen through moving water at first, sharp before the last of it has passed.
    const blur = lite ? 0 : Math.round(12 * (1 - ramp(u, 0.68, 0.9))) / 2;
    const surfacing = contents[to];
    if (surfacing) surfacing.style.filter = blur > 0 ? `blur(${blur}px)` : "";
  }

  /** Lets go of everything, wherever the page is by now. */
  function stop() {
    if (!trip) return;
    gsap.ticker.remove(roll);
    trip = null;
    swash.on = false;
    swash.u = swash.rate = 0;
    release();
    here = nearest(window.scrollY);
    if (!document.documentElement.classList.contains("is-modal-open")) scroller()?.start();
  }

  function arrive(index: number) {
    if (!trip) return;
    const { to, start, goal, arrived } = trip;
    stop();
    jump(index === to ? goal : start);
    here = index;
    if (index === to) arrived?.();
    // Whoever came by keyboard goes on from here, not from where they were.
    if (byKey) sections[index].focus({ preventScroll: true });
    if (!queued) return;
    const { y, arrived: then } = queued;
    queued = null;
    travel(y, then);
  }

  /** Brings the set in: sent on its way when called, or else only as far as
   *  scrolling has pushed it. */
  function launch(to: number, goal: number, called: boolean, pushed = 0, arrived?: () => void) {
    release();
    measure();
    const from = here;
    const { known, x } = experience.pointer;
    swash.fromTop = to < from;
    // The ride starts on the side the diver is on.
    swash.flip = (known ? x : 0.65) > 0.5 ? -1 : 1;
    swash.seed = Math.min(from, to) + (to < from ? 0.5 : 0);
    swash.u = swash.rate = 0;
    swash.set++;
    swash.on = true;
    last = performance.now();
    trip = {
      from, to, start: within(from, window.scrollY), goal: within(to, goal), arrived,
      aim: clamp(0, 0.25, pushed / (REACH * window.innerHeight)), way: 1, pushed, pushedAt: last,
      called: called || pushed >= enough(), pace: called ? 1.25 : 1, moved: false,
    };
    hold(trip);
    draw();
    gsap.ticker.add(roll);
  }

  let byKey = false;
  /** What counts as meaning it, in pixels. */
  const enough = () => {
    if (byKey) return 1;
    return experience.pointer.mouse && performance.now() - experience.pointerMovedAt < 150 ? BRUSH : NUDGE;
  };
  /** Scrolling while the waves roll takes them along, onward or back. */
  function push(delta: number) {
    if (!trip || delta === 0) return;
    const way = delta > 0 === trip.to > trip.from ? 1 : -1;
    const far = Math.abs(delta);
    trip.pushedAt = performance.now();
    if (way !== Math.sign(trip.pushed || 1)) trip.pushed = 0;
    trip.pushed += way * far;
    if (way !== trip.way) {
      // With the last of them on its way out there is no calling them back.
      if (Math.abs(trip.pushed) < enough() || (way < 0 && swash.u > 0.86)) return;
      trip.way = way;
      trip.aim = swash.u;
      trip.pace = 1;
    }
    if (way > 0 && trip.pushed >= enough()) trip.called = true;
    trip.aim = clamp(0, 1, trip.aim + (way * far) / (REACH * window.innerHeight));
  }

  function travel(y: number, arrived?: () => void) {
    if (trip) {
      queued = { y, arrived };
      Object.assign(trip, { way: 1, called: true, pace: 2.4 });
      return;
    }
    release();
    measure();
    const to = nearest(y);
    if (to !== here) {
      launch(to, y, true, 0, arrived);
      return;
    }
    const lenis = scroller();
    if (lenis) lenis.scrollTo(within(to, y), { duration: 1.1, onComplete: () => arrived?.() });
    else {
      jump(within(to, y));
      arrived?.();
    }
  }

  /* ── Watching the scroll ───────────────────────────────── */

  let pushedAt = -Infinity;
  let scrolledAt = -Infinity;
  /** The scroll now running was started by the visitor's own hand. */
  let willed = false;

  const onScroll = () => {
    // A whirlpool takes the page with it as it is.
    if (trip || whirl.on) return;
    const now = performance.now();
    willed = now - pushedAt < PATIENCE || (willed && now - scrolledAt < 150);
    scrolledAt = now;
    const y = window.scrollY;
    if (swash.held) {
      release();
      here = nearest(y);
      return;
    }
    if (loose) measure();
    const { first, last } = places[here];
    if (y >= first - SLACK && y <= last + SLACK) {
      release();
      return;
    }
    if (!willed) {
      // Find in page, a link, a restored position: go where it went, dry.
      release();
      here = nearest(y);
      const rest = within(here, y);
      if (Math.abs(rest - y) > SLACK) jump(rest);
      return;
    }
    const down = y > last;
    const next = here + (down ? 1 : -1);
    const lenis = scroller();
    const target = lenis?.isScrolling === "smooth" ? lenis.targetScroll : y;
    const past = down ? Math.max(target, y) - last : first - Math.min(target, y);
    if (next < 0 || next >= sections.length) {
      jump(within(here, y));
      return;
    }
    launch(next, down ? places[next].first : places[next].last, false, past);
  };

  const pushed = (delta: number, key: boolean) => {
    pushedAt = performance.now();
    byKey = key;
    push(delta);
  };
  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey) pushed(event.deltaY * (event.deltaMode === 1 ? 33 : 1), false);
  };
  let finger = 0;
  const onTouchStart = (event: TouchEvent) => {
    finger = event.touches[0].clientY;
  };
  const onTouchMove = (event: TouchEvent) => {
    const y = event.touches[0].clientY;
    pushed(finger - y, false);
    finger = y;
  };
  const onKey = (event: KeyboardEvent) => {
    if (whirl.on || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest(NOT_SCROLLING)) return;
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      byKey = true;
      travel(event.key === "Home" ? 0 : Infinity);
      return;
    }
    const down = event.key === "ArrowDown" || event.key === "PageDown" || (event.key === " " && !event.shiftKey);
    const up = event.key === "ArrowUp" || event.key === "PageUp" || (event.key === " " && event.shiftKey);
    if (down || up) pushed((down ? 1 : -1) * (event.key.startsWith("Arrow") ? 60 : 300), true);
  };
  /** Tabbing into another section goes straight there. */
  const onFocus = (event: FocusEvent) => {
    if (trip || !(event.target instanceof Element)) return;
    const { target } = event;
    const index = sections.findIndex((section) => section.contains(target));
    if (index === -1 || index === here) return;
    release();
    measure();
    here = index;
    jump(within(index, target.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.4));
  };

  // Lenis reports a new position in the frame that sets it, which lets a
  // section hold without a visible hop. Native scrolling uses the DOM event.
  let lenis: Lenis | undefined;
  const onNativeScroll = () => {
    const current = scroller();
    if (current !== lenis) {
      lenis?.off("scroll", onScroll);
      lenis = current;
      lenis?.on("scroll", onScroll);
    }
    onScroll();
  };

  // Late fonts, wrapped copy or a turned phone move everything.
  let size = "";
  const refit = () => {
    const next = `${window.innerWidth} ${window.innerHeight} ${main.offsetHeight}`;
    if (next === size) return;
    size = next;
    release();
    measure();
    if (trip) {
      trip.start = within(trip.from, trip.start);
      trip.goal = trip.to > trip.from ? places[trip.to].first : places[trip.to].last;
      hold(trip);
      draw();
    } else {
      const y = window.scrollY;
      here = nearest(y);
      if (Math.abs(within(here, y) - y) > SLACK) jump(within(here, y));
    }
  };

  measure();
  here = nearest(window.scrollY);
  const resize = new ResizeObserver(refit);
  resize.observe(main);
  const passive = { passive: true };
  window.addEventListener("resize", refit);
  window.addEventListener("scroll", onNativeScroll, passive);
  window.addEventListener("wheel", onWheel, passive);
  window.addEventListener("touchstart", onTouchStart, passive);
  window.addEventListener("touchmove", onTouchMove, passive);
  window.addEventListener("keydown", onKey);
  main.addEventListener("focusin", onFocus);
  swash.travel = travel;

  return () => {
    swash.travel = null;
    queued = null;
    stop();
    release();
    resize.disconnect();
    lenis?.off("scroll", onScroll);
    window.removeEventListener("resize", refit);
    window.removeEventListener("scroll", onNativeScroll);
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("touchmove", onTouchMove);
    window.removeEventListener("keydown", onKey);
    main.removeEventListener("focusin", onFocus);
  };
}
