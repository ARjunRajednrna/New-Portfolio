import type { Whirl } from "./whirlShape";

/**
 * Mutable per-frame state shared by the project bubbles, the persistent canvas
 * and the diver, like swashStore.ts. Places and sizes are window heights from
 * the middle of the window, with y up.
 */
export const swimmer = {
  /** True while there is a diver at all, and where the top of his head is. */
  here: false,
  x: 0,
  y: 0,
  /** The way his head points, and where his hips are. */
  toX: 0,
  toY: 1,
  hipX: 0,
  hipY: 0,
  /** How hard he swims, 0 to 1. */
  effort: 0,
};

/** The bubble he is reaching for. */
export const grasp = {
  on: false,
  /** Counts them. */
  count: 0,
  x: 0,
  y: 0,
  radius: 0.1,
  /** How far his hands have pressed it in, 0 to 1. At 1 it bursts. */
  press: 0,
};

/** The whirlpool that opens where it was. See whirlShape.ts. */
export const whirl: Whirl & { on: boolean; count: number } = {
  on: false,
  count: 0,
  age: 0,
  opened: -1,
  from: { x: 0, y: 0, radius: 0.1 },
  diver: { x: 0, y: 0 },
};
