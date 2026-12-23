"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  DoubleSide,
  InstancedBufferGeometry,
  MathUtils,
  PlaneGeometry,
  Vector2,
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
import { IMPACT, SUBMERGE, type Shot } from "./dive";

function particleSeeds(count: number, seed: number) {
  const values = new Float32Array(count * 3);
  for (let i = 0; i < values.length; i++) {
    seed = (seed * 16807) % 2147483647;
    values[i] = seed / 2147483647;
  }
  return values;
}

export default function DiveEffects({ shot, wind }: { shot: Shot; wind: DataTexture }) {
  const lite = lightGraphics();
  const counts = useMemo(() => {
    const spray = lite ? 150 : 340;
    const bubbles = spray + (lite ? 420 : 1700);
    return { spray, bubbles, total: bubbles + (lite ? 160 : 420) };
  }, [lite]);
  const seeds = useMemo(() => particleSeeds(counts.total, 71), [counts]);
  const extras = useMemo(() => particleSeeds(counts.total, 90533), [counts]);
  const tubes = useMemo(() => {
    const plane = new PlaneGeometry(1, 1, lite ? 12 : 20, lite ? 30 : 50);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute("position", plane.attributes.position);
    geometry.setAttribute("uv", plane.attributes.uv);
    geometry.instanceCount = FINGERS + 1;
    return geometry;
  }, [lite]);
  useEffect(() => () => tubes.dispose(), [tubes]);

  const sheets = useRef<Group>(null);
  const drop = useRef<Mesh>(null);
  const wall = useRef<ShaderMaterial>(null);
  const tube = useRef<ShaderMaterial>(null);
  const falling = useRef<ShaderMaterial>(null);
  const particles = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({
    uWind: { value: wind },
    uTime: { value: 0 },
    uAge: { value: -2 },
    uSub: { value: -4 },
    uFocus: { value: 4 },
    uDrop: { value: new Vector2() },
    uHits: { value: BEADS.hits },
    uFingers: { value: BEADS.fingers },
    uFlights: { value: BEADS.flights },
    uPixels: { value: new Vector2() },
    uLens: { value: new Vector2() },
  }), [wind]);
  const rows = lite ? 30 : 50;
  const liquid = { WAVES: lite ? 5 : 8 };

  useFrame(({ camera, gl }) => {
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
      shake * Math.sin(age * 71) + sway * 0.05 * Math.sin(sub * 2.1),
      shot.y + shake * Math.sin(age * 93),
      shot.z
    );
    lens.rotation.x = MathUtils.degToRad(shot.pitch);
    lens.rotation.z = MathUtils.degToRad(shot.roll + sway * 1.4 * Math.sin(sub * 2.6));
    // Upright screens open the lens until the whole crown fits across them.
    const fit = MathUtils.radToDeg(2 * Math.atan(0.35 / lens.aspect));
    const wide = Math.max(0, fit - shot.fov) * (1 - MathUtils.smoothstep(sub, -0.45, 0.2));
    const fov = shot.fov + wide;
    lens.rotation.x -= MathUtils.degToRad(wide * 0.2);
    if (lens.fov !== fov) {
      lens.fov = fov;
      lens.updateProjectionMatrix();
    }
    lens.updateMatrixWorld();

    const state = dropState(age);
    // Before the click everything is drawn once, so no shader compiles mid-shot.
    if (sheets.current) sheets.current.visible = shot.time < 0 || (age > -0.02 && sub < 0.1);
    if (drop.current) drop.current.visible = shot.time < 0 || state.radius > 0;
    for (const material of [wall, tube, falling, particles]) {
      const values = material.current?.uniforms;
      if (!values) continue;
      values.uTime.value = performance.now() / 1000;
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
      <points frustumCulled={false} renderOrder={3}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[seeds, 3]} />
          <bufferAttribute attach="attributes-extra" args={[extras, 3]} />
        </bufferGeometry>
        <shaderMaterial
          ref={particles}
          defines={{ SPRAY: counts.spray, BUBBLES: counts.bubbles }}
          uniforms={uniforms} vertexShader={particleVertex} fragmentShader={particleFragment}
          transparent depthWrite={false} toneMapped={false}
        />
      </points>
    </>
  );
}
