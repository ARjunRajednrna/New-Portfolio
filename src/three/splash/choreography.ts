/**
 * Droplet impact choreography.
 *
 * Everything here is plain math: given a point on the splash timeline it
 * returns where every body of water is. The shader only draws that state.
 * Times are in slow motion seconds, `tau` is the time since impact.
 */

export const SPLASH_TIMING = {
  /** Moment the falling drop touches the surface. */
  impactAt: 1.75,
  /**
   * Circular UI window opens through the splash (crown still visible),
   * matching the portfolio-through-water reference.
   */
  windowAt: 2.95,
  windowDuration: 1.7,
  /** Curtain dissolves after the window has framed the site. */
  revealAt: 4.85,
  revealDuration: 1.4,
} as const;

export const SPLASH_TOTAL =
  SPLASH_TIMING.revealAt + SPLASH_TIMING.revealDuration;

/** Shared, mutable clock: GSAP writes it, the render loop reads it. */
export const splashClock = { t: 0, exposure: 0, dolly: 0 };

/**
 * Circular punch-through derived from splashClock.t so the hole stays
 * locked to the droplet timeline (no separate GSAP target to desync).
 * radius is aspect-corrected UV distance from screen centre.
 */
export const splashReveal = {
  radius: 0,
  width: 0.028,
  strength: 0,
  alpha: 1,
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Updates splashReveal from the shared clock. Called every render frame. */
export function syncSplashReveal(time: number) {
  const { windowAt, windowDuration, revealAt, revealDuration } = SPLASH_TIMING;

  const windowT = smoothstep(windowAt, windowAt + windowDuration, time);
  const expandT = smoothstep(revealAt, revealAt + revealDuration, time);
  const fadeT = smoothstep(
    revealAt + 0.2,
    revealAt + revealDuration * 0.85 + 0.2,
    time
  );

  splashReveal.radius = 0.42 * windowT + (1.55 - 0.42) * expandT;
  splashReveal.width = 0.028 + 0.012 * windowT + 0.04 * expandT;
  splashReveal.strength = 1.35 * windowT * (1 - 0.74 * expandT);
  splashReveal.alpha = 1 - fadeT;
}

export const DROP_SLOTS = 6;
export const RIPPLE_SLOTS = 5;

const GRAVITY = 3.5;

const FALLING = { radius: 0.12, impactSpeed: 2.9, accel: 2.0, lead: 1.25 };

const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Centre of the surface: plunges into a crater, rebounds, then settles. */
function craterAmp(tau: number) {
  if (tau <= 0) return 0;
  return -0.36 * Math.exp(-1.7 * tau) * Math.sin(8.5 * tau);
}

function craterRadius(tau: number) {
  return 0.26 + 0.52 * (1 - Math.exp(-3 * Math.max(tau, 0)));
}

/** Height of the rebound jet above the centre of the surface. */
function jetHeight(tau: number) {
  return (
    0.46 *
    smooth(0.36, 0.72, tau) *
    (1 - 0.9 * smooth(0.85, 1.9, tau)) *
    (1 - smooth(1.9, 2.4, tau))
  );
}

const tipHeight = (tau: number) => craterAmp(tau) + jetHeight(tau);

/** Droplets pinched off the tip of the jet, fastest first. */
const REBOUNDS = [
  { launch: 0.55, speed: 2.7, radius: 0.085 },
  { launch: 0.68, speed: 1.9, radius: 0.09 },
  { launch: 0.78, speed: 1.55, radius: 0.055 },
  { launch: 0.95, speed: 0.8, radius: 0.068 },
].map((drop) => {
  const y0 = tipHeight(drop.launch);
  const flight =
    (drop.speed + Math.sqrt(drop.speed ** 2 + 2 * GRAVITY * y0)) / GRAVITY;
  return { ...drop, y0, land: drop.launch + flight };
});

/** Ring trains: the impact itself, then one for every droplet that lands. */
export const RIPPLE_SOURCES: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  ...REBOUNDS.map((drop) => [drop.land, 0.2 + drop.radius * 2.2] as const),
];

export type SplashFrame = {
  tau: number;
  macroAmp: number;
  macroRadius: number;
  macroBound: number;
  /** [y, radius] pairs: falling drop, four rebounds, bead on the jet tip. */
  drops: Float32Array;
  stemTip: number;
  stemBaseRadius: number;
  stemTipRadius: number;
  stemOn: boolean;
  coreTop: number;
  coreActive: boolean;
};

const frame: SplashFrame = {
  tau: 0,
  macroAmp: 0,
  macroRadius: 0.26,
  macroBound: 0,
  drops: new Float32Array(DROP_SLOTS * 2),
  stemTip: 0,
  stemBaseRadius: 0,
  stemTipRadius: 0,
  stemOn: false,
  coreTop: 0,
  coreActive: false,
};

/** Fills and returns a shared frame object (no allocation per frame). */
export function computeSplashFrame(time: number): SplashFrame {
  const tau = time - SPLASH_TIMING.impactAt;
  const drops = frame.drops;
  drops.fill(0);

  frame.tau = tau;
  frame.macroAmp = craterAmp(tau);
  frame.macroRadius = craterRadius(tau);
  frame.macroBound = Math.abs(frame.macroAmp) + 0.004;

  // Slot 0: the drop falling in, then sinking into the crater it makes.
  if (tau < 0) {
    const u = -tau;
    if (u < FALLING.lead) {
      drops[0] =
        FALLING.radius + FALLING.impactSpeed * u - 0.5 * FALLING.accel * u * u;
      drops[1] = FALLING.radius;
    }
  } else if (tau < 0.16) {
    drops[0] = FALLING.radius - FALLING.impactSpeed * tau;
    drops[1] = FALLING.radius * (1 - smooth(0, 0.16, tau));
  }

  // Slots 1-4: rebound droplets swell on the jet tip, fly, fall back, sink.
  REBOUNDS.forEach((drop, i) => {
    const slot = (i + 1) * 2;
    if (tau >= drop.launch - 0.12 && tau < drop.launch) {
      drops[slot] = tipHeight(tau);
      drops[slot + 1] =
        drop.radius * smooth(drop.launch - 0.12, drop.launch, tau);
    } else if (tau >= drop.launch && tau < drop.land + 0.18) {
      const s = tau - drop.launch;
      drops[slot] = Math.max(
        drop.y0 + drop.speed * s - 0.5 * GRAVITY * s * s,
        -0.4
      );
      drops[slot + 1] =
        drop.radius * (1 - smooth(drop.land, drop.land + 0.18, tau));
    }
  });

  // The jet itself, with a bead riding its tip (slot 5).
  const jet = jetHeight(tau);
  const jetScale = smooth(0.01, 0.14, jet);
  frame.stemOn = jet > 0.01;
  frame.stemTip = frame.macroAmp + jet;
  frame.stemBaseRadius = 0.085 * jetScale;
  frame.stemTipRadius = 0.04 * jetScale;
  if (frame.stemOn) {
    drops[10] = frame.stemTip;
    drops[11] = 0.052 * jetScale;
  }

  let top = frame.macroBound;
  let active = frame.stemOn;
  if (frame.stemOn) top = Math.max(top, frame.stemTip);
  for (let i = 0; i < DROP_SLOTS; i++) {
    const radius = drops[i * 2 + 1];
    if (radius > 0.0005) {
      active = true;
      top = Math.max(top, drops[i * 2] + radius);
    }
  }
  frame.coreTop = top + 0.12;
  frame.coreActive = active;

  return frame;
}
