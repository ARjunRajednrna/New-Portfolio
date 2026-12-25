"use client";

import { useEffect, useRef } from "react";
import Lenis from "lenis";

const focusable = 'a[href], button:not([disabled]), input, textarea, [tabindex]:not([tabindex="-1"])';

/** A closing drawer takes this long to slide away, and the pointer, which is
 *  drawn in the water, has to stay above it until then. */
const SLIDE = 600;
let lowering = 0;

/** Shared modal behaviour: Escape, focus trap, scroll lock and focus return. */
export function useDialog<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const panel = useRef<T>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const element = panel.current;
    if (!open || !element) return;
    const previous = document.activeElement as HTMLElement | null;
    const lenis = Lenis.get(document.documentElement);
    const html = document.documentElement;
    lenis?.stop();
    clearTimeout(lowering);
    html.classList.add("is-modal-open", "is-water-raised");
    // The panel leaves visibility:hidden on this frame, so focus on the next.
    const frame = requestAnimationFrame(() => {
      const first = element.querySelector<HTMLElement>("[data-autofocus]") ?? element;
      first.focus({ preventScroll: true });
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = Array.from(element.querySelectorAll<HTMLElement>(focusable));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (!element.contains(current) || (event.shiftKey && (current === first || current === element))) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      html.classList.remove("is-modal-open");
      lowering = window.setTimeout(() => html.classList.remove("is-water-raised"), SLIDE);
      lenis?.start();
      previous?.focus({ preventScroll: true });
    };
  }, [open]);

  return panel;
}
