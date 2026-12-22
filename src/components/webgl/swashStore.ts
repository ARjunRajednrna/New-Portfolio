/**
 * Mutable per-frame state shared by the DOM (ScrollTrigger, pointer handlers)
 * and the persistent canvas. Nothing here triggers a React render.
 */
export const swash = {
  /** 0 = sheet below the viewport, 1 = fully drained. */
  progress: 0,
  /** Which boundary the wave belongs to; varies the shape of its crest. */
  seed: 0,
  /** Smoothed, normalised scroll velocity in [-1, 1]. */
  velocity: 0,
  velocityTarget: 0,
  /** True while the depth scale is dragged, so section snapping stays out of the way. */
  holdSnap: false,
};

/** Localised ripples drawn over one hovered preview image. */
export const hoverRipple = {
  element: null as HTMLElement | null,
  x: 0.5,
  y: 0.5,
  strength: 0,
  target: 0,
};

export const isSwashing = () => swash.progress > 0 && swash.progress < 1;
export const isRippling = () =>
  hoverRipple.element !== null && (hoverRipple.target > 0 || hoverRipple.strength > 0.004);
export const needsOverlay = () => isSwashing() || isRippling();

/** Whether the OGL pass is currently attached to the canvas, for telemetry. */
let active = false;
const listeners = new Set<() => void>();
export const oglStatus = {
  get: () => active,
  set(next: boolean) {
    active = next;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
