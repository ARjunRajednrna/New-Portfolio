/**
 * The whirlpool that opens where a bubble has burst, as plain numbers: how far
 * it reaches, how tightly its foam is wound, how deep its eye goes, and the way
 * the diver takes down it. The shader, the diver and the page all read it here.
 *
 * Lengths are window heights, measured from the middle of the window with y up.
 * The funnel's wall goes down as FUNNEL / r, which is steep near the eye and
 * all but level at the edge.
 */
const clamp = (x: number, from: number, to: number) => Math.min(to, Math.max(from, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ramp = (x: number, from: number, to: number) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Seconds from the burst. By COVERED the water hides the whole window, and the
 *  next page can be put in place under it. At FALL the diver goes down the eye
 *  and the camera after him; from DOWN on the next page may open. */
export const COVERED = 1.25;
export const FALL = 2.35;
export const DOWN = 3.0;
/** How long the next page takes to open out of the eye. */
export const OPENS = 1.0;

const FUNNEL = 0.02;
/** How often the diver is carried round, in radians. */
const TURNS = 2 * Math.PI * 2.6;
/** How close to the axis he is when he goes over the edge of the eye. */
const BRINK = 0.045;

export type Whirl = {
  /** Seconds since the bubble burst. */
  age: number;
  /** Seconds since the next page began to open, or -1. */
  opened: number;
  /** Where the bubble was, and how big. */
  from: { x: number; y: number; radius: number };
  /** Where the diver was when it burst. */
  diver: { x: number; y: number };
};

export function whirlAt({ age, opened, from }: Whirl, aspect: number) {
  const far = 0.62 * Math.hypot(1, aspect) + 0.35;
  const wound = ramp(age, 0, 1.7);
  const slide = ramp(age, 0.1, 1.9);
  const eye = [from.x * (1 - slide), from.y * (1 - slide)];
  const funnel = FUNNEL * ramp(age, 0.15, 1.9) + 1e-5;
  // Over the edge the camera drops past the rim, then keeps going at one pace.
  const falling = Math.max(0, age - FALL);
  const height = falling < 0.4 ? 1 - ramp(falling, -0.25, 0.4) * 1 : 0;
  const down = Math.max(0, falling - 0.38);
  const rush = opened > 0 ? opened * opened * 26 : 0;
  return {
    eye,
    /** How far out the water has come. */
    reach: from.radius * 0.9 + (far - from.radius) * (1 - (1 - clamp(age / 1.15, 0, 1)) ** 1.8),
    /** How tightly the foam is wound. It starts out flung straight from the bubble. */
    wind: mix(0.25, 2.7, wound),
    /** How far the whole has turned, and how far its foam has been drawn in. */
    spin: 1.1 * age + 0.62 * age * age,
    drift: 0.25 * age + 0.2 * age * age + rush * 0.4,
    funnel,
    /** The camera above the rim, and below it once it falls. */
    height: down > 0 ? -Math.sqrt(2 * funnel * (down * 15 + rush)) : height,
    tilt: mix(0.8, 1, ramp(age, 1.2, FALL + 0.3)),
    /** How far the hole has opened through which the next page shows. */
    open: opened < 0 ? 0 : 1.35 * Math.hypot(1, aspect) * 0.5 * (opened / OPENS) ** 2.2 + 0.05 * ramp(opened, 0, 0.2),
  };
}

/** Where the diver is: round and round, ever closer and faster, then down. */
export function swirlAt(whirl: Whirl, aspect: number) {
  const { age, diver, from } = whirl;
  const { eye, tilt } = whirlAt(whirl, aspect);
  const start = Math.max(Math.hypot(diver.x - from.x, diver.y - from.y), 0.16);
  const first = Math.atan2(diver.y - from.y, diver.x - from.x);
  const t = clamp(age / FALL, 0, 1);
  // He is caught, thrown out a little by the first pull, and then drawn in.
  const wide = mix(start, Math.max(start, 0.34), ramp(t, 0, 0.4));
  const radius = mix(wide, BRINK, ramp(t, 0.18, 1)) * (1 - 0.8 * ramp(age, FALL, DOWN));
  const angle = first + TURNS * (0.28 * t + 0.72 * t ** 2.3) + 7 * Math.max(0, age - FALL);
  const deep = ramp(t, 0.35, 1);
  return {
    /** How much further out he was, for every radian back along his way. */
    closing: 0.10 + 0.05 * t,
    fresh: ramp(age, 0.1, 0.5) * (1 - ramp(age, FALL - 0.15, FALL + 0.15)),
    x: eye[0] + radius * Math.cos(angle),
    y: eye[1] + radius * tilt * Math.sin(angle) - 0.05 * deep * (1 - ramp(age, FALL, DOWN)),
    angle, radius,
    /** His size, against what he is on the page: near at first, then far down. */
    size: mix(1, 1.8, ramp(age, 0, 0.55)) * mix(1, 0.27, deep) * mix(1, 0.75, ramp(age, FALL, DOWN)),
  };
}
