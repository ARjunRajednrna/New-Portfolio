import {
  BufferAttribute,
  BufferGeometry,
  Euler,
  MathUtils,
  Matrix4,
  Quaternion,
  Vector2,
  Vector3,
  type Object3D,
} from "three";
import { swash } from "@/components/webgl/swashStore";
import {
  BOARD, FALL, STAND, TRACK, WOBBLE, crestLine, lineupAt, rideAt,
} from "@/components/webgl/waveShape";

/**
 * How the diver rides the big wave that carries the page to its next section.
 *
 * He paddles up it on his board, gets to his feet at the top, drops in and
 * carves along it. In the end he loses his balance, is thrown off and falls
 * into the water of the new section.
 *
 * waveShape.ts says where on the wave the board is. From how that point moves
 * over the water this works out how the board lies, how he leans, and how much
 * water he throws up. His arms and back follow set stances; his legs are bent
 * so that his feet stay on the board. The fall is left to gravity. Everything
 * is in lens space: x to the right, y up, z toward the viewer.
 */
const { clamp, degToRad, lerp, smoothstep } = MathUtils;

/** Window heights to a metre: he is about a fourth as tall as the wave. */
const METRE = 0.118;
/** How much of the passage it takes to get onto the board, and to stand up. */
const CLIMB = 0.05;
const POP_UP = 0.055;
const DROPS = 700;
/** The fall, in window heights: gravity, and how he comes off the board. */
const GRAVITY = 1.7;
const THROWN = {
  /** The nose digs in and he goes over it, down past the smaller waves. */
  rising: { x: 0.34, y: 0.34, spin: 5.2, drop: 0.36, above: 0.24, below: 0.46 },
  /** He shoots out over the lip and comes down behind the wave. */
  falling: { x: 0.24, y: 0.62, spin: -5.6, drop: 0.14, above: 0.36, below: 0.62 },
} as const;
/** Seconds under water before he has himself in hand again. */
const DAZED = 0.5;

/* ── The board ─────────────────────────────────────────── */

const LENGTH = 1.95;
/** Half its width from tail to nose. */
const OUTLINE = [
  [0, 0], [0.001, 0.1], [0.06, 0.165], [0.2, 0.225], [0.42, 0.258], [0.62, 0.238],
  [0.78, 0.182], [0.9, 0.108], [0.97, 0.048], [1, 0.003],
] as const;
const DECK = 0.066;

function halfWidth(t: number) {
  let i = 0;
  while (i < OUTLINE.length - 2 && t > OUTLINE[i + 1][0]) i++;
  const [from, a] = OUTLINE[i];
  const [to, b] = OUTLINE[i + 1];
  return lerp(a, b, (t - from) / (to - from));
}
const rocker = (t: number) =>
  0.13 * Math.max(0, (t - 0.5) / 0.5) ** 2.4 + 0.035 * Math.max(0, (0.25 - t) / 0.25) ** 1.6;

const CREAM = [0.78, 0.74, 0.64, 0.7];
const MINT = [0.05, 0.62, 0.5, 0.7];
const YELLOW = [1, 0.55, 0.04, 0.7];

/** A shortboard with its nose along +x and its deck up, in metres. */
export function boardGeometry() {
  const rings = 32;
  const around = 16;
  const at: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i === 0 ? 0 : 0.001 + ((i - 1) / (rings - 1)) * 0.999;
    const wide = halfWidth(t);
    const thick = DECK * Math.sqrt(Math.sin(Math.PI * clamp(t * 0.93 + 0.045, 0, 1)));
    for (let k = 0; k < around; k++) {
      const angle = (k / around) * Math.PI * 2;
      const up = Math.sin(angle);
      const z = wide * Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.7;
      at.push((t - 0.5) * LENGTH, rocker(t) + thick * (0.5 + 0.5 * up), z);
      const stripe = t > 0.74 && t < 0.8 ? YELLOW : t >= 0.8 ? MINT : Math.abs(z) < 0.045 ? MINT : CREAM;
      color.push(...(up < -0.2 ? (t > 0.62 ? CREAM : MINT) : stripe));
      if (i === rings) continue;
      const a = i * around + k;
      const b = i * around + ((k + 1) % around);
      index.push(a, b, a + around, b, b + around, a + around);
    }
  }
  // Three fins under the tail.
  for (const [x, z] of [[-0.86, 0], [-0.7, 0.14], [-0.7, -0.14]]) {
    const first = at.length / 3;
    at.push(x, 0.02, z, x + 0.13, 0.01, z, x - 0.05, -0.12, z);
    for (let i = 0; i < 3; i++) color.push(...YELLOW);
    index.push(first, first + 1, first + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(color), 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/* ── Stances ───────────────────────────────────────────── */

type Turn = readonly [x: number, y: number, z: number];
type Stance = Record<string, Turn>;

// Degrees from a T-pose, as in diverMotion.ts, but his arms do different things.
// Written for riding toward his left; the other way round is the mirror image.
const stances = {
  /** Running along the wall, knees soft, arms out for balance. */
  trim: {
    Abdomen: [16, 8, 0], Torso: [13, 10, 0], Chest: [8, 10, 0], Neck: [-10, 20, 0], Head: [-16, 24, 0],
    FrontShoulder: [0, -6, 4], FrontUpperArm: [0, -14, 2], FrontLowerArm: [0, -22, 10], FrontWrist: [0, 0, 8],
    BackShoulder: [0, 4, 6], BackUpperArm: [0, 6, 14], BackLowerArm: [0, -34, 16], BackWrist: [0, 0, -10],
  },
  /** Dropping in: low, his weight back, one arm pointing the way down. */
  drop: {
    Abdomen: [24, 10, -4], Torso: [18, 12, -4], Chest: [8, 12, 0], Neck: [-14, 22, 0], Head: [-22, 26, 0],
    FrontShoulder: [0, -8, -4], FrontUpperArm: [0, -26, -26], FrontLowerArm: [0, -12, 4], FrontWrist: [0, 0, 10],
    BackShoulder: [0, 4, 14], BackUpperArm: [0, 14, 42], BackLowerArm: [0, -44, 20], BackWrist: [0, 0, -14],
  },
  /** At the bottom, folded over his front knee with a hand in the water. */
  dig: {
    Abdomen: [30, 12, 0], Torso: [20, 14, 0], Chest: [10, 12, 0], Neck: [-20, 22, 0], Head: [-28, 24, 0],
    FrontShoulder: [0, -8, 10], FrontUpperArm: [0, -30, 24], FrontLowerArm: [0, -26, 14], FrontWrist: [0, 0, 6],
    BackShoulder: [0, 0, -4], BackUpperArm: [0, -6, -42], BackLowerArm: [0, -16, -6], BackWrist: [0, 0, 6],
  },
  /** Off the top: he looks back down, and his arms swing round first. */
  snap: {
    Abdomen: [10, -8, 0], Torso: [10, -10, 0], Chest: [6, -10, 0], Neck: [-6, 6, 0], Head: [-6, 18, 0],
    FrontShoulder: [0, -10, 8], FrontUpperArm: [0, -52, 12], FrontLowerArm: [0, -30, 8], FrontWrist: [0, 0, 6],
    BackShoulder: [0, 0, 12], BackUpperArm: [0, -10, 44], BackLowerArm: [0, -26, 22], BackWrist: [0, 0, -8],
  },
} satisfies Record<string, Stance>;
type StanceName = keyof typeof stances;

/** Lying on the board, chest up, looking where he is going. */
const prone: Stance = {
  Abdomen: [-7, 0, 0], Torso: [-11, 0, 0], Chest: [-13, 0, 0], Neck: [-18, 0, 0], Head: [-22, 0, 0],
  UpperLeg: [3, 0, 1], LowerLeg: [7, 0, 0], Foot: [70, 0, 0],
};
/** One stroke of an arm: ahead, down into the water, back along him, and out
 *  over it to the front again. */
const STROKE: readonly { at: number; upper: Turn; lower: Turn }[] = [
  { at: 0, upper: [-160, 0, -74], lower: [-8, 0, 0] },
  { at: 0.24, upper: [-96, 0, -72], lower: [-24, 0, 0] },
  { at: 0.52, upper: [-8, 0, -72], lower: [-6, 0, 0] },
  { at: 0.76, upper: [-60, 34, -22], lower: [0, -52, 0] },
  { at: 1, upper: [-160, 0, -74], lower: [-8, 0, 0] },
];
/** Both hands on the deck, pushing himself up. */
const PUSH: { upper: Turn; lower: Turn } = { upper: [-74, 0, -66], lower: [-34, 0, 0] };

const turnOf = ([x, y, z]: Turn, mirror = 1) =>
  new Quaternion().setFromEuler(new Euler(degToRad(x), degToRad(y * mirror), degToRad(z * mirror)));

export type Limb = { bone: Object3D; name: string; side: number };

/* ── Legs ──────────────────────────────────────────────── */

// The model's own legs, in metres: hip joint, thigh and shin.
const HIP = new Vector3(0.121, 0.07, -0.015);
const THIGH = new Vector3(0, -0.431, 0.042);
const SHIN = new Vector3(0, -0.428, -0.032);
const ANKLE = 0.1;
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

/** The turn that takes one pair of upright directions to another. */
const basis = new Matrix4();
const third = new Vector3();
function facing(first: Vector3, second: Vector3, out: Quaternion) {
  return out.setFromRotationMatrix(basis.makeBasis(first, second, third.crossVectors(first, second)));
}
const restThigh = facing(X, THIGH.clone().normalize(), new Quaternion()).invert();
const restShin = facing(X, SHIN.clone().normalize(), new Quaternion()).invert();

const reach = new Vector3();
const knee = new Vector3();
const hinge = new Vector3();
const joint = new Vector3();
/** Bends one leg so that its ankle is where it should be. All in his own space. */
function bendLeg(side: number, ankle: Vector3, pole: Vector3, thigh: Quaternion, shin: Quaternion) {
  joint.set(HIP.x * side, HIP.y, HIP.z);
  reach.copy(ankle).sub(joint);
  const a = THIGH.length();
  const b = SHIN.length();
  const far = clamp(reach.length(), 0.25, (a + b) * 0.995);
  reach.normalize();
  pole.addScaledVector(reach, -pole.dot(reach)).normalize();
  const cos = clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1);
  knee.copy(reach).multiplyScalar(a * cos).addScaledVector(pole, a * Math.sqrt(1 - cos * cos));
  reach.multiplyScalar(far).sub(knee).normalize();
  hinge.crossVectors(pole, knee).normalize();
  facing(hinge, knee.normalize(), thigh).multiply(restThigh);
  facing(hinge, reach, shin).multiply(restShin);
}

/* ── The ride ──────────────────────────────────────────── */

/** Where he is and how he is turned, with everything he needs to leave again. */
export type Ride = {
  /** 0 while he swims, 1 while the wave has him. */
  weight: number;
  /** 1 in the open air, 0 under water. */
  air: number;
  /** Hips, head and chest, and lens units to a metre. */
  place: Vector3;
  head: Vector3;
  chest: Vector3;
  metre: number;
  /** The board itself, and whether there is one. */
  board: Matrix4;
  afloat: boolean;
  /** Where the top of his head goes to get on, and how fast it moves, in
   *  half-heights of the window. */
  want: Vector2;
  speed: Vector2;
  /** True while he is not on the wave: before it has come far enough, and once
   *  he is off it again. */
  over: boolean;
  /** He has left it by falling, rather than by diving off. */
  fell: boolean;
  /** Between these heights, from the bottom edge, the smaller waves hide him. */
  hidden: Vector2;
};

/** plunge is told where he hits the water, in lens space. */
export function createSurf(limbs: Limb[], plunge: (at: Vector3) => void) {
  const ride: Ride = {
    weight: 0, air: 1, place: new Vector3(), head: new Vector3(0, 1, 0), chest: new Vector3(0, 0, 1), metre: 1,
    board: new Matrix4(), afloat: false, want: new Vector2(), speed: new Vector2(),
    over: true, fell: false, hidden: new Vector2(-1, -1),
  };
  /** Droplets: place and life, held in lens space, and how they move. */
  const drops = new Float32Array(DROPS * 4);
  const flying = new Float32Array(DROPS * 3);
  let nextDrop = 0;
  let due = 0;
  const trail = Array.from({ length: TRACK }, () => ({ x: 0, up: -9, age: 9 }));
  let trailDue = 0;
  let turning = 0;
  let standing = 0;
  let set = 0;
  let furthest = 0;
  const fall = {
    on: false, time: 0, wet: -1, level: 0,
    at: new Vector3(), speed: new Vector3(), spin: new Vector3(), turn: new Quaternion(),
  };

  const turns = new Map<Object3D, Record<StanceName, [Quaternion, Quaternion]>>();
  const lying = new Map<Object3D, Quaternion>();
  const arms = new Map<Object3D, { stroke: Quaternion[]; push: Quaternion }>();
  for (const { bone, name, side } of limbs) {
    if (name in stances.trim || `Front${name}` in stances.trim) {
      const own = {} as Record<StanceName, [Quaternion, Quaternion]>;
      for (const stance of Object.keys(stances) as StanceName[]) {
        const pose: Stance = stances[stance];
        own[stance] = [1, -1].map((toward) => {
          const arm = pose[(side === toward ? "Front" : "Back") + name];
          return turnOf(arm ?? pose[name] ?? [0, 0, 0], arm ? side : toward);
        }) as [Quaternion, Quaternion];
      }
      turns.set(bone, own);
    }
    if (name in prone) lying.set(bone, turnOf(prone[name], side));
    if (name === "UpperArm" || name === "LowerArm") {
      const part = name === "UpperArm" ? "upper" : "lower";
      arms.set(bone, { stroke: STROKE.map((key) => turnOf(key[part], side)), push: turnOf(PUSH[part], side) });
    }
  }

  const along = new Vector3();
  const deck = new Vector3();
  const middle = new Vector3();
  const up = new Vector3();
  const left = new Vector3();
  const toes = new Vector3();
  const point = new Vector3();
  const pole = new Vector3();
  const flat = new Vector3();
  const proneAt = new Vector3();
  const legs = new Map<string, Quaternion>();
  for (const name of ["UpperLeg", "LowerLeg", "Foot"]) {
    for (const side of [1, -1]) legs.set(name + side, new Quaternion());
  }
  const sole = new Quaternion();
  const wanted = new Quaternion();
  const inverse = new Quaternion();
  const round = new Quaternion();
  const bends = new Euler();
  /** How hard he turns off the bottom, off the top, how steeply he goes down,
   *  and how much of his balance is gone. */
  let dig = 0;
  let snap = 0;
  let drop = 0;
  let wobble = 0;

  /** A lens-space direction as his own body sees it. */
  const own = (v: Vector3) => v.set(v.dot(left), v.dot(ride.head), v.dot(ride.chest));

  /** Water off the board: from its tail, or from all around a point. */
  function throwUp(count: number, speed: number, out: Vector3, dt: number, from?: Vector3) {
    due = Math.min(from ? 200 : 40, due + count * dt);
    const { metre } = ride;
    for (; due >= 1; due--) {
      const o = nextDrop * 4;
      const v = nextDrop * 3;
      const back = Math.random();
      if (from) point.copy(from).addScaledVector(X, 0.9 * metre * (back - 0.5));
      else point.copy(middle).addScaledVector(along, (-0.15 - 0.75 * back) * metre).addScaledVector(deck, 0.03 * metre);
      const hard = speed * (0.35 + 0.9 * Math.random() ** 1.5) * metre;
      drops[o] = point.x + 0.06 * metre * (Math.random() - 0.5);
      drops[o + 1] = point.y + 0.06 * metre * (Math.random() - 0.5);
      drops[o + 2] = point.z + 0.1 * metre;
      drops[o + 3] = 0.65 + 0.35 * Math.random();
      if (from) {
        // Thrown up and out like the walls of a crater.
        flying[v] = (back - 0.5) * hard * 1.5 + (Math.random() - 0.5) * hard * 0.3;
        flying[v + 1] = hard * (1.15 - 1.2 * Math.abs(back - 0.5));
      } else {
        flying[v] = out.x * hard - along.x * hard * 0.35 + (Math.random() - 0.5) * hard * 0.7;
        flying[v + 1] = out.y * hard + (Math.random() - 0.35) * hard * 0.7;
      }
      flying[v + 2] = 0;
      nextDrop = (nextDrop + 1) % DROPS;
    }
  }

  function throwOff(high: number, wide: number, flip: number, fromTop: boolean) {
    const way = THROWN[fromTop ? "falling" : "rising"];
    Object.assign(fall, { on: true, time: 0, wet: -1 });
    fall.at.copy(ride.place);
    // Not so far that a narrow window would lose him.
    fall.speed.set(way.x * flip * Math.min(1, wide * 0.55), way.y, 0).multiplyScalar(high);
    // Over the nose, or over backwards, and never quite straight.
    fall.spin.set(1.5, 1.1 * flip, -way.spin * flip);
    left.crossVectors(ride.head, ride.chest);
    fall.turn.setFromRotationMatrix(basis.makeBasis(left, ride.head, ride.chest));
    const y = fall.at.y / high + 0.5;
    fall.level = (clamp(y - way.drop, way.above, way.below) - 0.5) * high;
    ride.fell = true;
  }

  /** Gravity, and then the water, has him. */
  function tumble(dt: number, high: number) {
    fall.time += dt;
    if (fall.wet < 0) {
      fall.speed.y -= GRAVITY * high * dt;
      if (fall.at.y + fall.speed.y * dt < fall.level) {
        fall.wet = 0;
        throwUp(150, 7.5, up, 1, point.copy(fall.at).clone());
        plunge(fall.at);
      }
    } else {
      fall.wet += dt;
      fall.speed.multiplyScalar(Math.exp(-dt * 5.5));
      fall.spin.multiplyScalar(Math.exp(-dt * 3));
    }
    fall.at.addScaledVector(fall.speed, dt);
    const fast = fall.spin.length();
    if (fast > 0.01) {
      fall.turn.premultiply(round.setFromAxisAngle(flat.copy(fall.spin).divideScalar(fast), fast * dt)).normalize();
    }
    ride.place.copy(fall.at);
    ride.head.set(0, 1, 0).applyQuaternion(fall.turn);
    ride.chest.set(0, 0, 1).applyQuaternion(fall.turn);
    ride.speed.set(fall.speed.x, fall.speed.y).multiplyScalar(2 / high);
    ride.air = fall.wet < 0 ? 1 : 1 - smoothstep(fall.wet, 0, 0.3);
    ride.hidden.set(-1, -1);
    if (fall.wet > DAZED) {
      fall.on = false;
      ride.over = true;
    }
  }

  /** Off the board before the ride is done, because the waves are called back. */
  const letGo = () => {
    ride.over = true;
    ride.fell = false;
  };

  return {
    ride,
    drops,
    /** Null when there is nothing to ride. wide is the shape of the window, tall
     *  and depth how much of the world it shows. */
    update(dt: number, clock: number, wide: number, tall: number, depth: number): Ride | null {
      // Droplets go on falling whatever else happens.
      const pull = 5.5 * ride.metre * dt;
      for (let i = 0; i < DROPS; i++) {
        const o = i * 4;
        if (drops[o + 3] <= 0) continue;
        drops[o + 3] -= dt * 1.25;
        flying[i * 3 + 1] -= pull;
        drops[o] += flying[i * 3] * dt;
        drops[o + 1] += flying[i * 3 + 1] * dt;
      }
      // Lens units to a window height, and to a metre.
      const high = 2 * tall * depth;
      const metre = METRE * lerp(0.74, 1, smoothstep(wide, 0.45, 1.1)) * high;
      ride.metre = metre;
      if (ride.over) ride.weight = ride.weight < 0.01 ? 0 : ride.weight * Math.exp(-dt * 11);
      ride.afloat = swash.on;

      if (!swash.on || (set !== swash.set && fall.on)) {
        ride.hidden.set(-1, -1);
        standing = 0;
        trail.forEach((mark) => (mark.age = 9));
        if (fall.on) tumble(dt, high);
        else ride.over = true;
        swash.tumbling = fall.on || ride.weight > 0;
        return swash.tumbling ? ride : null;
      }
      if (set !== swash.set) {
        set = swash.set;
        furthest = 0;
        standing = 0;
        ride.over = true;
        ride.fell = false;
        ride.air = 1;
      }

      const { u, fromTop, flip, seed, rate } = swash;
      const look = (at: number) => rideAt(at, lineupAt(at, fromTop, wide), wide, seed);
      const e = 0.01;
      const now = look(u);
      const past = look(u - e);
      const next = look(u + e);
      const lineup = lineupAt(u, fromTop, wide);

      // He sets off for a wave that comes, not for one that sinks back, and
      // lets go of one that is called off.
      furthest = Math.max(furthest, u);
      if (!ride.fell) {
        if (ride.over && rate > 0.01 && u > 0.012 && u < BOARD) ride.over = false;
        else if (!ride.over && !fall.on && (u < furthest - 0.045 || (rate < -0.02 && u < BOARD))) {
          furthest = u;
          letGo();
        }
      }
      const riding = !ride.over && !fall.on;

      // How the board runs over the water: up the wall, over, down, and round.
      wobble = riding ? smoothstep(u, WOBBLE, FALL) : 0;
      const slope = clamp(Math.atan2(next.up - past.up, next.x - past.x), -1.05, 1.05);
      const bend = Math.atan2(next.up - now.up, next.x - now.x) - Math.atan2(now.up - past.up, now.x - past.x);
      turning = lerp(turning, clamp(bend / e / 11, -1, 1), 1 - Math.exp(-dt * 16));
      dig = smoothstep(turning, 0.05, 0.75) * standing;
      snap = smoothstep(-turning, 0.05, 0.75) * standing;
      drop = smoothstep(-slope, 0.35, 0.95) * standing * (1 - dig) * (1 - snap);
      const shaky = wobble * (0.6 + 0.4 * Math.sin(clock * 3.1));
      const pitch = slope + shaky * 0.34 * Math.sin(clock * 15) - (fromTop ? 0 : 0.35 * wobble * wobble);

      along.set(Math.cos(pitch) * flip, Math.sin(pitch), -0.3 * Math.sin(pitch)).normalize();
      // Its deck faces up at the foot of the wall and out from the wall higher up.
      // Turning puts it on its edge.
      deck.set(0, 1, lerp(0.35, 0.8, now.h) - 0.85 * dig + 0.25 * snap + shaky * 0.7 * Math.sin(clock * 11.3));
      deck.addScaledVector(along, -deck.dot(along)).normalize();
      middle.set(now.x * flip * high, (now.y - 0.5) * high, -depth);
      left.crossVectors(deck, along).negate();
      if (!fall.on && !(ride.fell && ride.over)) {
        ride.board.makeBasis(along, deck, left).scale(point.setScalar(metre)).setPosition(middle);
      } else {
        // It shoots off without him, turns over in the air, and the wave takes it.
        const t = fall.time + (ride.over ? 1 : 0);
        const hop = Math.max(0, 0.62 * t - 0.9 * t * t) * high;
        point.set(middle.x + flip * 0.30 * high * Math.min(t, 0.8), middle.y + hop, middle.z);
        const spun = 7.5 * Math.min(t, 0.75);
        round.setFromAxisAngle(Z, -flip * spun);
        along.applyQuaternion(round);
        deck.applyQuaternion(round).applyAxisAngle(along, spun * 0.7);
        left.crossVectors(deck, along).negate();
        ride.board.makeBasis(along, deck, left).scale(flat.setScalar(metre)).setPosition(point);
      }
      if (fall.on) {
        tumble(dt, high);
        swash.board[3] = 0;
        swash.tumbling = true;
        return ride;
      }

      ride.weight = riding ? Math.max(ride.weight, smoothstep(u, BOARD - CLIMB, BOARD)) : ride.weight;
      standing = riding ? smoothstep(u, STAND, STAND + POP_UP) : standing * (ride.weight > 0 ? 1 : 0);
      const perSecond = rate / (2 * e);
      ride.speed.set((next.x - past.x) * flip, next.y - past.y).multiplyScalar(2 * perSecond);
      ride.hidden.set(-1, -1);
      if (!fromTop) ride.hidden.set(lineup.crests[2] - 0.4, lineup.crests[1] + crestLine(1, now.x, lineup, seed) - 0.012);

      // Flat on the board at first, looking ahead.
      proneAt.copy(middle).addScaledVector(along, -0.12 * metre).addScaledVector(deck, 0.17 * metre);
      point.copy(proneAt).addScaledVector(along, 0.96 * metre);
      ride.want.set(point.x, point.y).divideScalar(tall * depth);

      // Then on his feet, between upright and square to the board.
      const s = Math.sin(slope);
      const sway = wobble * 0.42 * Math.sin(clock * 7.3);
      up.set((-0.30 * s + 0.10 + sway) * flip, 1, 0.12 + 0.34 * snap - 0.78 * dig + wobble * 0.35 * Math.sin(clock * 5.9))
        .addScaledVector(deck, 0.45).normalize();
      const bob = 0.018 * Math.sin(clock * 11) + 0.012 * Math.sin(clock * 17.3);
      const height = lerp(lerp(lerp(0.7, 0.45, dig), 0.58, snap), 0.53, drop) + bob - 0.16 * Math.sin(standing * Math.PI)
        + 0.06 * wobble * Math.sin(clock * 13);
      ride.place.copy(middle).addScaledVector(deck, (DECK + ANKLE * 0.6) * metre)
        .addScaledVector(up, height * metre)
        .addScaledVector(along, (-0.05 - 0.12 * drop + 0.10 * dig + 0.13 * wobble * Math.sin(clock * 8.1)) * metre)
        .lerp(proneAt, 1 - standing);
      ride.head.copy(along).lerp(up, standing).normalize();
      const swivel = lerp(0.62, 0.2, snap);
      flat.set(0, 0, 1).multiplyScalar(Math.cos(swivel)).addScaledVector(along, Math.sin(swivel));
      ride.chest.copy(deck).negate().lerp(flat, standing);
      ride.chest.addScaledVector(ride.head, -ride.chest.dot(ride.head)).normalize();
      left.crossVectors(ride.head, ride.chest);

      // Feet across the board, knees over the toes.
      toes.crossVectors(along, deck).multiplyScalar(flip);
      for (const side of [1, -1]) {
        const front = side === flip;
        const turned = degToRad(front ? 38 : 12);
        point.copy(toes).multiplyScalar(Math.cos(turned)).addScaledVector(along, Math.sin(turned));
        const toe = own(flat.copy(point)).clone();
        pole.copy(point).addScaledVector(along, front ? 0.35 : 0.5).addScaledVector(up, 0.25);
        const knees = own(pole).clone();
        // The back foot leaves the board as he goes.
        const lost = front ? 0 : 0.26 * wobble * Math.max(0, Math.sin(clock * 8.7));
        point.multiplyScalar(-0.06 * metre).add(middle)
          .addScaledVector(along, (front ? 0.36 : -0.46) * metre).addScaledVector(deck, (DECK + ANKLE + lost) * metre)
          .sub(ride.place).divideScalar(metre);
        const thigh = legs.get("UpperLeg" + side)!;
        const shin = legs.get("LowerLeg" + side)!;
        bendLeg(side, own(point), knees, thigh, shin);
        const level = own(flat.copy(deck));
        facing(level.clone().cross(toe).normalize(), level, sole);
        legs.get("Foot" + side)!.copy(inverse.copy(shin).invert()).multiply(sole);
        shin.premultiply(inverse.copy(thigh).invert());
      }

      // What he does to the water: a line behind him, and a fan out of each turn.
      if (standing > 0.4 && riding) {
        const pace = Math.hypot(next.x - past.x, next.up - past.up) * Math.abs(perSecond);
        const hard = Math.max(dig, snap, 0.55 * wobble);
        point.set(-Math.sin(slope) * flip, Math.cos(slope), 0).multiplyScalar(snap > dig ? 1 : -0.35);
        point.y += 0.35;
        throwUp((110 + 1700 * hard * hard) * clamp(pace, 0, 1.3), 2.2 + 6 * hard, flat.copy(point), dt);
        trailDue -= dt;
        // The line starts here, not where the last one ended.
        if (trail[0].age > 1) trail.forEach((mark) => Object.assign(mark, { x: now.x, up: now.up }));
        if (trailDue <= 0) {
          trailDue = 0.075;
          trail.pop();
          trail.unshift({ x: 0, up: 0, age: 0 });
        }
        trail[0].x = now.x - 0.07 * Math.cos(slope);
        trail[0].up = now.up - 0.07 * Math.sin(slope);
        trail[0].age = 0;
      }
      trail.forEach((mark, i) => {
        if (i > 0) mark.age += dt;
        // The wall goes on drawing the water up.
        if (i > 0) mark.up += dt * 0.10;
        const line = swash.track[i];
        line[0] = mark.x;
        line[1] = mark.up;
        line[2] = clamp(1 - mark.age / 0.85, 0, 1);
      });
      swash.board[0] = now.x;
      swash.board[1] = now.up;
      swash.board[2] = slope;
      swash.board[3] = ride.weight * (riding ? 0.5 + 0.5 * Math.max(dig, snap) : 0);

      if (riding && u >= FALL && rate > 0) throwOff(high, wide, flip, fromTop);
      swash.tumbling = fall.on || ride.weight > 0;
      return ride;
    },
    /** A bubble bursts, and its skin flies out in droplets. */
    pop(at: Vector3, radius: number) {
      for (let i = 0; i < 260; i++) {
        const angle = Math.random() * Math.PI * 2;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        const o = nextDrop * 4;
        const v = nextDrop * 3;
        const from = radius * (0.86 + 0.16 * Math.random());
        const hard = radius * (0.5 + 5.5 * Math.random() ** 2.4);
        // Off the whole rim, and already a little the way the water will turn.
        drops[o] = at.x + x * from;
        drops[o + 1] = at.y + y * from;
        drops[o + 2] = at.z + 0.1;
        drops[o + 3] = 0.45 + 0.5 * Math.random();
        flying[v] = (x - 0.45 * y) * hard;
        flying[v + 1] = (y + 0.45 * x) * hard;
        flying[v + 2] = 0;
        nextDrop = (nextDrop + 1) % DROPS;
      }
    },
    /** One heavy splash, for diving off. */
    burst(out: Vector3) {
      due = 0;
      throwUp(70, 6, out, 1);
    },
    /** Bends him to the board, as far as he is on it, or throws his limbs about
     *  once he is not. */
    pose(clock: number) {
      const { weight } = ride;
      if (weight <= 0) return;
      const toward = swash.flip > 0 ? 0 : 1;
      if (fall.on || ride.fell) {
        const limp = weight * (fall.wet < 0 ? smoothstep(fall.time, 0, 0.12) : 1);
        // In the air everything goes at once; under water he curls up.
        const curl = fall.wet < 0 ? 0 : smoothstep(fall.wet, 0, 0.22) * (1 - 0.6 * smoothstep(fall.wet, 0.3, DAZED));
        const flail = 1 - curl;
        const beat = fall.time * 11;
        for (const { bone, name, side } of limbs) {
          const phase = beat + (side > 0 ? 0 : 2.2);
          let x = 0;
          let y = 0;
          let z = 0;
          if (name === "UpperArm") {
            x = -20 * curl;
            y = side * (flail * (-10 + 48 * Math.cos(phase)) - 40 * curl);
            z = side * (flail * (22 + 42 * Math.sin(phase)) + 24 * curl);
          } else if (name === "LowerArm") y = side * (flail * (-26 + 22 * Math.sin(phase + 1)) - 74 * curl);
          else if (name === "UpperLeg") {
            x = flail * (-34 + 44 * Math.sin(phase + 1.2)) - 78 * curl;
            z = side * 14 * flail;
          } else if (name === "LowerLeg") x = flail * (46 + 40 * Math.sin(phase + 0.2)) + 92 * curl;
          else if (name === "Foot") x = 26;
          else if (name === "Abdomen" || name === "Torso") x = flail * 10 * Math.sin(beat * 0.6) + 20 * curl;
          else if (name === "Head") x = flail * -16 + 18 * curl;
          else continue;
          bone.quaternion.slerp(wanted.setFromEuler(bends.set(degToRad(x), degToRad(y), degToRad(z))), limp);
        }
        return;
      }

      const stroke = clock * 1.55;
      const pushing = smoothstep(swash.u, STAND - 0.018, STAND) * (1 - smoothstep(standing, 0.35, 0.7));
      for (const { bone, name, side } of limbs) {
        const flatOut = lying.get(bone);
        const arm = arms.get(bone);
        if (flatOut) bone.quaternion.slerp(flatOut, weight * (1 - standing));
        if (arm) {
          const phase = (stroke + (side > 0 ? 0 : 0.5)) % 1;
          let key = 0;
          while (phase > STROKE[key + 1].at) key++;
          const t = smoothstep(phase, STROKE[key].at, STROKE[key + 1].at);
          wanted.copy(arm.stroke[key]).slerp(arm.stroke[key + 1], t).slerp(arm.push, pushing);
          bone.quaternion.slerp(wanted, weight * (1 - standing));
        }
        const stand = weight * standing;
        if (stand <= 0) continue;
        const leg = legs.get(name + side);
        if (leg) {
          bone.quaternion.slerp(leg, stand);
          continue;
        }
        const turn = turns.get(bone);
        if (!turn) continue;
        wanted.copy(turn.trim[toward]).slerp(turn.drop[toward], drop).slerp(turn.dig[toward], dig).slerp(turn.snap[toward], snap);
        if (arm) wanted.slerp(arm.push, pushing);
        // Never quite still: he keeps finding his balance, until he does not.
        const upset = 1 + 7 * wobble;
        if (name === "UpperArm") {
          bends.set(
            0, 0.10 * upset * Math.sin(clock * lerp(5.1, 13, wobble) + side),
            0.12 * upset * Math.sin(clock * lerp(6.7, 13, wobble) + side * 2) + 0.35 * wobble * side
          );
          wanted.multiply(inverse.setFromEuler(bends));
        } else if (wobble > 0 && (name === "Abdomen" || name === "Torso" || name === "Head")) {
          bends.set(
            0.20 * wobble * Math.sin(clock * 9.1), 0.18 * wobble * Math.sin(clock * 6.1),
            -0.30 * wobble * Math.sin(clock * 7.3 + 0.5)
          );
          wanted.multiply(inverse.setFromEuler(bends));
        }
        bone.quaternion.slerp(wanted, stand);
      }
    },
  };
}
