"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { LAMPS, dark } from "@/components/webgl/darkness";
import { swimmer } from "@/components/webgl/whirlStore";
import { experience, type Ripple } from "@/lib/experience-store";
import { lightGraphics } from "@/surge/surgePass";
import { MIRROR_LAYER, type Cliff } from "./splash/cliff";
import { BEADS, dropState } from "./splash/crown";
import { IMPACT, SUBMERGE, type Shot } from "./splash/dive";
import type { Diver } from "./splash/diver";
import { sea, share } from "./splash/sea";
import {
  fluidUpdateShader,
  quadVertexShader,
  waterFragmentShader,
  waterVertexShader,
} from "@/three/shaders/waterShaders";

/** Tuned from https://mouse-effects.vercel.app for a full-bleed procedural ocean */
/** Rows in the ripple simulation; its columns follow the shape of the window. */
const ROWS = 384;
const LITE_ROWS = 256;
/** Steps a second at full size. A wave crosses so many rows a step, so a
 *  coarser grid takes fewer. */
const STEPS = 225;
const MOST_STEPS = 9;
/** Pushes a second: a swimmer sheds his waves stroke by stroke, not as one. */
const SHED = 8.5;

/** Before the dive the pointer stirs the sea itself, in a stretch of it before
 *  the camera: how deep that is, and its middle and near edge. */
const PATCH = { span: 15, x: 1.6, z: 4.4 };
/** Ripples out there are bigger than on the page, and so they are slower. */
const AT_SEA = 0.34;
const corner = new THREE.Vector3();
const ray = new THREE.Vector3();

/** Where a spot in the window lies on the sea, as a place in the simulation. */
function seaSpot(camera: THREE.Camera, x: number, y: number, aspect: number, out: THREE.Vector2) {
  corner.setFromMatrixPosition(camera.matrixWorld);
  ray.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(corner).normalize();
  if (ray.y > -0.02 || corner.y < 0.1) return false;
  corner.addScaledVector(ray, corner.y / -ray.y);
  out.set((corner.x - PATCH.x) / (PATCH.span * aspect) + 0.5, (PATCH.z - corner.z) / PATCH.span);
  return out.x > 0 && out.x < 1 && out.y > 0 && out.y < 1;
}

const INJECT_SLOTS = 8;
const INJECT_MAX_AGE = 0.25;

type Props = {
  shot: Shot;
  wind: THREE.DataTexture;
  diver: Diver | null;
  cliff: Cliff | null;
};

export default function WaterSurface({ shot, wind, diver, cliff }: Props) {
  const gl = useThree((state) => state.gl);
  const lite = lightGraphics();
  const rows = lite ? LITE_ROWS : ROWS;
  const rate = STEPS * rows / ROWS;
  const simulating = useRef(false);
  const displayMat = useRef<THREE.ShaderMaterial>(null);
  const pingPongRef = useRef(0);
  const from = useRef({ body: new THREE.Vector4(), limbs: Array.from({ length: 4 }, () => new THREE.Vector4()) });
  const spot = useRef(new THREE.Vector2());
  const touching = useRef(false);
  const shed = useRef(0);
  const injected = useRef(new WeakSet<Ripple>());

  const renderTargets = useMemo(() => {
    const options: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    return [
      new THREE.WebGLRenderTarget(rows, rows, options),
      new THREE.WebGLRenderTarget(rows, rows, options),
      new THREE.WebGLRenderTarget(rows, rows, options),
    ];
  }, [rows]);
  const grid = useMemo(() => new THREE.Vector2(rows, rows), [rows]);

  // What the water reflects: the cliff and the diver, turned over at the surface.
  const mirror = useMemo(() => new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, stencilBuffer: false,
  }), []);
  useEffect(() => () => mirror.dispose(), [mirror]);

  const quadGeometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  const offscreenScene = useMemo(() => new THREE.Scene(), []);
  const offscreenCamera = useMemo(
    () => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    []
  );

  const simulation = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: quadVertexShader,
        fragmentShader: fluidUpdateShader,
        uniforms: {
          uPrevState: { value: null },
          uCurrentState: { value: null },
          uResolution: { value: grid },
          uAspect: { value: 1 },
          uBody: { value: new THREE.Vector4() },
          uLimbs: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0.01)) },
          uInjects: {
            value: Array.from(
              { length: INJECT_SLOTS },
              () => new THREE.Vector4(0, 0, 0, 0)
            ),
          },
          uInjectCount: { value: 0 },
        },
      }),
    [grid]
  );

  const simulationRef = useRef(simulation);
  const mirrorTarget = useRef(mirror);
  const stepped = useRef(0);
  const displayUniforms = useMemo(
    () => ({
      ...sea,
      uDisplacement: { value: renderTargets[0].texture },
      uWind: { value: wind },
      uAge: { value: -2 },
      uSub: { value: -4 },
      uDrop: { value: new THREE.Vector2() },
      uHits: { value: BEADS.hits },
      uMirror: { value: mirror.texture },
      uShore: { value: null as THREE.Texture | null },
      uShoreAt: { value: new THREE.Vector2() },
      uPatch: { value: new THREE.Vector4() },
      uStaged: { value: false },
      uPixel: { value: 0.002 },
      uLive: { value: false },
      uRipples: { value: 0 },
      uResolution: { value: grid },
      uDive: { value: 0 },
      uScroll: { value: 0 },
      uDark: { value: 0 },
      uLamps: { value: new Float32Array(LAMPS * 4) },
      uGlow: { value: new Float32Array(LAMPS * 2) },
      uHeadlamp: { value: new THREE.Vector3() },
      uBeam: { value: new THREE.Vector3() },
    }),
    [renderTargets, mirror, wind, grid]
  );

  useEffect(() => {
    renderTargets.forEach((rt) => {
      gl.setRenderTarget(rt);
      gl.clear();
    });
    gl.setRenderTarget(null);
  }, [gl, renderTargets]);

  useEffect(() => {
    simulationRef.current = simulation;
    const mesh = new THREE.Mesh(quadGeometry, simulation);
    offscreenScene.add(mesh);
    return () => {
      offscreenScene.remove(mesh);
    };
  }, [quadGeometry, simulation, offscreenScene]);

  useEffect(() => {
    return () => {
      renderTargets.forEach((rt) => rt.dispose());
      quadGeometry.dispose();
      simulation.dispose();
    };
  }, [renderTargets, quadGeometry, simulation]);

  useFrame(({ gl: renderer, scene, camera }) => {
    const t = performance.now() / 1000;
    const mat = displayMat.current;
    if (mat) {
      share(mat.uniforms);
      const age = shot.time - IMPACT;
      const staged = diver !== null && cliff !== null;
      const drop = staged ? { y: 0, radius: 0 } : dropState(age);
      mat.uniforms.uAge.value = age;
      mat.uniforms.uSub.value = shot.time - SUBMERGE;
      mat.uniforms.uDrop.value.set(drop.y, drop.radius);
      // Angle covered by one pixel: how fine a ripple can be before it aliases.
      mat.uniforms.uPixel.value =
        2 / (camera.projectionMatrix.elements[5] * renderer.domElement.height);
      const reflects = staged && !experience.waterLive && camera.position.y > -0.5;
      mat.uniforms.uStaged.value = reflects;
      if (reflects) {
        mat.uniforms.uShore.value = cliff.shore;
        mat.uniforms.uShoreAt.value.copy(cliff.shoreOrigin);
        const { width, height } = renderer.domElement;
        const share = lite ? 0.35 : 0.5;
        if (mirrorTarget.current) {
          const target = mirrorTarget.current;
          target.setSize(Math.ceil(width * share), Math.ceil(height * share));
          camera.layers.set(MIRROR_LAYER);
          renderer.setRenderTarget(target);
          renderer.setClearColor(0x000000, 0);
          renderer.clear();
          renderer.render(scene, camera);
          renderer.setRenderTarget(null);
          camera.layers.set(0);
        }
      }
      mat.uniforms.uLive.value = experience.waterLive;
      mat.uniforms.uDark.value = experience.waterLive ? dark.level : 0;
      if (experience.waterLive) dark.drawnAt = performance.now();
      if (dark.level > 0) {
        mat.uniforms.uLamps.value = dark.lamps;
        mat.uniforms.uGlow.value = dark.glow;
        const { here, x, y, toX, toY, effort } = swimmer;
        const flat = Math.hypot(toX, toY);
        mat.uniforms.uHeadlamp.value.set(x, y, here ? 1 : 0);
        mat.uniforms.uBeam.value.set(toX / Math.max(flat, 1e-3), toY / Math.max(flat, 1e-3), effort * Math.min(1, flat * 1.4));
      }
      mat.uniforms.uDive.value = experience.diveProgress;
      mat.uniforms.uScroll.value = experience.scrollY * 0.002;
    }

    experience.pruneRipples(t);
    experience.setWaveOffset(Math.sin(t * 0.55) * 6 + Math.sin(t * 0.23) * 3);

    // Once the page is live the swimmer keeps the water moving. Before that, and
    // without him, it is the pointer itself.
    const wake = experience.waterLive && diver?.wake.on ? diver.wake : null;
    const atSea = !experience.waterLive;
    const interactive = !atSea || shot.time < SUBMERGE;
    const remaining = wake ? 1000 : interactive ? experience.rippleUntil - t * 1000 : 0;
    if (mat) mat.uniforms.uRipples.value = THREE.MathUtils.smoothstep(remaining, 0, 550);
    if (remaining <= 0) {
      if (simulating.current) {
        for (const target of renderTargets) {
          gl.setRenderTarget(target);
          gl.clear();
        }
        gl.setRenderTarget(null);
        simulating.current = false;
      }
      return;
    }
    // However fast the screen refreshes, the waves keep to one pace.
    const pace = atSea ? rate * AT_SEA : rate;
    const elapsed = t - stepped.current;
    const steps = Math.min(MOST_STEPS, Math.floor(elapsed * pace));
    if (steps < 1) return;
    stepped.current = steps === MOST_STEPS ? t : stepped.current + steps / pace;

    const fluidMaterial = simulationRef.current;
    const aspect = renderer.domElement.width / renderer.domElement.height;
    const columns = Math.round(rows * aspect);
    if (renderTargets[0].width !== columns) {
      renderTargets.forEach((target) => target.setSize(columns, rows));
      fluidMaterial.uniforms.uResolution.value.set(columns, rows);
      fluidMaterial.uniforms.uAspect.value = aspect;
    }

    const last = from.current;
    const body = fluidMaterial.uniforms.uBody.value as THREE.Vector4;
    const limbs = fluidMaterial.uniforms.uLimbs.value as THREE.Vector4[];
    const { pointer } = experience;
    let x = wake ? wake.body.x : pointer.x;
    let y = wake ? wake.body.y : 1 - pointer.y;
    let active = pointer.active;
    if (atSea) {
      mat?.uniforms.uPatch.value.set(
        PATCH.x - PATCH.span * aspect / 2, PATCH.z, PATCH.span * aspect, PATCH.span
      );
      // Over the sky or the rock there is nothing to stir.
      active = active && seaSpot(camera, pointer.x, pointer.y, aspect, spot.current);
      if (active) {
        x = spot.current.x;
        y = spot.current.y;
        if (!touching.current) last.body.set(x, y, 0, 0);
      } else {
        x = last.body.x;
        y = last.body.y;
      }
      touching.current = active;
    }
    if (!simulating.current) {
      // First contact starts here, never at the previous resting point.
      last.body.set(x, y, 0, 0);
      last.limbs.forEach((limb, i) => limb.copy(wake ? wake.limbs[i] : limb.set(x, y, 0, 0.01)));
      simulating.current = true;
    }
    // Speeds past this only tear the water apart.
    const vx = wake ? wake.body.z : (active ? x - last.body.x : 0) * aspect * rate / steps;
    const vy = wake ? wake.body.w : (active ? y - last.body.y : 0) * rate / steps;
    const slow = Math.min(1, 1.3 / Math.max(Math.hypot(vx, vy), 1e-3));

    const slots = fluidMaterial.uniforms.uInjects.value as THREE.Vector4[];
    let injectCount = 0;
    const seen = injected.current;

    for (const r of experience.ripples) {
      if (injectCount >= INJECT_SLOTS) break;
      const age = t - r.born;
      if (age < 0 || age > INJECT_MAX_AGE) continue;
      if (seen.has(r)) continue;
      seen.add(r);

      let ux = r.x;
      let uy = 1.0 - r.y;
      if (atSea) {
        if (!seaSpot(camera, r.x, r.y, aspect, spot.current)) continue;
        ux = spot.current.x;
        uy = spot.current.y;
      }
      slots[injectCount].set(
        ux,
        uy,
        Math.max(0.02, r.wavelength * 0.9),
        r.strength * 0.85
      );
      injectCount++;
    }

    for (let i = injectCount; i < INJECT_SLOTS; i++) {
      slots[i].set(0, 0, 0, 0);
    }
    fluidMaterial.uniforms.uInjectCount.value = injectCount;

    for (let step = 1; step <= steps; step++) {
      const u = step / steps;
      const { lerp } = THREE.MathUtils;
      shed.current += SHED / rate;
      const push = slow * (1 + 1.5 * Math.sin(2 * Math.PI * shed.current));
      body.set(lerp(last.body.x, x, u), lerp(last.body.y, y, u), vx * push, vy * push);
      limbs.forEach((limb, i) => {
        if (wake) limb.lerpVectors(last.limbs[i], wake.limbs[i], u);
        else limb.set(x, y, 0, 0.01);
      });
      const current = pingPongRef.current;
      const next = (current + 1) % 3;
      fluidMaterial.uniforms.uPrevState.value = renderTargets[(current + 2) % 3].texture;
      fluidMaterial.uniforms.uCurrentState.value = renderTargets[current].texture;
      gl.setRenderTarget(renderTargets[next]);
      gl.render(offscreenScene, offscreenCamera);
      pingPongRef.current = next;
      // A press lands once.
      fluidMaterial.uniforms.uInjectCount.value = 0;
    }
    gl.setRenderTarget(null);
    last.body.set(x, y, 0, 0);
    if (wake) last.limbs.forEach((limb, i) => limb.copy(wake.limbs[i]));
    if (mat) mat.uniforms.uDisplacement.value = renderTargets[pingPongRef.current].texture;
  });

  return (
    <mesh frustumCulled={false} renderOrder={-1}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={displayMat}
        defines={{ WAVES: lite ? 9 : 16, SHAFT_STEPS: lite ? 5 : 9 }}
        vertexShader={waterVertexShader}
        fragmentShader={waterFragmentShader}
        uniforms={displayUniforms}
        toneMapped={false}
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  );
}
