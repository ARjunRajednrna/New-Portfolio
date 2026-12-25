/**
 * The set of waves that carries the page from one section to the next, and the
 * line the diver surfs on the first of them.
 *
 * It is one tall wave with a peak that runs along it, then a middling one, then
 * a small one. Scrolling down, they rise from the bottom edge and climb the
 * screen; scrolling up, they come in from the top edge and roll down it. Either
 * way up is up: a crest is above its foot, and a wave lower on the screen is
 * nearer and hides the ones behind it.
 *
 * The big wave exists three times: the shader paints it, the DOM is cut along
 * it, and the diver rides it. All three read these definitions.
 *
 * Units are viewport heights with y up from the bottom edge, and x is centred.
 * u runs from 0 to 1 over one passage.
 */

/** Seconds one passage takes when nobody hurries it. */
export const PASSAGE = 4.8;

/** From crest to crest where the smaller waves are in front of the big one, and
 *  what shows of them where they follow behind it. */
const GAPS = [0.52, 0.27] as const;
const BEHIND = [0.15, 0.08] as const;
/** From the foot of the big wave to its crest, away from the peak. */
const FACE = { rising: 0.56, falling: 0.5 } as const;
/** The water behind the last crest, thinning until the new section shows. */
export const TAIL = 0.3;
/** The page changes this far below the big crest, inside solid water. */
const SEAM = 0.2;
/** Points of the line the board leaves on the water. */
export const TRACK = 10;

type Key = readonly [u: number, value: number];

/** Smooth through its keys, and never past them. */
function curve(keys: readonly Key[]) {
  const slopes = keys.map((_, i) => {
    if (i === 0 || i === keys.length - 1) return 0;
    const a = (keys[i][1] - keys[i - 1][1]) / (keys[i][0] - keys[i - 1][0]);
    const b = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (u: number) => {
    const last = keys.length - 1;
    if (u <= keys[0][0]) return keys[0][1];
    if (u >= keys[last][0]) return keys[last][1];
    let i = 0;
    while (u > keys[i + 1][0]) i++;
    const span = keys[i + 1][0] - keys[i][0];
    const t = (u - keys[i][0]) / span;
    const w = 1 - t;
    return w * w * (1 + 2 * t) * keys[i][1] + w * w * t * span * slopes[i]
      + t * t * (3 - 2 * t) * keys[i + 1][1] - t * t * w * span * slopes[i + 1];
  };
}

/** How far the front of the set has come. It comes in quickly, stands up in the
 *  middle of the screen while it is ridden, and runs out. */
const lead = {
  rising: curve([[0, -0.13], [0.14, 0.24], [0.26, 0.47], [0.74, 0.8], [0.84, 1.14], [1, 2.4]]),
  falling: curve([[0, -0.13], [0.14, 0.36], [0.26, 0.66], [0.74, 0.96], [0.84, 1.24], [1, 2.34]]),
} as const;
/** The wave stands up as it comes in. */
const rise = curve([[0, 0.02], [0.14, 0.2], [0.26, 0.34], [0.6, 0.3], [0.9, 0.12], [1, 0.08]]);

/* ── The crests ────────────────────────────────────────── */

/** frequency, height, travel over a passage, phase from one set to the next. */
type Swell = readonly [frequency: number, height: number, travel: number, phase: number];
const SWELLS: readonly (readonly Swell[])[] = [
  [[1.55, 0.034, 3.4, 1.9], [3.35, 0.026, -5.2, 4.1], [7.1, 0.012, 9, 2.7]],
  [[2.3, 0.046, 3.1, 2.9], [5.3, 0.02, -6, 1.3], [9.7, 0.008, 7, 3.1]],
  [[2.9, 0.03, -3.6, 5.2], [6.7, 0.014, 5.1, 2.2], [12.1, 0.006, -7, 1.1]],
];
/** Each wave has a peak of its own: how high beside the big one, where from the
 *  big one, and how steeply it falls off behind and ahead. */
const PEAKS = [
  { high: 1, at: 0, back: 0.55, front: 0.72 },
  { high: 0.36, at: 0.72, back: 0.5, front: 0.6 },
  { high: 0.2, at: 0.1, back: 0.4, front: 0.5 },
] as const;

export type Lineup = {
  u: number;
  fromTop: boolean;
  /** How far the set has come from the edge it came in by. */
  lead: number;
  /** Where the crest is breaking: broken water behind, a clean face ahead. */
  peel: number;
  /** Where the peak is, and how far it stands above the rest of the crest. */
  peak: number;
  rise: number;
  crests: [number, number, number];
  /** The foot of the big wave. */
  foot: number;
};

/** What wave i adds to its crest at x. */
export function crestLine(i: number, x: number, { u, peak, rise: high }: Lineup, seed: number) {
  const { at, back, front, high: share } = PEAKS[i];
  const from = x - peak - at;
  let y = high * share * Math.exp(-((from / (from < 0 ? back : front)) ** 2));
  for (const [frequency, height, travel, phase] of SWELLS[i]) {
    y += height * Math.sin(x * frequency + u * travel + seed * phase + 0.6 + i * 2.4);
  }
  return y;
}

const f = (value: number) => value.toFixed(4);
export const crestGlsl = /* glsl */ `
vec3 crestLines(float x) {
  vec3 from = x - uPeak.x - vec3(${PEAKS.map(({ at }) => f(at)).join()});
  from /= mix(vec3(${PEAKS.map(({ front }) => f(front)).join()}), vec3(${PEAKS.map(({ back }) => f(back)).join()}), vec3(lessThan(from, vec3(0.))));
  vec3 y = uCrests + uPeak.y * vec3(${PEAKS.map(({ high }) => f(high)).join()}) * exp(-from*from);
${SWELLS.flatMap((swells, i) => swells.map(([frequency, height, travel, phase]) =>
  `  y.${"xyz"[i]} += ${f(height)} * sin(x*${f(frequency)} + uU*${f(travel)} + uSeed*${f(phase)} + ${f(0.6 + i * 2.4)});`)).join("\n")}
  return y;
}`;

/* ── The ride ──────────────────────────────────────────── */

/** Across the screen in half-widths, and up the face from 0 at the foot to 1 at
 *  the lip. He climbs the wave, to the very top where there is room for it on
 *  the screen, drops in, turns off the bottom, off the lip and back, and goes up
 *  once more. There it goes wrong: his board digs in half way up, or shoots out
 *  over the lip. */
const across = curve([[0, -0.9], [0.1, -0.82], [0.23, -0.6], [0.39, -0.24], [0.51, 0.02], [0.6, 0.1], [0.7, 0.3], [0.76, 0.4], [1, 0.5]]);
const RIDES = {
  rising: curve([[0, 0.1], [0.1, 0.24], [0.225, 1], [0.262, 0.99], [0.39, 0.17], [0.51, 0.95], [0.6, 0.36], [0.69, 0.66], [0.75, 0.6], [1, 0.6]]),
  falling: curve([[0, 0], [0.1, 0.08], [0.24, 0.6], [0.268, 0.6], [0.39, 0.17], [0.51, 0.84], [0.6, 0.3], [0.71, 0.92], [0.75, 1.03], [1, 1.03]]),
} as const;
/** He is on the board from here, on his feet from here, loses his balance here,
 *  and is thrown off here. */
export const BOARD = 0.115;
export const STAND = 0.21;
export const WOBBLE = 0.64;
export const FALL = 0.75;

export function lineupAt(u: number, fromTop: boolean, aspect: number): Lineup {
  const way = fromTop ? "falling" : "rising";
  const front = lead[way](u);
  const half = aspect / 2;
  const room = Math.min(1, half / 0.75);
  const at = across(u) * half;
  // On a narrow window the peak would fill it, so it is kept lower.
  const high = rise(u) * (0.6 + 0.4 * room) * (fromTop ? 0.85 : 1);
  const own = { u, fromTop, lead: front, peel: at - 0.24 * room, peak: at - 0.3 * room, rise: high };
  if (fromTop) {
    const foot = 1 - front;
    const crest = foot + FACE[way];
    return { ...own, foot, crests: [crest, crest + BEHIND[0], crest + BEHIND[0] + BEHIND[1]] };
  }
  return { ...own, foot: front - FACE[way], crests: [front, front - GAPS[0], front - GAPS[0] - GAPS[1]] };
}

/** The height at which one section is swapped for the other. */
export const seamAt = (x: number, lineup: Lineup, seed: number) =>
  lineup.crests[0] + crestLine(0, x, lineup, seed) - SEAM;

/** Where the board is at u: across, up the screen, up from the foot of the wave,
 *  and h, how much of the way to the lip that is. */
export function rideAt(u: number, lineup: Lineup, aspect: number, seed: number) {
  const x = (across(u) * aspect) / 2;
  const h = RIDES[lineup.fromTop ? "falling" : "rising"](u);
  const top = lineup.crests[0] + crestLine(0, x, lineup, seed);
  const up = (top - lineup.foot) * h;
  return { x, y: lineup.foot + up, up, h };
}
