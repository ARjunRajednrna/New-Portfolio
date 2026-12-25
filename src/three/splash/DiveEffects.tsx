"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  DoubleSide,
  InstancedBufferGeometry,
  MathUtils,
  PlaneGeometry,
  Vector2,
  Vector3,
  type DataTexture,
  type Group,
  type Mesh,
  type PerspectiveCamera,
  type ShaderMaterial,
} from "three";
import { lightGraphics } from "@/surge/surgePass";
import {
  dropVertex,
  liquidFragment,
  particleFragment,
  particleVertex,
  tubeVertex,
  wallVertex,
} from "../shaders/crownShaders";
import { BEADS, FINGERS, dropState } from "./crown";
import { IMPACT, SUBMERGE, lightSea, paceAt, type Shot } from "./dive";
import { sea, share } from "./sea";
import type { Cliff } from "./cliff";
import type { Diver } from "./diver";
import { TRAIL, hipsAt } from "./diverMotion";
import { experience } from "@/lib/experience-store";

const tickSea = (seconds: number) => {
  sea.uTime.value += seconds;
};

function particleSeeds(count: number, seed: number) {
  const values = new Float32Array(count * 3);
  for (let i = 0; i < values.length; i++) {
    seed = (seed * 16807) % 2147483647;
    values[i] = seed / 2147483647;
  }
  return values;
}

type Props = {
  shot: Shot;
  wind: DataTexture;
  diver: Diver | null;
  /** Without the cliff there is nothing to leap from, so the drop falls instead. */
  cliff: Cliff | null;
};

export default function DiveEffects({ shot, wind, diver, cliff }: Props) {
  const lite = lightGraphics();
  const counts = useMemo(() => {
    const spray = lite ? 420 : 1200;
    const bubbles = spray + (lite ? 420 : 1700);
    const wake = bubbles + (diver ? (lite ? 220 : 620) : 0);
    return { spray, bubbles, wake, total: wake + (lite ? 160 : 420) };
  }, [lite, diver]);
  const seeds = useMemo(() => particleSeeds(counts.total, 71), [counts]);
  const extras = useMemo(() => particleSeeds(counts.total, 90533), [counts]);
  const tubes = useMemo(() => {
    const plane = new PlaneGeometry(1, 1, lite ? 12 : 20, lite ? 30 : 50);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.attributes.position);
    geometry.setAttribute("uv", plane.attributes.uv);
    geometry.instanceCount = FINGERS;
    return geometry;
  }, [lite]);
  useEffect(() => () => tubes.dispose(), [tubes]);
  useEffect(() => () => document.documentElement.classList.remove("has-custom-cursor"), []);

  const sheets = useRef<Group>(null);
  const drop = useRef<Mesh>(null);
  const wall = useRef<ShaderMaterial>(null);
  const tube = useRef<ShaderMaterial>(null);
  const falling = useRef<ShaderMaterial>(null);
  const particles = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({
    ...sea,
    uWind: { value: wind },
    uAge: { value: -2 },
    uSub: { value: -4 },
    uFocus: { value: 4 },
    uDrop: { value: new Vector2() },
    uHits: { value: BEADS.hits },
    uFingers: { value: BEADS.fingers },
    uFlights: { value: BEADS.flights },
    uTrail: { value: TRAIL },
    uPixels: { value: new Vector2() },
    uLens: { value: new Vector2() },
  }), [wind]);
  const rows = lite ? 30 : 50;
  const pixels = useRef(new Vector2());
  const hips = useRef(new Vector3());
  const liquid = { WAVES: lite ? 5 : 8 };

  useFrame(({ camera, gl }, delta) => {
    tickSea(Math.min(delta, 0.1) * (shot.time < 0 || experience.waterLive ? 1 : paceAt(shot.time)));
    const age = shot.time - IMPACT;
    const sub = shot.time - SUBMERGE;
    const lens = camera as PerspectiveCamera;
    // Two knocks: the drop hitting the water, then the lens hitting it.
    const hit = age > 0 && age < 0.4 ? 0.014 * (1 - age / 0.4) ** 2 : 0;
    const slap = sub > -0.08 && sub < 0.6 ? 0.03 * (1 - (sub + 0.08) / 0.68) ** 2 : 0;
    const shake = hit + slap;
    // Buoyant sway, only while underwater and gone before the page arrives.
    const sway = MathUtils.smoothstep(sub, 0, 0.8) * (1 - MathUtils.smoothstep(sub, 1.6, 3));
    lens.position.set(
      shot.x + shake * Math.sin(age * 71) + sway * 0.05 * Math.sin(sub * 2.1),
      shot.y + shot.boom * 0.45 + shake * Math.sin(age * 93),
      shot.z + shot.boom * 3.6
    );
    // Set back, it also looks a little to the right, out over the water.
    const yaw = shot.boom * 0.19;
    // Upright screens open the lens until the whole crown fits across them.
    const fit = MathUtils.radToDeg(2 * Math.atan(0.35 / lens.aspect));
    const wide = Math.max(0, fit - shot.fov) * (1 - MathUtils.smoothstep(sub, -0.45, 0.2));
    const fov = shot.fov + wide;
    // They also stand further left, to keep the diver in the frame on his ledge.
    lens.position.x -= shot.boom * MathUtils.clamp(wide * 0.04, 0, 1);
    // From the leap on, never let him slip out of a narrow frame.
    if (diver && cliff && age < 0) {
      hipsAt(age, hips.current);
      const far = lens.position.z - hips.current.z;
      const middle = hips.current.x - Math.tan(yaw) * far;
      const room = Math.tan(MathUtils.degToRad(fov / 2)) * lens.aspect * far * MathUtils.lerp(0.25, 0.85, shot.boom);
      lens.position.x = MathUtils.clamp(lens.position.x, middle - room, middle + room);
    } else if (diver && cliff && sub < 3.4) {
      const follow = MathUtils.smoothstep(sub, -0.3, 0.3) * (1 - MathUtils.smoothstep(sub, 2, 3.4));
      lens.position.x += hipsAt(age, hips.current).x * follow * MathUtils.clamp(1.3 - lens.aspect, 0, 1);
    }
    // Turned about the upright first, so that the horizon stays level.
    lens.rotation.set(
      MathUtils.degToRad(shot.pitch - wide * 0.2),
      -yaw,
      MathUtils.degToRad(shot.roll + sway * 1.4 * Math.sin(sub * 2.6)),
      "YXZ"
    );
    if (lens.fov !== fov) {
      lens.fov = fov;
      lens.updateProjectionMatrix();
    }
    lens.updateMatrixWorld();

    const state = dropState(age);
    const size = gl.getDrawingBufferSize(pixels.current);
    const live = experience.waterLive;
    lightSea(shot.time, live);
    diver?.show(live || cliff !== null);
    const leading = diver?.update(age, lens, size, live, experience.pointer.known ? experience.pointer : null);
    // One pointer at a time: the browser's goes when he has taken its place.
    document.documentElement.classList.toggle(
      "has-custom-cursor", leading === true && !gl.getContext().isContextLost()
    );
    cliff?.show(!live && sub < 1.7);
    cliff?.update(age, lens, size);
    // Before the click everything is drawn once, so no shader compiles mid-shot.
    if (sheets.current) sheets.current.visible = shot.time < 0 || (age > -0.02 && sub < 0.1);
    if (drop.current) drop.current.visible = !(diver && cliff) && (shot.time < 0 || state.radius > 0);
    for (const material of [wall, tube, falling, particles]) {
      const values = material.current?.uniforms;
      if (!values) continue;
      share(values);
      values.uAge.value = age;
      values.uSub.value = sub;
      values.uDrop.value.set(state.y, state.radius);
      values.uFocus.value = sub < 0 ? Math.hypot(shot.y, shot.z) : 1.9;
      gl.getDrawingBufferSize(values.uPixels.value);
      values.uLens.value.set(lens.projectionMatrixInverse.elements[0], lens.projectionMatrixInverse.elements[5]);
    }
  }, -1);

  return (
    <>
      {diver && <primitive object={diver.group} />}
      {cliff && <primitive object={cliff.group} />}
      <mesh ref={drop} frustumCulled={false}>
        <sphereGeometry args={[1, lite ? 32 : 64, lite ? 24 : 48]} />
        <shaderMaterial
          ref={falling} defines={liquid}
          uniforms={uniforms} vertexShader={dropVertex} fragmentShader={liquidFragment}
          transparent toneMapped={false}
        />
      </mesh>
      <group ref={sheets}>
        <mesh frustumCulled={false} renderOrder={1}>
          <planeGeometry args={[1, 1, lite ? 224 : 448, lite ? 40 : 72]} />
          <shaderMaterial
            ref={wall} defines={liquid}
            uniforms={uniforms} vertexShader={wallVertex} fragmentShader={liquidFragment}
            transparent depthWrite={false} side={DoubleSide} toneMapped={false}
          />
        </mesh>
        <mesh geometry={tubes} frustumCulled={false} renderOrder={2}>
          <shaderMaterial
            ref={tube} defines={{ ...liquid, ROW: (1 / rows).toFixed(5) }}
            uniforms={uniforms} vertexShader={tubeVertex} fragmentShader={liquidFragment}
            transparent side={DoubleSide} forceSinglePass toneMapped={false}
          />
        </mesh>
      </group>
      <points key={counts.total} frustumCulled={false} renderOrder={3}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[seeds, 3]} />
          <bufferAttribute attach="attributes-extra" args={[extras, 3]} />
        </bufferGeometry>
        <shaderMaterial
          ref={particles}
          defines={{ SPRAY: counts.spray, BUBBLES: counts.bubbles, WAKE: counts.wake }}
          uniforms={uniforms} vertexShader={particleVertex} fragmentShader={particleFragment}
          transparent depthWrite={false} toneMapped={false}
        />
      </points>
    </>
  );
}
