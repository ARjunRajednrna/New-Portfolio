import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Euler,
  Group,
  MathUtils,
  Mesh,
  Points,
  Quaternion,
  ShaderMaterial,
  SkinnedMesh,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type DataTexture,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from "three";
import {
  breathFragment, breathVertex, diverFragment, diverVertex, sprayFragment, sprayVertex,
} from "../shaders/diverShaders";
import { MIRROR_LAYER } from "./cliff";
import { BEADS } from "./crown";
import {
  HANDOVER, LEAP, SCALE, TORCH_ON, facingAt, hipsAt, momentAt, poses, soleTurn, type PoseName,
} from "./diverMotion";
import { experience } from "@/lib/experience-store";
import { grasp, swimmer as shared, whirl } from "@/components/webgl/whirlStore";
import { sea } from "./sea";
import { createSpin } from "./spin";
import { boardGeometry, createSurf } from "./surf";

/**
 * The diver: public/models/diver.glb, adapted from "Beach Character" by
 * Quaternius (CC0 1.0, https://poly.pizza/m/DojKLcO34E). The model is one skinned
 * mesh in metres with its origin at the hips, head along +y and facing +z, and
 * its bones have no rest rotation.
 *
 * During the intro he follows diverMotion.ts. From HANDOVER on he lives in
 * front of the lens and is the mouse pointer: the top of his head is the spot
 * that gets clicked. His head swims after the mouse and the water does the
 * rest. It drags his body into line behind him, his weight lets the legs sink
 * when he slows down, and he swings when he starts, turns or stops. Where there
 * is no mouse he swims to wherever the screen was touched, and stops beside it.
 *
 * When waves come to carry the page on, he swims to the big one and surfs it
 * until it throws him off (see surf.ts), then goes back to his place.
 *
 * When the pointer is on a project's bubble he stops outside it, reaches out
 * and puts his hands on it. It bursts, and the whirlpool that opens there takes
 * him down with it (see spin.ts).
 */
const { lerp, smoothstep, clamp, degToRad } = MathUtils;

/** How far in front of the lens he swims on the page, and how small he gets. */
const PAGE_DEPTH = 6;
const PAGE_SIZE = 0.72;
/** As the pointer he keeps one size on every screen: CSS pixels to a metre. */
const POINTER_METRE = 54;
/** From his hips to the top of his head, in metres, and the same spot as his
 *  head bone sees it. */
const HEAD = 0.96;
const CROWN = new Vector3(0, 0.27, 0);
/** The water's pull on him, against the pull of his own weight. */
const DRAG = 29;
const WEIGHT = 10;
const INERTIA = 0.16;
/** What his arms do in one stroke, and when. */
const STROKE: [at: number, pose: PoseName][] = [
  [0, "cruise"], [0.24, "tuck"], [0.44, "arrow"], [0.7, "swan"], [1, "cruise"],
];
/** How far the top of his head stays from a bubble he is reaching for, in
 *  metres, and how far ahead of his wrists his fingertips are. */
const ARMS = 0.17;
const FINGERS = 0.13;
/** How long he presses on it before it bursts, in seconds. */
const PRESSING = 0.45;
/** Screen distances below are in half-heights of the viewport. */
const KEEP_AWAY = 0.21;
const TOP_SPEED = 2.4;
/** Drawn a second time over the scroll waves, see drawOver. */
const POINTER_LAYER = 2;
const BREATHS = 48;
/** Fine bubbles his fins beat into the water. */
const FIZZ = 150;

export type Guide = { x: number; y: number; mouse: boolean; onControl: boolean };

/** What he does to the water, for the ripple simulation. Positions are in
 *  texture space, velocities in window heights a second. */
export type Wake = {
  on: boolean;
  /** Where his chest is, and its velocity. */
  body: Vector4;
  /** Fins, then hands: where, how hard they push right now, how wide. */
  limbs: Vector4[];
};

export type Diver = {
  group: Group;
  wake: Wake;
  show: (visible: boolean) => void;
  /** True while he is the mouse pointer. */
  update: (
    age: number, camera: PerspectiveCamera, pixels: Vector2, onPage: boolean, guide: Guide | null
  ) => boolean;
  drawOver: (renderer: WebGLRenderer, scene: Scene, camera: Camera) => void;
  dispose: () => void;
};

function createDiver(model: Object3D, wind: DataTexture): Diver | null {
  const found = model.getObjectByName("Diver");
  if (!(found instanceof SkinnedMesh)) return null;
  const body = found;
  const imported = body.material;
  const uniforms = {
    ...sea,
    uWind: { value: wind },
    uAge: { value: -2 },
    uHits: { value: BEADS.hits },
    uPixels: { value: new Vector2() },
    uLens: { value: new Vector2() },
    uPage: { value: 0 },
    /** 1 while he is on the wave: in the open air, and without his fins. */
    uSurf: { value: 0 },
    uHidden: { value: new Vector2(-1, -1) },
  };
  const make = (defines: Record<string, number>, own = {}) => new ShaderMaterial({
    defines, uniforms: { ...uniforms, ...own }, vertexShader: diverVertex, fragmentShader: diverFragment,
    vertexColors: true, transparent: true, side: DoubleSide, toneMapped: false,
  });
  const materials = [
    make({ WAVES: 6 }), make({ WAVES: 6, MIRROR: 1 }), make({ WAVES: 6 }, { uSurf: { value: 1 } }),
  ];
  body.material = materials[0];
  body.frustumCulled = false;
  const mirror = new SkinnedMesh(body.geometry, materials[1]);
  mirror.bind(body.skeleton, body.bindMatrix);
  mirror.frustumCulled = false;
  mirror.layers.set(MIRROR_LAYER);
  body.parent?.add(mirror);
  model.matrixAutoUpdate = false;

  const swimmer = new Group();
  swimmer.add(model);
  swimmer.matrixAutoUpdate = false;

  // Bubbles he breathes out on the page, then the fizz behind his fins. They
  // are held in lens space.
  const air = new Float32Array((BREATHS + FIZZ) * 4);
  const adrift = new Float32Array(FIZZ * 2);
  const airAttribute = new BufferAttribute(air, 4);
  const airGeometry = new BufferGeometry();
  airGeometry.setAttribute("air", airAttribute);
  airGeometry.setDrawRange(0, BREATHS + FIZZ);
  const airMaterial = new ShaderMaterial({
    uniforms: { uPixels: uniforms.uPixels }, vertexShader: breathVertex, fragmentShader: breathFragment,
    defines: { BREATHS },
    transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
  });
  const breath = new Points(airGeometry, airMaterial);
  breath.frustumCulled = false;
  breath.renderOrder = 4;
  let nextBreath = 0;
  let breathDue = 1;
  let nextFizz = 0;
  const fizzDue = [0, 0];
  const kicked = [new Vector3(), new Vector3()];

  const board = new Mesh(boardGeometry(), materials[2]);
  board.frustumCulled = false;
  board.matrixAutoUpdate = false;
  board.visible = false;

  const turned = (name: PoseName, bone: string, side: number) => {
    const [x, y, z] = (poses[name] as Record<string, readonly [number, number, number]>)[bone];
    return new Quaternion().setFromEuler(new Euler(degToRad(x), degToRad(y * side), degToRad(z * side)));
  };
  const names = Object.keys(poses) as PoseName[];
  const bones = body.skeleton.bones.map((bone) => {
    const [name, letter] = bone.name.split(/[._]?(?=[LR]$)/);
    const side = letter === "R" ? -1 : 1;
    const turns = name in poses.stand
      ? Object.fromEntries(names.map((pose) => [pose, turned(pose, name, side)])) as Record<PoseName, Quaternion>
      : null;
    return { bone, name, side, turns };
  });
  /** Half the height of the picture at arm's length, and its shape. */
  const view = { tall: 1, wide: 1 };
  /** Falling in, he leaves rings on the page's water and a cloud of bubbles. */
  const plunge = (at: Vector3) => {
    const reach = view.tall * depth;
    const x = 0.5 + at.x / (2 * reach * view.wide);
    const y = 0.5 - at.y / (2 * reach);
    experience.addRipple(x, y, 1.25, 0.05);
    experience.addRipple(x + 0.012, y + 0.01, 0.7, 0.034);
    for (let i = 0; i < 90; i++) {
      const angle = Math.random() * Math.PI * 2;
      const far = 0.34 * Math.sqrt(Math.random());
      const o = (BREATHS + nextFizz) * 4;
      air[o] = at.x + far * Math.cos(angle);
      air[o + 1] = at.y - 0.12 + far * 0.8 * Math.sin(angle);
      air[o + 2] = at.z + 0.1;
      air[o + 3] = 0.7 + 0.5 * Math.random();
      adrift[nextFizz * 2] = 2.2 * far * Math.cos(angle);
      adrift[nextFizz * 2 + 1] = -1.5 * Math.random();
      nextFizz = (nextFizz + 1) % FIZZ;
    }
  };
  const surf = createSurf(bones, plunge);
  const spin = createSpin();
  const sprayAttribute = new BufferAttribute(surf.drops, 4);
  const sprayGeometry = new BufferGeometry();
  sprayGeometry.setAttribute("air", sprayAttribute);
  sprayGeometry.setDrawRange(0, surf.drops.length / 4);
  const sprayMaterial = new ShaderMaterial({
    uniforms: { uPixels: uniforms.uPixels }, vertexShader: sprayVertex, fragmentShader: sprayFragment,
    transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
  });
  const drops = new Points(sprayGeometry, sprayMaterial);
  drops.frustumCulled = false;
  drops.renderOrder = 5;
  drops.visible = false;

  const group = new Group();
  group.add(swimmer, breath, board, drops);
  for (const object of [body, breath, board, drops]) object.layers.enable(POINTER_LAYER);

  const X = new Vector3(1, 0, 0);
  const Y = new Vector3(0, 1, 0);
  const Z = new Vector3(0, 0, 1);
  const extra = new Quaternion();
  const stroke = new Quaternion();

  function strike(
    from: PoseName, to: PoseName, mix: number, kick: number, beat: number, idle: number, clock: number, afloat = 0
  ) {
    for (const { bone, name, side, turns } of bones) {
      if (!turns) continue;
      bone.quaternion.copy(turns[from]).slerp(turns[to], mix);
      const phase = beat + (side > 0 ? 0 : Math.PI);
      let turn = 0;
      if (name === "UpperLeg") turn = kick * 13 * Math.sin(phase);
      else if (name === "LowerLeg") turn = kick * 11 * (1 + Math.sin(phase - 1.1));
      else if (name === "Foot") turn = kick * 14 * Math.sin(phase - 1.9);
      // Standing or treading water, he still breathes and looks about.
      else if (name === "Chest") turn = idle * 1.6 * Math.sin(clock * 1.7);
      else if (name === "UpperArm") turn = idle * 2.4 * Math.sin(clock * 1.7 - 0.6);
      else if (name === "Head") turn = idle * 5 * Math.sin(clock * 0.53);
      if (turn) bone.quaternion.multiply(extra.setFromAxisAngle(X, degToRad(turn)));
      if (afloat > 0) swim(bone, name, side, 1 - mix, beat, clock, afloat);
    }
  }

  /** Arms and legs once he swims freely. The arms pull a stroke; the legs give
   *  way to the water whenever he turns. */
  function flow(beat: number, arms: number) {
    const phase = (beat * 0.052) % 1;
    let key = 0;
    while (phase > STROKE[key + 1][0]) key++;
    const [from, a] = STROKE[key];
    const [to, b] = STROKE[key + 1];
    const u = smoothstep((phase - from) / (to - from), 0, 1);
    for (const { bone, name, turns } of bones) {
      if (!turns) continue;
      if (name === "Shoulder" || name === "UpperArm" || name === "LowerArm") {
        if (arms > 0.001) bone.quaternion.slerp(stroke.copy(turns[a]).slerp(turns[b], u), arms);
      } else if (name === "UpperLeg" || name === "LowerLeg") {
        const knee = name === "LowerLeg";
        // A knee only bends one way.
        const bend = knee ? Math.max(0, flex.x * 0.9) : flex.x * 0.6;
        bone.quaternion.premultiply(extra.setFromAxisAngle(X, bend));
        bone.quaternion.premultiply(extra.setFromAxisAngle(Z, flex.y * (knee ? 0.35 : 0.65)));
      }
    }
  }

  /** What water does to him: the arms scull to hold him up while he floats, and
   *  every kick travels up through his back while he swims. */
  function swim(
    bone: Object3D, name: string, side: number, floating: number, beat: number, clock: number, amount: number
  ) {
    const stroke = clock * 3.1;
    const bend = (axis: Vector3, degrees: number) =>
      bone.quaternion.premultiply(extra.setFromAxisAngle(axis, degToRad(degrees * amount)));
    if (name === "UpperArm") {
      bend(Z, side * (floating * 25 * Math.sin(stroke) + (1 - floating) * 5 * Math.sin(beat * 0.5)));
      bend(Y, side * floating * 32 * Math.sin(stroke + 1.4));
    } else if (name === "LowerArm") {
      bend(Y, side * floating * -22 * (1 + Math.sin(stroke + 0.6)));
    } else if (name === "Abdomen" || name === "Torso" || name === "Chest") {
      const along = name === "Abdomen" ? 0 : name === "Torso" ? 0.7 : 1.4;
      bend(X, (1 - floating) * 5 * Math.sin(beat * 0.5 - along) + floating * 4 * Math.sin(stroke * 0.5 - along));
      bend(Z, floating * 4 * Math.sin(clock * 1.1 - along));
    } else if (name === "Head") {
      bend(Y, floating * 16 * Math.sin(clock * 0.7));
    }
  }

  const wake: Wake = { on: false, body: new Vector4(), limbs: Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0.01)) };
  const limbs = ["FootL", "FootR", "WristL", "WristR"].map((wanted) =>
    bones.find(({ bone }) => bone.name.replace(/[._]/g, "") === wanted)?.bone);
  const crown = bones.find(({ name }) => name === "Head")?.bone;
  const spot = new Vector3();
  function stir(camera: PerspectiveCamera, wide: number, clock: number, dt: number) {
    const across = 0.5 / wide;
    const chestBack = 0.5 * grown * SCALE / (camera.projectionMatrixInverse.elements[5] * depth);
    wake.body.set(
      0.5 + (tip.x - heading.x * chestBack) * across, 0.5 + (tip.y - heading.y * chestBack) * 0.5,
      speed.x * 0.32, speed.y * 0.32
    );
    limbs.forEach((bone, i) => {
      if (!bone) return;
      const fin = i < 2;
      bone.getWorldPosition(spot);
      // The blade of a fin is a good way behind the ankle.
      if (fin) spot.addScaledVector(head, -0.26 * grown * SCALE);
      spot.applyMatrix4(camera.matrixWorldInverse);
      if (fin) fizz(i, dt);
      spot.applyMatrix4(camera.projectionMatrix);
      const phase = i % 2 ? Math.PI : 0;
      const push = fin
        ? (0.010 + 0.026 * effort) * Math.cos(beat + phase)
        : 0.012 * (1 - effort) * Math.cos(clock * 3.1 + phase * 0.35);
      wake.limbs[i].set(0.5 + spot.x * 0.5, 0.5 + spot.y * 0.5, push, fin ? 0.0105 : 0.009);
    });
    wake.on = true;
  }

  // Leaves bubbles all along the way a fin has just gone.
  function fizz(fin: number, dt: number) {
    const was = kicked[fin];
    if (!wake.on) was.copy(spot);
    fizzDue[fin] += dt * 62 * effort * effort;
    const count = Math.min(6, Math.floor(fizzDue[fin]));
    fizzDue[fin] -= Math.floor(fizzDue[fin]);
    for (let i = 0; i < count; i++) {
      const o = (BREATHS + nextFizz) * 4;
      const u = Math.random();
      air[o] = lerp(was.x, spot.x, u) + 0.05 * (Math.random() - 0.5);
      air[o + 1] = lerp(was.y, spot.y, u) + 0.05 * (Math.random() - 0.5);
      air[o + 2] = spot.z;
      air[o + 3] = 0.6 + 0.4 * Math.random();
      // Dragged along at first.
      adrift[nextFizz * 2] = (spot.x - was.x) / dt * 0.12 + 0.5 * (Math.random() - 0.5);
      adrift[nextFizz * 2 + 1] = (spot.y - was.y) / dt * 0.12 + 0.5 * (Math.random() - 0.5);
      nextFizz = (nextFizz + 1) % FIZZ;
    }
    was.copy(spot);
  }

  const head = new Vector3();
  const chest = new Vector3();
  const left = new Vector3();
  const place = new Vector3();
  const size = new Vector3();
  const pose = (scale: number) => {
    chest.addScaledVector(head, -chest.dot(head)).normalize();
    left.crossVectors(head, chest);
    swimmer.matrix.makeBasis(left, head, chest).scale(size.setScalar(scale)).setPosition(place);
    swimmer.matrixWorldNeedsUpdate = true;
    // Asked for from above: a bone asked on its own can miss that its parents moved.
    swimmer.updateWorldMatrix(true, true);
  };

  // On the page: where the top of his head is, in half-heights, with directions
  // in lens space.
  const tip = new Vector2();
  const speed = new Vector2();
  const push = new Vector2();
  /** How he is turning, in radians a second. */
  const roll = new Vector3();
  const pull = new Vector3();
  const turn = new Vector3();
  /** How far his legs trail: bent forwards or back, and sideways. */
  const flex = new Vector2();
  const across = new Vector3();
  const want = new Vector2();
  const heading = new Vector3(1, 0, 0);
  const belly = new Vector3(0, -1, 0.3);
  const aim = new Vector3();
  let following = false;
  let depth = PAGE_DEPTH;
  let grown = PAGE_SIZE;
  let beat = 0;
  let effort = 1;
  let side = 1;
  let last = 0;
  // As the pointer: where the mouse is and how fast, and whether he has caught
  // up with it once, which is when the browser's own pointer goes.
  const point = new Vector2();
  const before = new Vector2();
  const drift = new Vector2();
  const step = new Vector2();
  let afloat = 0;
  let caught = false;
  let chase = 0;
  /** Whether the waves have him, or the whirlpool, and how long ago they let him
   *  go, in seconds. */
  let taken = false;
  let whirled = false;
  let landed = 9;
  /** The bubble he is reaching for, the side of it he is on, and how far his
   *  hands are out. */
  let reached = 0;
  const outside = new Vector2();
  let reaching = 0;
  let burst = 0;

  function takeOver(age: number, camera: PerspectiveCamera, tall: number, wide: number) {
    following = true;
    last = 0;
    const scripted = age < HANDOVER + 0.4;
    if (scripted) {
      const moment = momentAt(age);
      hipsAt(age, place);
      facingAt(age, moment.lean, head, chest);
      place.applyMatrix4(camera.matrixWorldInverse);
      heading.copy(head).transformDirection(camera.matrixWorldInverse);
      belly.copy(chest).transformDirection(camera.matrixWorldInverse);
      depth = -place.z;
      tip.set(place.x, place.y).addScaledVector(heading, HEAD * SCALE).divideScalar(tall * Math.max(depth, 0.1));
      grown = 1;
      beat = age * 11;
      speed.set(heading.x, heading.y).multiplyScalar(0.7);
    }
    // Arriving without the dive, or skipping it, he swims in from the side.
    if (!scripted || depth < 0.8 || Math.abs(tip.x) > wide * 1.4 || Math.abs(tip.y) > 1.5) {
      tip.set(-wide - 0.2, -0.35);
      speed.set(1.2, 0.2);
      heading.set(1, 0.1, 0.1).normalize();
      belly.set(0, -1, 0.4);
      depth = PAGE_DEPTH;
      grown = PAGE_SIZE;
    }
    roll.set(0, 0, 0);
  }

  /** One short step of his physics: thrust and drag on his head, and what that
   *  does to the body behind it. rest is the way he floats when nothing pulls. */
  function move(dt: number, stiff: number, thrust: number, top: number, rest: Vector3) {
    push.copy(want).sub(tip).multiplyScalar(stiff * stiff)
      .addScaledVector(drift, 1.7 * stiff).addScaledVector(speed, -2 * stiff).clampLength(0, thrust);
    speed.addScaledVector(push, dt).clampLength(0, top);
    tip.addScaledVector(speed, dt);

    const pace = speed.length();
    pull.set(speed.x, speed.y, 0).multiplyScalar(DRAG * (1 + pace));
    pull.x += push.x * INERTIA;
    pull.y += push.y * INERTIA;
    pull.addScaledVector(rest, WEIGHT);
    // To swim back the way he came he turns round towards you, not on the spot.
    const against = -pull.dot(heading);
    if (against > 0) pull.z += against * 1.5;
    const grip = Math.min(pull.length(), 130);
    pull.setLength(grip);
    turn.crossVectors(heading, pull).addScaledVector(roll, -1.5 * Math.sqrt(grip));
    roll.addScaledVector(turn, dt);
    roll.addScaledVector(heading, -roll.dot(heading));
    heading.addScaledVector(turn.crossVectors(roll, heading), dt).normalize();
  }
  const rest = new Vector3();

  /** The lamp on his forehead. On the way down it shines where he is going, and
   *  finds the light on the bottom before he gets there. */
  function shine(age: number) {
    const { value: lamp } = sea.uTorch;
    const { value: way } = sea.uTorchWay;
    const { value: orb } = sea.uOrb;
    spot.copy(place).addScaledVector(head, 0.88 * SCALE).addScaledVector(chest, 0.15 * SCALE);
    way.copy(head).addScaledVector(chest, 0.32).normalize();
    turn.set(orb.x, orb.y, orb.z).sub(spot).normalize();
    way.lerp(turn, 0.9 * smoothstep(age, 2.9, 4.1)).normalize();
    // It takes a moment to come on.
    const since = age - TORCH_ON;
    const steady = since > 0.42 || (since > 0 && Math.sin(since * 47) > 0.1);
    lamp.set(spot.x, spot.y, spot.z, steady ? 1 : 0);
  }

  function follow(camera: PerspectiveCamera, tall: number, wide: number, guide: Guide | null, clock: number) {
    const dt = last ? clamp(clock - last, 0, 0.1) : 1 / 60;
    last = clock;
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);

    const mouse = guide?.mouse === true;
    if (guide) point.set((guide.x * 2 - 1) * wide, 1 - guide.y * 2);
    else point.set(wide * 0.3, -0.5);
    const metre = POINTER_METRE * (guide?.onControl ? 1.14 : 1) * 2 / window.innerHeight;
    depth = lerp(depth, PAGE_DEPTH, ease(mouse ? 4 : 1.5));
    const wave = surf.update(dt, clock, wide, tall, depth);
    const ride = spin.update(wide, tall, depth, grown * SCALE) ?? wave;
    if (whirl.on && burst !== whirl.count) {
      burst = whirl.count;
      const { x, y, radius } = whirl.from;
      surf.pop(spot.set(x, y, 0).multiplyScalar(2 * tall * depth).setZ(-depth), radius * 2 * tall * depth);
    }
    const boarding = ride !== null && !ride.over;
    const large = boarding ? ride.metre / SCALE : mouse ? metre * tall * PAGE_DEPTH / SCALE : PAGE_SIZE;
    grown = lerp(grown, large, ease(boarding ? 7 : mouse ? 5 : 1.4));
    landed = Math.min(landed + dt, 9);
    if (taken && !boarding) {
      landed = 0;
      chase = 0;
      if (whirled) emerge(tall);
      else if (ride && !ride.fell && ride.weight > 0.4) leap(ride.speed);
    }
    taken = boarding;
    whirled = boarding && whirl.on;

    want.copy(point);
    if (point.x > tip.x + 0.05) side = 1;
    if (point.x < tip.x - 0.05) side = -1;
    if (mouse) {
      // He sees which way it is going, or he would always be behind.
      drift.lerp(step.copy(point).sub(before).divideScalar(Math.max(dt, 1e-3)), chase > 0 ? ease(26) : 0);
      chase += dt;
    } else {
      chase = 0;
      caught = false;
      drift.set(0, 0);
      if (guide) {
        // Come up beside a finger. At the edges there is only room inside.
        if (want.x < 0.34 - wide) side = -1;
        if (want.x > wide - 0.34) side = 1;
        want.x -= side * KEEP_AWAY;
      }
      want.y = clamp(want.y + 0.12, -0.5, 0.9);
    }
    before.copy(point);
    const darting = drift.length();
    const grasping = grasp.on && !boarding;
    /** How far from the middle of it his head stays. */
    const arm = 2 * grasp.radius + ARMS * grown * SCALE / (tall * depth);
    if (grasping) {
      step.set(grasp.x * 2, grasp.y * 2);
      if (reached !== grasp.count) {
        // He stays on the side he comes from.
        reached = grasp.count;
        outside.copy(tip).sub(step);
        if (outside.lengthSq() < 1e-4) outside.set(-1, 0);
        outside.normalize();
      }
      want.copy(step).addScaledVector(outside, arm);
      // Not out of the window, if there is room on another side.
      if (Math.abs(want.x) > wide - 0.12) outside.x *= 1 - ease(5);
      if (Math.abs(want.y) > 0.9) outside.y *= 1 - ease(5);
      outside.normalize();
      drift.set(0, 0);
      side = outside.x < 0 ? 1 : -1;
    }
    reaching = lerp(reaching, grasping ? 1 : 0, ease(grasping ? 6.5 : 8));
    if (mouse && (step.copy(want).sub(tip).length() < 0.1 || chase > 1.1)) caught = true;

    // At rest he hangs upright, a little to one side. Low in the window there is
    // no room for that, so he lies along the edge instead.
    const low = 1 - smoothstep(tip.y, -1 + 0.6 * metre, -1 + 2 * metre);
    rest.set(side * 0.2 + 0.15 * Math.sin(clock * 1.1), 1, -0.12 + 0.1 * Math.sin(clock * 0.8))
      .lerp(turn.set(tip.x > 0 ? 1 : -1, 0.12, 0.1), low * 0.85).normalize();
    if (grasping) rest.set(-outside.x, -outside.y, -0.12).multiplyScalar(7);
    const steps = Math.ceil(dt / 0.008);
    const settled = smoothstep(landed, 0.1, 1);
    for (let i = 0; i < steps; i++) {
      if (boarding) {
        want.copy(ride.want);
        drift.copy(ride.speed);
        move(dt / steps, 11, 110, 7, rest);
      } else if (grasping) {
        move(dt / steps, 11.5, 90, 6, rest);
      } else if (mouse) {
        move(dt / steps, lerp(3, guide.onControl ? 17 : 13, settled), lerp(20, 150, settled), 10, rest);
      } else move(dt / steps, 2.8, 12, TOP_SPEED, rest);
    }
    if (grasping) {
      // Its skin gives a little, and holds him off.
      step.set(tip.x - grasp.x * 2, tip.y - grasp.y * 2);
      const deep = arm - step.length();
      if (deep > 0 && step.lengthSq() > 1e-6) {
        step.normalize();
        tip.addScaledVector(step, deep * ease(16));
        speed.addScaledVector(step, -Math.min(0, speed.dot(step)) * ease(45));
      }
    }
    const aboard = ride?.weight ?? 0;
    if (ride && aboard > 0 && !ride.over) {
      // On the board it is the wave that moves him.
      tip.lerp(step.set(ride.place.x, ride.place.y).addScaledVector(ride.head, HEAD * ride.metre)
        .divideScalar(tall * depth), aboard);
      speed.lerp(ride.speed, aboard);
      heading.lerp(ride.head, aboard).normalize();
      belly.lerp(ride.chest, aboard).normalize();
      roll.multiplyScalar(1 - aboard);
    }

    const pace = speed.length();
    const swimming = mouse ? smoothstep(pace, 0.06, 0.5) : smoothstep(pace, 0.05, 0.45);
    // He goes on kicking for a moment while he glides to a stop.
    effort = lerp(effort, swimming, ease(swimming > effort ? 9 : 2.6));
    beat += dt * (3.4 + 11 * effort + 5 * smoothstep(pace, 1.5, 6));
    belly.lerp(aim.set(side * 0.62 + 0.45 * Math.sin(clock * 0.6), 0, 0.78)
      .lerp(left.set(0, -1, 0.42), effort).normalize(), ease(mouse ? 7 : 4.5)).normalize();
    if (Math.abs(belly.dot(heading)) > 0.97) belly.z += 0.3;
    // What turning does to his legs, seen from his own side.
    across.crossVectors(heading, belly).normalize();
    flex.lerp(step.set(
      clamp(-roll.dot(across) * 0.11, -0.75, 0.75), clamp(-roll.dot(belly) * 0.11, -0.7, 0.7)
    ), ease(13));

    const reach = tall * depth;
    const bob = (mouse ? 0.007 : 0.016) * Math.sin(clock * 1.7) * (1 - effort);
    const back = HEAD * SCALE * grown;
    place.set(tip.x * reach, (tip.y + bob) * reach, -depth).addScaledVector(heading, -back);
    breathe(dt);
    head.copy(heading);
    chest.copy(belly);
    if (ride && aboard > 0) {
      place.lerp(ride.place, aboard);
      head.lerp(ride.head, aboard).normalize();
      chest.lerp(ride.chest, aboard);
    }
    place.applyMatrix4(camera.matrixWorld);
    head.transformDirection(camera.matrixWorld);
    chest.transformDirection(camera.matrixWorld);
    afloat = lerp(afloat, 1, ease(2));
    if (whirled) {
      // Swept away with his limbs all over the place, then straight as an arrow.
      const dive = smoothstep(whirl.age, 1.5, 2.3);
      strike("swan", "arrow", dive, 0.9 * (1 - dive), clock * 9, 0, clock, 1 - 0.8 * dive);
      flex.multiplyScalar(0);
    } else {
      strike("hover", "cruise", effort, 1.05 + 0.4 * effort, beat, 1 - effort, clock, afloat);
      flow(beat, effort * afloat * (1 - smoothstep(pace, 2.6, 6)) * (1 - reaching));
      if (reaching > 0.01) stretch(reaching);
    }
    surf.pose(clock);
    pose(SCALE * grown);

    board.visible = ride?.afloat === true;
    if (ride) board.matrix.multiplyMatrices(camera.matrixWorld, ride.board);
    drops.visible = ride !== null || surf.drops.some((life, i) => i % 4 === 3 && life > 0);
    sprayAttribute.needsUpdate = drops.visible;
    const inAir = aboard * (ride?.air ?? 0);
    uniforms.uSurf.value = smoothstep(inAir, 0.1, 0.9);
    if (ride) uniforms.uHidden.value.copy(ride.hidden);
    else uniforms.uHidden.value.set(-1, -1);

    // However he bends, the top of his head stays on the spot.
    if (crown && aboard < 0.001) {
      spot.copy(CROWN).applyMatrix4(crown.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      turn.set(tip.x * reach, (tip.y + bob) * reach, -depth).sub(spot).transformDirection(camera.matrixWorld)
        .multiplyScalar(Math.hypot(tip.x * reach - spot.x, (tip.y + bob) * reach - spot.y, -depth - spot.z));
      place.add(turn);
      pose(SCALE * grown);
    }
    stir(camera, wide, clock, dt);
    if (grasping) feel(wide, grown * SCALE / (tall * depth), dt * (1 - smoothstep(darting, 0.8, 2.4)));
    Object.assign(shared, {
      here: true, x: tip.x / 2, y: tip.y / 2, toX: heading.x, toY: heading.y,
      hipX: tip.x / 2 - heading.x * back / (2 * reach), hipY: tip.y / 2 - heading.y * back / (2 * reach),
      effort,
    });
    if (!boarding) return;
    // The water he moves now is the wave's, not the page's.
    const apart = whirled ? 1 : inAir;
    wake.body.z *= 1 - apart;
    wake.body.w *= 1 - apart;
    for (const limb of wake.limbs) limb.z *= 1 - apart;
  }

  /** Both arms out in front of him. */
  function stretch(amount: number) {
    for (const { bone, name, turns } of bones) {
      if (turns) bone.quaternion.slerp(turns.touch, amount * (/Leg|Foot/.test(name) ? 0.45 : 1));
    }
  }

  /** Presses the bubble in for as long as he has his fingertips on it. metre is
   *  in half-heights. While the pointer is only rushing past, dt is 0. */
  function feel(wide: number, metre: number, dt: number) {
    let near = 9;
    for (const { x, y } of [wake.limbs[2], wake.limbs[3]]) {
      near = Math.min(near, Math.hypot((x * 2 - 1) * wide - 2 * grasp.x, y * 2 - 1 - 2 * grasp.y));
    }
    const gap = (near - 2 * grasp.radius) / metre - FINGERS;
    grasp.press = Math.min(1, grasp.press + dt / PRESSING * (1 - smoothstep(gap, 0.03, 0.2)));
  }

  /** Out of the eye of the whirlpool, into the water of the next page. */
  function emerge(tall: number) {
    speed.set(0.5, 0.35);
    heading.set(0.55, 0.4, 0.75).normalize();
    belly.set(0, -1, 0.4);
    roll.set(0, 0, 0);
    effort = 1;
    plunge(turn.set(tip.x * tall * depth, tip.y * tall * depth, -depth));
  }

  /** Off the board: on the way he was going, and head first. */
  function leap(going: Vector2) {
    landed = 0;
    chase = 0;
    speed.copy(going).multiplyScalar(0.8);
    speed.y += going.y > 0 ? 0.9 : -1.1;
    heading.set(speed.x, speed.y, 0.15).normalize();
    belly.set(0, -1, 0.5);
    roll.set(0, 0, 0);
    effort = 1;
    surf.burst(turn.set(0, 1, 0));
  }

  function breathe(dt: number) {
    breathDue -= dt * (1 + 2.5 * effort);
    if (breathDue <= 0) {
      breathDue = 1.5 + Math.random();
      for (let i = 0; i < 7; i++) {
        const o = nextBreath * 4;
        nextBreath = (nextBreath + 1) % BREATHS;
        const reach = 0.62 * SCALE * grown;
        air[o] = place.x + heading.x * reach + 0.09 * (Math.random() - 0.5);
        air[o + 1] = place.y + heading.y * reach + 0.12 * (Math.random() - 0.5);
        air[o + 2] = place.z + 0.12;
        air[o + 3] = 1;
      }
    }
    for (let i = 0; i < BREATHS; i++) {
      const o = i * 4;
      if (air[o + 3] <= 0) continue;
      air[o + 3] -= dt * 0.45;
      air[o + 1] += dt * (0.55 + 0.35 * ((i * 0.618) % 1));
      air[o] += dt * 0.12 * Math.sin(last * 5 + i * 1.7);
    }
    const slack = Math.exp(-dt * 3.5);
    for (let i = 0; i < FIZZ; i++) {
      const o = (BREATHS + i) * 4;
      if (air[o + 3] <= 0) continue;
      air[o + 3] -= dt * 0.75;
      air[o] += dt * adrift[i * 2];
      air[o + 1] += dt * (adrift[i * 2 + 1] + 0.10 + 0.22 * ((i * 0.618) % 1));
      adrift[i * 2] *= slack;
      adrift[i * 2 + 1] *= slack;
    }
    airAttribute.needsUpdate = true;
  }

  return {
    group,
    wake,
    show(visible) {
      group.visible = visible;
    },
    update(age, camera, pixels, onPage, guide) {
      if (!group.visible) return false;
      const clock = performance.now() / 1000;
      const lens = camera.projectionMatrixInverse.elements;
      uniforms.uAge.value = age;
      uniforms.uPixels.value.copy(pixels);
      uniforms.uLens.value.set(lens[0], lens[5]);

      const tall = lens[5];
      const wide = lens[0] / lens[5];
      Object.assign(view, { tall, wide });
      if (!following && (onPage || age > HANDOVER)) takeOver(onPage ? Infinity : age, camera, tall, wide);
      if (following) {
        sea.uTorch.value.w = 0;
        uniforms.uPage.value = lerp(uniforms.uPage.value, 1, 0.03);
        follow(camera, tall, wide, guide, clock);
        return caught;
      }
      const moment = momentAt(age);
      hipsAt(age, place);
      facingAt(age, moment.lean, head, chest);
      const idle = 1 - smoothstep(age, LEAP - 1, LEAP - 0.7);
      const kick = smoothstep(age, 0.4, 0.8);
      strike(moment.from, moment.to, moment.mix, kick * 0.62, age * 11, idle, clock);
      if (age < LEAP + 0.25) {
        const flat = 1 - smoothstep(age, LEAP, LEAP + 0.25);
        for (const { bone, name } of bones) {
          if (name === "Foot") bone.quaternion.slerp(extra.setFromAxisAngle(X, degToRad(soleTurn(moment))), flat);
        }
      }
      pose(SCALE);
      shine(age);
      return false;
    },
    drawOver(renderer, scene, camera) {
      const { mask } = camera.layers;
      camera.layers.set(POINTER_LAYER);
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = true;
      camera.layers.mask = mask;
    },
    dispose() {
      body.geometry.dispose();
      body.skeleton.dispose();
      airGeometry.dispose();
      airMaterial.dispose();
      board.geometry.dispose();
      sprayGeometry.dispose();
      sprayMaterial.dispose();
      materials.forEach((material) => material.dispose());
      (Array.isArray(imported) ? imported : [imported]).forEach((material) => material.dispose());
    },
  };
}

/** Resolves to null when the model cannot be used; the water drop then falls. */
export async function loadDiver(wind: DataTexture) {
  try {
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const { scene } = await new GLTFLoader().loadAsync("/models/diver.glb");
    return createDiver(scene, wind);
  } catch {
    return null;
  }
}
