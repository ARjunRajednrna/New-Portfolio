import { TRACK } from "./waveShape";
import { whirl } from "./whirlStore";

/**
 * Mutable per-frame state shared by the DOM (scrolling, pointer handlers), the
 * persistent canvas and the diver. Nothing here triggers a React render.
 */
export const swash = {
  /** A set of waves is carrying the page to another section. */
  on: false,
  /** Counts them. */
  set: 0,
  /** The diver is still falling, or finding his way back. */
  tumbling: false,
  /** How much of that has played, 0 to 1. See waveShape.ts. */
  u: 0,
  /** How much plays in a second; negative while the waves draw back. */
  rate: 0,
  /** Scrolling up: the waves come in from the top edge. */
  fromTop: false,
  /** -1 when the whole picture is turned left to right. */
  flip: 1,
  /** Varies the shape of the crests from one set to the next. */
  seed: 0,
  /** Where the board has just been: across, up from the foot of the big wave,
   *  and how fresh its mark is. */
  track: Array.from({ length: TRACK }, () => [0, -9, 0]),
  /** The board itself: across, up, which way it points, how hard it cuts in. */
  board: [0, -9, 0, 0],
  /** True while the depth scale is dragged: the page then simply scrolls by. */
  held: false,
  /** Takes the visitor to a scroll position, on a set of waves if that is in
   *  another section. Null while there are none. */
  travel: null as ((y: number, arrived?: () => void) => void) | null,
};

/** Localised ripples drawn over one hovered preview image. */
export const hoverRipple = {
  element: null as HTMLElement | null,
  x: 0.5,
  y: 0.5,
  strength: 0,
  target: 0,
};

export const isRippling = () =>
  hoverRipple.element !== null && (hoverRipple.target > 0 || hoverRipple.strength > 0.004);
export const needsOverlay = () => swash.on || whirl.on || isRippling();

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
