import { Vector3, Vector4 } from "three";

/**
 * Splash kinematics shared by the CPU and the shaders.
 *
 * Times are slow-motion seconds since impact and lengths are world units. The
 * whole splash obeys one gravity, so the falling drop, the crown and the beads
 * it sheds move as one body of water. The crown opens fast enough to sweep past
 * the diving camera, which is what carries the splash across the whole screen.
 */
export const GRAVITY = 5;
export const FINGERS = 18;

/** The falling drop: released just above the frame, radius when at rest. */
const DROP_HEIGHT = 1.8;
export const DROP_RADIUS = 0.2;

const TAU = Math.PI * 2;
const rimRadius = (t: number) => 0.26 + 5.2 * (1 - Math.exp(-1.45 * t));
const rimHeight = (t: number) => Math.max(0, 4 * t - 0.5 * GRAVITY * t * t);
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
float baseRadius(float t) { return .24 + 2.6*(1.-exp(-1.7*max(t,0.))); }
float rimRadius(float t) { return .26 + 5.2*(1.-exp(-1.45*t)); }
float rimHeight(float t) { return max(0., 4.*t - .5*G*t*t); }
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
    const pinch = 0.16 + 0.2 * random(i);
    const length = 0.28 + 0.36 * random(i + 31);
    const radius = 0.045 + 0.055 * random(i + 57) ** 2;
    const r = rimRadius(pinch) + 0.5 * length;
    const y = 1.03 * rimHeight(pinch) * lobes(angle) + 0.87 * length;
    const out = 0.6 + 4.6 * random(i + 83);
    const up = 1.3 + 1.7 * random(i + 11);
    const flight = (up + Math.sqrt(up * up + 2 * GRAVITY * y)) / GRAVITY;
    const reach = r + out * flight;
    fingers.push(new Vector4(angle, pinch, length, radius));
    flights.push(new Vector4(r, y, out, up));
    hits.push(new Vector3(Math.cos(angle) * reach, Math.sin(angle) * reach, pinch + flight));
  }
  return { fingers, flights, hits };
}

export const BEADS = buildBeads();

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
