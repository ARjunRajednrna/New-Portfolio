import { Vector3, Vector4 } from "three";

/**
 * Splash kinematics shared by the CPU and the shaders.
 *
 * Times are slow-motion seconds since impact and lengths are world units. The
 * whole splash obeys one gravity, so the falling drop, the crown, the beads it
 * sheds and the rebound jet all move as one body of water.
 */
export const GRAVITY = 5;
export const FINGERS = 14;

/** The falling drop: released just above the frame, radius when at rest. */
const DROP_HEIGHT = 1.8;
export const DROP_RADIUS = 0.15;

/** Central jet: when it leaves the closed crater, how fast, and when it pinches. */
const JET = { start: 0.8, speed: 3.05, pinch: 1.2, radius: 0.088 };

const TAU = Math.PI * 2;
const rimRadius = (t: number) => 0.26 + 0.95 * (1 - Math.exp(-1.9 * t));
const rimHeight = (t: number) => Math.max(0, 2.5 * t - 0.5 * GRAVITY * t * t);
const lobes = (a: number) => 1 + 0.1 * Math.sin(3 * a + 0.8) + 0.05 * Math.sin(5 * a);
const random = (n: number) => {
  const x = Math.sin(n * 127.1 + 3.7) * 43758.5453;
  return x - Math.floor(x);
};

// The same curves for the vertex shaders. Keep these in step with the above.
export const crownKinematics = /* glsl */ `
const float TAU = 6.2831853;
const float G = ${GRAVITY.toFixed(1)};
const float FINGERS = ${FINGERS.toFixed(1)};
float baseRadius(float t) { return .24 + .56*(1.-exp(-2.6*max(t,0.))); }
float rimRadius(float t) { return .26 + .95*(1.-exp(-1.9*t)); }
float rimHeight(float t) { return max(0., 2.5*t - .5*G*t*t); }
float lobes(float a) { return 1. + .1*sin(3.*a+.8) + .05*sin(5.*a); }
float jitter(float i) { return .22*sin(i*2.4+1.); }
`;

/**
 * Each finger of the crown grows, pinches a bead off its tip and lets it fly.
 * Landing spots are solved here once so the surface ripples where, and when,
 * every bead really comes down.
 */
function buildBeads() {
  /** angle, pinch time, finger length, bead radius */
  const fingers: Vector4[] = [];
  /** radius and height at the pinch, then outward and upward speed */
  const flights: Vector4[] = [];
  /** landing x, landing z, landing time */
  const hits: Vector3[] = [];
  for (let i = 0; i < FINGERS; i++) {
    const angle = ((i + 0.5 + 0.22 * Math.sin(i * 2.4 + 1)) / FINGERS) * TAU;
    const pinch = 0.36 + 0.2 * random(i);
    const length = 0.13 + 0.17 * random(i + 31);
    const radius = 0.026 + 0.026 * random(i + 57) ** 2;
    const r = rimRadius(pinch) + 0.5 * length;
    const y = 1.03 * rimHeight(pinch) * lobes(angle) + 0.87 * length;
    const out = 0.75 + 0.75 * random(i + 83);
    const up = 0.45 + 0.95 * random(i + 11);
    const flight = (up + Math.sqrt(up * up + 2 * GRAVITY * y)) / GRAVITY;
    const reach = r + out * flight;
    fingers.push(new Vector4(angle, pinch, length, radius));
    flights.push(new Vector4(r, y, out, up));
    hits.push(new Vector3(Math.cos(angle) * reach, Math.sin(angle) * reach, pinch + flight));
  }
  // The bead thrown by the central jet comes back down almost on the axis.
  hits.push(new Vector3(0.04, 0.02, JET.start + (2 * JET.speed) / GRAVITY));
  return { fingers, flights, hits };
}

export const BEADS = buildBeads();
export const jetGlsl = /* glsl */ `
const vec4 JET = vec4(${JET.start.toFixed(3)}, ${JET.speed.toFixed(3)}, ${JET.pinch.toFixed(3)}, ${JET.radius.toFixed(3)});
`;

/** Height of the falling drop's centre and how much of it is left above water. */
export function dropState(age: number) {
  const fallTime = Math.sqrt((2 * DROP_HEIGHT) / GRAVITY);
  const entry = GRAVITY * fallTime;
  if (age > 0.16 || age < -fallTime) return { y: 0, radius: 0 };
  if (age > 0) {
    // Water drags on the drop as it opens the crater.
    return { y: DROP_RADIUS - entry * age * (1 - 2.2 * age) * 0.6, radius: DROP_RADIUS };
  }
  // Tall screens can see the release point, so the drop swells into being there.
  const swell = Math.min(1, (age + fallTime) / 0.24);
  return {
    y: DROP_RADIUS - entry * age - 0.5 * GRAVITY * age * age,
    radius: DROP_RADIUS * swell * (2 - swell),
  };
}
