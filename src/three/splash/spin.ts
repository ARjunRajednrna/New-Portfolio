import { MathUtils, Matrix4, Vector2, Vector3 } from "three";
import { FALL, swirlAt } from "@/components/webgl/whirlShape";
import { whirl } from "@/components/webgl/whirlStore";
import type { Ride } from "./surf";

/**
 * How the whirlpool takes the diver. He is swept off along the spiral of
 * whirlShape.ts, turned over and over, and goes down its eye head first. Lens
 * space, like surf.ts: x to the right, y up, z toward the viewer.
 */
const { smoothstep } = MathUtils;

/** Seconds after the eye has opened on the next page, when it lets go of him. */
const RELEASED = 0.32;
const STEP = 0.02;

export function createSpin() {
  const ride: Ride = {
    weight: 0, air: 0, place: new Vector3(), head: new Vector3(0, 1, 0), chest: new Vector3(0, 0, 1), metre: 1,
    board: new Matrix4(), afloat: false, want: new Vector2(), speed: new Vector2(),
    over: false, fell: false, hidden: new Vector2(-1, -1),
  };
  let count = 0;
  let size = 1;
  const inward = new Vector3();
  const across = new Vector3();
  return {
    /** Null when it does not have him. metre is his size when it catches him. */
    update(wide: number, tall: number, depth: number, metre: number): Ride | null {
      if (!whirl.on || whirl.opened > RELEASED) return null;
      if (count !== whirl.count) {
        count = whirl.count;
        size = metre;
      }
      const { age } = whirl;
      const high = 2 * tall * depth;
      const now = swirlAt(whirl, wide);
      const next = swirlAt({ ...whirl, age: age + STEP }, wide);
      ride.weight = smoothstep(age, 0, 0.35);
      ride.metre = size * now.size;
      ride.place.set(now.x * high, now.y * high, -depth);
      ride.speed.set(next.x - now.x, next.y - now.y).multiplyScalar(2 / STEP);
      ride.want.set(now.x * 2, now.y * 2);

      // Head first along the current, his nose to the middle, then straight down.
      const sink = smoothstep(age, FALL - 0.8, FALL + 0.25);
      inward.set(-Math.cos(now.angle), -Math.sin(now.angle), 0);
      ride.head.set(next.x - now.x, next.y - now.y, 0).normalize()
        .addScaledVector(inward, 0.35 + 0.5 * sink).multiplyScalar(1 - 0.72 * sink);
      ride.head.z = -0.2 - 0.95 * sink;
      ride.head.normalize();
      // It rolls him over as it goes.
      const roll = 0.9 * Math.sin(age * 3.1) + 2.3 * age;
      across.crossVectors(ride.head, inward).normalize();
      ride.chest.copy(inward).multiplyScalar(Math.cos(roll)).addScaledVector(across, Math.sin(roll));
      ride.chest.addScaledVector(ride.head, -ride.chest.dot(ride.head)).normalize();
      return ride;
    },
  };
}
