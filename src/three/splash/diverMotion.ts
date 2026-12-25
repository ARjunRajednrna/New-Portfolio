import { MathUtils, Vector3 } from "three";
import { GRAVITY } from "./crown";

/**
 * Everything the diver does before he starts following the pointer.
 *
 * Ages are seconds since the fingertips touch the water, as for the splash. He
 * stands on the ledge, leaps at LEAP, falls under the same gravity as the
 * crown, swims down into the dark, and reaches the light on the bottom at
 * ARRIVAL. At HANDOVER he becomes the visitor's pointer.
 */
export const LEAP = -1.42;
export const TORCH_ON = 1.35;
export const ARRIVAL = 5.45;
export const HANDOVER = 6.1;
/** Model metres to world units. */
export const SCALE = 0.66;

const { degToRad, lerp, smoothstep, clamp } = MathUtils;
const UP = new Vector3(0, 1, 0);
/** Which way over the ground: left to right, a little away from the viewer. */
const ACROSS = new Vector3(0.95, 0, -0.31).normalize();
/** Hips to fingertips with the arms overhead. */
const REACH = 1.2 * SCALE;
const ENTRY_LEAN = -72;

/** A direction in the plane of the dive, by its angle above the horizontal. */
const along = (degrees: number, out: Vector3) => {
  const angle = degToRad(degrees);
  return out.copy(ACROSS).multiplyScalar(Math.cos(angle)).addScaledVector(UP, Math.sin(angle));
};

const TOUCH = along(ENTRY_LEAN, new Vector3()).multiplyScalar(-REACH);
const SPEED = ACROSS.clone().multiplyScalar(1.75).addScaledVector(UP, -5.6);

/* ── Poses ─────────────────────────────────────────────── */

type Turn = readonly [x: number, y: number, z: number];
export type Pose = Record<string, Turn>;

// Degrees from a T-pose, for the left side; the right mirrors it. Bones turn
// about z, then y, then x, so with an arm dropped by z, x swings it.
export const poses = {
  stand: {
    Abdomen: [0, 0, 0], Torso: [-2, 0, 0], Chest: [-2, 0, 0], Neck: [6, 0, 0], Head: [8, 0, 0],
    Shoulder: [0, 0, -6], UpperArm: [3, 0, -70], LowerArm: [-10, 0, -4], Wrist: [0, 0, 0],
    UpperLeg: [-3, 0, 2], LowerLeg: [5, 0, 0], Foot: [0, 0, 0],
  },
  reach: {
    Abdomen: [-3, 0, 0], Torso: [-4, 0, 0], Chest: [-4, 0, 0], Neck: [0, 0, 0], Head: [0, 0, 0],
    Shoulder: [0, 0, 0], UpperArm: [-105, 0, -72], LowerArm: [-6, 0, -4], Wrist: [0, 0, 0],
    UpperLeg: [-3, 0, 2], LowerLeg: [5, 0, 0], Foot: [0, 0, 0],
  },
  crouch: {
    Abdomen: [14, 0, 0], Torso: [10, 0, 0], Chest: [6, 0, 0], Neck: [-14, 0, 0], Head: [-16, 0, 0],
    Shoulder: [0, 0, -6], UpperArm: [58, 0, -66], LowerArm: [-14, 0, 0], Wrist: [0, 0, 0],
    UpperLeg: [-74, 0, 3], LowerLeg: [82, 0, 0], Foot: [0, 0, 0],
  },
  launch: {
    Abdomen: [-4, 0, 0], Torso: [-6, 0, 0], Chest: [-6, 0, 0], Neck: [-6, 0, 0], Head: [-8, 0, 0],
    Shoulder: [0, 0, 6], UpperArm: [-140, 0, -76], LowerArm: [-6, 0, 0], Wrist: [0, 0, 0],
    UpperLeg: [2, 0, 1], LowerLeg: [4, 0, 0], Foot: [60, 0, 0],
  },
  swan: {
    Abdomen: [-6, 0, 0], Torso: [-7, 0, 0], Chest: [-6, 0, 0], Neck: [-12, 0, 0], Head: [-12, 0, 0],
    Shoulder: [0, -6, 12], UpperArm: [0, -14, 34], LowerArm: [0, 0, 6], Wrist: [0, 0, 6],
    UpperLeg: [9, 0, 1], LowerLeg: [7, 0, 0], Foot: [68, 0, 0],
  },
  arrow: {
    Abdomen: [2, 0, 0], Torso: [2, 0, 0], Chest: [0, 0, 0], Neck: [12, 0, 0], Head: [10, 0, 0],
    Shoulder: [0, 0, 32], UpperArm: [0, 0, 73], LowerArm: [0, 0, 2], Wrist: [0, 0, -8],
    UpperLeg: [0, 0, -2], LowerLeg: [0, 0, 0], Foot: [80, 0, 0],
  },
  cruise: {
    Abdomen: [-3, 0, 0], Torso: [-4, 0, 0], Chest: [-3, 0, 0], Neck: [-16, 0, 0], Head: [-16, 0, 0],
    Shoulder: [0, 0, -4], UpperArm: [0, 8, -72], LowerArm: [0, -10, -4], Wrist: [0, 0, 0],
    UpperLeg: [2, 0, 1], LowerLeg: [4, 0, 0], Foot: [76, 0, 0],
  },
  hover: {
    Abdomen: [4, 0, 0], Torso: [2, 0, 0], Chest: [0, 0, 0], Neck: [-4, 0, 0], Head: [-6, 0, 0],
    Shoulder: [0, -6, 2], UpperArm: [-12, -26, -30], LowerArm: [-14, -34, 0], Wrist: [0, 0, 8],
    UpperLeg: [-16, 0, 4], LowerLeg: [26, 0, 0], Foot: [58, 0, 0],
  },
  // Both hands out in front of him, to touch what he has found.
  touch: {
    Abdomen: [-2, 0, 0], Torso: [-4, 0, 0], Chest: [-5, 0, 0], Neck: [-14, 0, 0], Head: [-18, 0, 0],
    Shoulder: [0, 0, 24], UpperArm: [-14, -10, 58], LowerArm: [-12, 0, 10], Wrist: [16, 0, 0],
    UpperLeg: [-6, 0, 2], LowerLeg: [16, 0, 0], Foot: [66, 0, 0],
  },
  // Half way through a stroke: the elbows tucked in under the chest.
  tuck: {
    Abdomen: [-3, 0, 0], Torso: [-4, 0, 0], Chest: [-3, 0, 0], Neck: [-16, 0, 0], Head: [-16, 0, 0],
    Shoulder: [0, 0, -4], UpperArm: [-46, 0, -66], LowerArm: [-96, -30, 0], Wrist: [0, 0, 0],
    UpperLeg: [2, 0, 1], LowerLeg: [4, 0, 0], Foot: [76, 0, 0],
  },
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof poses;

/** How far the head end of the body points above the horizontal, and in what pose. */
const keys: { age: number; pose: PoseName; lean: number; heel: number }[] = [
  { age: LEAP - 0.92, pose: "stand", lean: 90, heel: 0 },
  { age: LEAP - 0.60, pose: "reach", lean: 89, heel: 14 },
  { age: LEAP - 0.26, pose: "crouch", lean: 62, heel: 8 },
  { age: LEAP, pose: "launch", lean: 50, heel: 60 },
  { age: -0.98, pose: "swan", lean: 14, heel: 0 },
  { age: -0.70, pose: "swan", lean: -8, heel: 0 },
  { age: -0.08, pose: "arrow", lean: ENTRY_LEAN, heel: 0 },
  { age: 0.70, pose: "arrow", lean: ENTRY_LEAN, heel: 0 },
  { age: 1.20, pose: "cruise", lean: ENTRY_LEAN, heel: 0 },
  { age: ARRIVAL - 0.75, pose: "cruise", lean: ENTRY_LEAN, heel: 0 },
  { age: ARRIVAL + 0.02, pose: "touch", lean: ENTRY_LEAN, heel: 0 },
  { age: ARRIVAL + 0.22, pose: "touch", lean: ENTRY_LEAN, heel: 0 },
  { age: HANDOVER, pose: "hover", lean: ENTRY_LEAN, heel: 0 },
];

export type Moment = { from: PoseName; to: PoseName; mix: number; lean: number; heel: number };

export function momentAt(age: number): Moment {
  let i = 0;
  while (i < keys.length - 2 && age > keys[i + 1].age) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const u = clamp((age - a.age) / (b.age - a.age), 0, 1);
  // He is still accelerating when his feet leave the rock.
  const mix = b.pose === "launch" ? u * u : u * u * (3 - 2 * u);
  return { from: a.pose, to: b.pose, mix, lean: lerp(a.lean, b.lean, mix), heel: lerp(a.heel, b.heel, mix) };
}

/* ── Feet on the rock ──────────────────────────────────── */

const swing = (degrees: number, y: number, z: number) => {
  const a = degToRad(degrees);
  return [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)] as const;
};

/** From hips to ankles in world units, given the bends of hip and knee. */
function legs(lean: number, hip: number, knee: number, out: Vector3) {
  const [ty, tz] = swing(hip, -0.431, 0.042);
  const [sy, sz] = swing(hip + knee, -0.428, -0.032);
  const up = (0.07 + ty + sy) * SCALE;
  const front = (-0.015 + tz + sz) * SCALE;
  return along(lean, out).multiplyScalar(up).addScaledVector(along(lean - 90, scratch), front);
}
const scratch = new Vector3();
/** Ankles above the ground, flat-footed and on the toes. */
const ankleHeight = (heel: number) => (0.105 + 0.10 * Math.sin(degToRad(heel))) * SCALE;

const bend = (moment: Moment, bone: "UpperLeg" | "LowerLeg") =>
  lerp(poses[moment.from][bone][0], poses[moment.to][bone][0], moment.mix);

const ballistic = (age: number, out: Vector3) =>
  out.copy(TOUCH).addScaledVector(SPEED, age).addScaledVector(UP, -0.5 * GRAVITY * age * age);

/** Where he stands: wherever his feet must be for the leap to reach the splash. */
export const LEDGE = (() => {
  const launch = poses.launch;
  const at = ballistic(LEAP, new Vector3())
    .add(legs(50, launch.UpperLeg[0], launch.LowerLeg[0], new Vector3()));
  at.y -= ankleHeight(60);
  return at;
})();

/** Keeps the soles level on the rock however the legs are bent. */
export const soleTurn = (moment: Moment) =>
  moment.heel - (90 - moment.lean) - bend(moment, "UpperLeg") - bend(moment, "LowerLeg");

/* ── The swim ──────────────────────────────────────────── */

/** Straight down at first, then on and on, away from the camera and the day. The
 *  last keys lie beside the light, see aimSwim. */
const swim: { age: number; at: Vector3; back: Vector3 }[] = [
  { age: 0, at: TOUCH, back: ACROSS.clone() },
  { age: 0.2, at: new Vector3(0.06, -0.3, -0.04), back: new Vector3(0.9, 0.3, 0.1) },
  { age: 0.45, at: new Vector3(0.18, -1.0, -0.6), back: new Vector3(0.6, 0.7, 0.2) },
  { age: 0.8, at: new Vector3(0.26, -1.95, -1.5), back: new Vector3(0.3, 0.8, 0.5) },
  { age: 1.2, at: new Vector3(0.24, -3.4, -2.55), back: new Vector3(0.1, 0.7, 0.7) },
  { age: 1.8, at: new Vector3(0.1, -6.3, -4.5), back: new Vector3(-0.25, 0.6, 0.75) },
  { age: 2.6, at: new Vector3(0.16, -10.7, -7.5), back: new Vector3(0.2, 0.6, 0.75) },
  { age: 3.4, at: new Vector3(0.05, -15.1, -10.8), back: new Vector3(-0.1, 0.65, 0.75) },
  { age: 4.2, at: new Vector3(), back: new Vector3(0, 0.8, 0.6) },
  { age: 4.85, at: new Vector3(), back: new Vector3(-0.1, 1, 0.3) },
  { age: ARRIVAL, at: new Vector3(), back: new Vector3(-0.2, 1, 0.25) },
  { age: HANDOVER + 0.6, at: new Vector3(), back: new Vector3(-0.2, 1, 0.25) },
];
const speeds = swim.map(() => new Vector3());

/** The wake, sampled for the bubbles that stream off him. */
export const TRAIL_STEP = 0.1;
export const TRAIL = Array.from({ length: 56 }, () => new Vector3());

/** Leads his way to a spot beside the light, which hangs where the page has its
 *  globe, and that differs from window to window. He comes in from so far to the
 *  left of it, and so far above. */
export function aimSwim(goal: Vector3, across: number, up: number) {
  const from = swim.length - 4;
  const start = swim[from - 1].at;
  swim[from].at.lerpVectors(start, goal, 0.62).add(new Vector3(-0.3 * across, 0.35, 0.6));
  swim[from + 1].at.copy(goal).add(new Vector3(-across, up, 0.45));
  swim[from + 2].at.copy(goal);
  swim[from + 3].at.copy(goal).add(new Vector3(0.12, 0.02, -0.02));
  // Smooth through unevenly spaced keys, leaving the air at the speed of the fall.
  swim.forEach((key, i) => {
    if (i === 0) {
      speeds[i].copy(SPEED);
      return;
    }
    const a = swim[i - 1];
    const b = swim[Math.min(i + 1, swim.length - 1)];
    speeds[i].copy(b.at).sub(a.at).divideScalar(b.age - a.age);
  });
  speeds[from + 2].multiplyScalar(0.25);
  TRAIL.forEach((at, i) => hipsAt(i * TRAIL_STEP, at));
}

function segment(age: number) {
  let i = 0;
  while (i < swim.length - 2 && age > swim[i + 1].age) i++;
  const length = swim[i + 1].age - swim[i].age;
  return { i, length, u: clamp((age - swim[i].age) / length, 0, 1) };
}

/** Where the hips are at any age: on the ledge, in the air, or swimming. */
export function hipsAt(age: number, out: Vector3) {
  if (age <= LEAP) {
    const moment = momentAt(age);
    legs(moment.lean, bend(moment, "UpperLeg"), bend(moment, "LowerLeg"), out);
    out.negate().add(LEDGE);
    out.y += ankleHeight(moment.heel);
    return out;
  }
  if (age <= 0) return ballistic(age, out);
  const { i, length, u } = segment(age);
  const v = 1 - u;
  return out.set(0, 0, 0)
    .addScaledVector(swim[i].at, v * v * (1 + 2 * u))
    .addScaledVector(speeds[i], v * v * u * length)
    .addScaledVector(swim[i + 1].at, u * u * (3 - 2 * u))
    .addScaledVector(speeds[i + 1], -u * u * v * length);
}

aimSwim(new Vector3(0.9, -22.4, -18.6), 1.15, 0.42);

const before = new Vector3();
const after = new Vector3();
/** Head and chest directions at any age. */
export function facingAt(age: number, lean: number, head: Vector3, chest: Vector3) {
  along(lean, head);
  along(lean + 90, chest).negate();
  if (age <= 0) return;
  hipsAt(age + 0.03, after).sub(hipsAt(age - 0.03, before)).normalize();
  head.lerp(after, smoothstep(age, 0, 0.35)).normalize();
  const { i, u } = segment(age);
  chest.copy(swim[i].back).lerp(swim[i + 1].back, u * u * (3 - 2 * u)).negate();
}
