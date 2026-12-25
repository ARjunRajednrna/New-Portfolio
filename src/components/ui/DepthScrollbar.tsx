"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { gsap } from "gsap";
import { swash } from "@/components/webgl/swashStore";
import { depths, formatDepth } from "@/data/portfolioData";
import { scrollToY } from "@/lib/actions";

const last = depths.length - 1;

/** Scroll positions of each section, clamped to what the page can reach. */
function measureStops() {
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  return depths.map(({ id }) => {
    const section = document.getElementById(id);
    const top = section ? section.getBoundingClientRect().top + window.scrollY : 0;
    return Math.min(max, Math.max(0, top));
  });
}

// Marks are evenly spaced even though both page length and depth are not, so
// scroll, track position and metres are each interpolated between marks.
function toFraction(y: number, stops: number[]) {
  for (let i = 0; i < last; i++) {
    if (y < stops[i + 1]) {
      const span = Math.max(1, stops[i + 1] - stops[i]);
      return (i + Math.max(0, y - stops[i]) / span) / last;
    }
  }
  return 1;
}

function between(values: number[], fraction: number) {
  const position = Math.min(last, Math.max(0, fraction * last));
  const index = Math.min(last - 1, Math.floor(position));
  return gsap.utils.interpolate(values[index], values[index + 1], position - index);
}

const metres = depths.map(({ depth }) => depth);

export default function DepthScrollbar() {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const host = root.current!;
    const rail = track.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const state = { fraction: toFraction(window.scrollY, measureStops()) };
    let stops = measureStops();
    let railHeight = rail.offsetHeight;
    let dragging = false;
    let hovering = false;
    let idle: ReturnType<typeof setTimeout> | undefined;

    const paint = () => {
      // The page may be on its way out already.
      if (!indicator.current) return;
      gsap.set(indicator.current, { y: state.fraction * railHeight });
      const depth = between(metres, state.fraction);
      const text = formatDepth(depth);
      if (readout.current) readout.current.textContent = text;
      rail.setAttribute("aria-valuenow", String(Math.round(depth)));
      rail.setAttribute("aria-valuetext", text);
    };
    const moveTo = gsap.quickTo(state, "fraction", {
      duration: reduced ? 0 : 0.45, ease: "power3.out", onUpdate: paint,
    });
    const wake = () => {
      host.dataset.idle = "false";
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (!dragging && !hovering) host.dataset.idle = "true";
      }, 1500);
    };
    const onScroll = () => {
      moveTo(toFraction(window.scrollY, stops));
      wake();
    };
    const measure = () => {
      stops = measureStops();
      railHeight = rail.offsetHeight;
      moveTo(toFraction(window.scrollY, stops));
      paint();
    };

    const scrollToPointer = (event: PointerEvent, immediate: boolean) => {
      const box = rail.getBoundingClientRect();
      scrollToY(between(stops, (event.clientY - box.top) / box.height), immediate);
    };
    let startY = 0;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      dragging = true;
      startY = event.clientY;
      rail.setPointerCapture(event.pointerId);
      wake();
    };
    const onMove = (event: PointerEvent) => {
      if (dragging && Math.abs(event.clientY - startY) > 3) {
        startY = Infinity; // Past the click threshold: follow the pointer from here on.
        swash.held = true;
        scrollToPointer(event, true);
      }
    };
    const onUp = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (swash.held) {
        // Let go between two sections, it drifts to the nearer one.
        swash.held = false;
        scrollToY(window.scrollY);
      } else if (event.type === "pointerup") scrollToPointer(event, false);
      wake();
    };
    const onEnter = () => { hovering = true; wake(); };
    const onLeave = () => { hovering = false; wake(); };

    const resize = new ResizeObserver(measure);
    resize.observe(document.body);
    resize.observe(rail);
    window.addEventListener("scroll", onScroll, { passive: true });
    rail.addEventListener("pointerdown", onDown);
    rail.addEventListener("pointermove", onMove);
    rail.addEventListener("pointerup", onUp);
    rail.addEventListener("lostpointercapture", onUp);
    host.addEventListener("pointerenter", onEnter);
    host.addEventListener("pointerleave", onLeave);
    paint();
    wake();
    return () => {
      clearTimeout(idle);
      resize.disconnect();
      moveTo.tween.kill();
      swash.held = false;
      window.removeEventListener("scroll", onScroll);
      rail.removeEventListener("pointerdown", onDown);
      rail.removeEventListener("pointermove", onMove);
      rail.removeEventListener("pointerup", onUp);
      rail.removeEventListener("lostpointercapture", onUp);
      host.removeEventListener("pointerenter", onEnter);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    const stops = measureStops();
    const here = toFraction(window.scrollY, stops) * last;
    let next: number;
    if (event.key === "ArrowDown" || event.key === "PageDown") next = Math.floor(here + 0.02) + 1;
    else if (event.key === "ArrowUp" || event.key === "PageUp") next = Math.ceil(here - 0.02) - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    event.preventDefault();
    scrollToY(stops[Math.min(last, Math.max(0, next))]);
  }

  return (
    <div ref={root} className="depth-scale fixed right-5 z-40" data-idle="false">
      <div ref={track} className="depth-scale__track" role="slider" tabIndex={0}
        aria-label="Page depth" aria-orientation="vertical" aria-controls="surface"
        aria-valuemin={0} aria-valuemax={Math.max(...metres)} aria-valuenow={0} aria-valuetext="0 m"
        onKeyDown={onKeyDown}>
        {depths.map(({ id, label, depth }, index) => (
          <span key={id} className="depth-scale__mark" style={{ top: `${(index / last) * 100}%` }}>
            <span>{label} {formatDepth(depth)}</span>
          </span>
        ))}
        <div ref={indicator} className="depth-scale__indicator">
          <span ref={readout}>0 m</span>
        </div>
      </div>
    </div>
  );
}
