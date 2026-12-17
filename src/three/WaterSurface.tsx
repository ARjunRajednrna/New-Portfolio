"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { experience, type Ripple } from "@/lib/experience-store";
import { lightGraphics } from "@/surge/surgePass";
import { IMPACT, type Shot } from "./splash/dive";
import {
  fluidUpdateShader,
  quadVertexShader,
  waterFragmentShader,
  waterVertexShader,
} from "@/three/shaders/waterShaders";

/** Tuned from https://mouse-effects.vercel.app for a full-bleed procedural ocean */
const SETTINGS = {
  intensity: 0.42,
  scale: 0.045,
  viscosity: 0.89,
  decay: 0.985,
} as const;

const INJECT_SLOTS = 8;
const INJECT_MAX_AGE = 0.25;

// A repeatable two-channel noise tile for both wind layers. Mips filter the
// finest ripples at grazing angles without extra per-frame simulation passes.
function createWindNoise() {
  const size = 128;
  const data = new Uint8Array(size * size * 2);
  let seed = 149;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = seed >>> 23;
  }
  const noise = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}

export default function WaterSurface({ shot }: { shot: Shot }) {
  const gl = useThree((state) => state.gl);
  const resolution = lightGraphics() ? 256 : 512;
  const simulating = useRef(false);
  const windNoise = useMemo(() => createWindNoise(), []);
  const displayMat = useRef<THREE.ShaderMaterial>(null);
  const pingPongRef = useRef(0);
  const prevPointer = useRef({ x: 0.5, y: 0.5 });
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
      new THREE.WebGLRenderTarget(resolution, resolution, options),
      new THREE.WebGLRenderTarget(resolution, resolution, options),
      new THREE.WebGLRenderTarget(resolution, resolution, options),
    ];
  }, [resolution]);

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
          uResolution: { value: new THREE.Vector2(resolution, resolution) },
          uViscosity: { value: SETTINGS.viscosity },
          uDecay: { value: SETTINGS.decay },
          uMouse: { value: new THREE.Vector2(0.5, 0.5) },
          uPrevMouse: { value: new THREE.Vector2(0.5, 0.5) },
          uRadius: { value: SETTINGS.scale },
          uIntensity: { value: SETTINGS.intensity },
          uMouseVelocity: { value: 0 },
          uInjects: {
            value: Array.from(
              { length: INJECT_SLOTS },
              () => new THREE.Vector4(0, 0, 0, 0)
            ),
          },
          uInjectCount: { value: 0 },
        },
      }),
    [resolution]
  );

  const simulationRef = useRef(simulation);
  const displayUniforms = useMemo(
    () => ({
      uDisplacement: { value: renderTargets[0].texture },
      uWind: { value: windNoise },
      uAge: { value: -2 },
      uFall: { value: 0 },
      uLive: { value: false },
      uRipples: { value: 0 },
      uResolution: { value: new THREE.Vector2(resolution, resolution) },
      uTime: { value: 0 },
      uDive: { value: 0 },
      uScroll: { value: 0 },
    }),
    [renderTargets, windNoise, resolution]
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
      windNoise.dispose();
      quadGeometry.dispose();
      simulation.dispose();
    };
  }, [renderTargets, quadGeometry, simulation, windNoise]);

  useFrame(() => {
    const t = performance.now() / 1000;
    const mat = displayMat.current;
    if (mat) {
      mat.uniforms.uAge.value = shot.time - IMPACT;
      mat.uniforms.uFall.value = shot.fall;
      mat.uniforms.uLive.value = experience.waterLive;
      mat.uniforms.uTime.value = t;
      mat.uniforms.uDive.value = experience.diveProgress;
      mat.uniforms.uScroll.value = experience.scrollY * 0.002;
    }

    experience.pruneRipples(t);
    experience.setWaveOffset(Math.sin(t * 0.55) * 6 + Math.sin(t * 0.23) * 3);

    const interactive = experience.waterLive || shot.time < 0;
    const remaining = interactive ? experience.rippleUntil - t * 1000 : 0;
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

    const mx = experience.pointer.x;
    const my = 1.0 - experience.pointer.y;
    const active = experience.pointer.active;

    const dx = mx - prevPointer.current.x;
    const dy = my - prevPointer.current.y;
    const velocity = active ? Math.hypot(dx, dy) : 0;
    if (!simulating.current) {
      // First contact starts at the pointer, never at the previous resting point.
      prevPointer.current.x = mx;
      prevPointer.current.y = my;
    }
    simulating.current = true;

    const fluidMaterial = simulationRef.current;
    fluidMaterial.uniforms.uMouse.value.set(mx, my);
    fluidMaterial.uniforms.uPrevMouse.value.set(
      prevPointer.current.x,
      prevPointer.current.y
    );
    fluidMaterial.uniforms.uMouseVelocity.value = velocity;

    const slots = fluidMaterial.uniforms.uInjects.value as THREE.Vector4[];
    let injectCount = 0;
    const seen = injected.current;

    for (const r of experience.ripples) {
      if (injectCount >= INJECT_SLOTS) break;
      const age = t - r.born;
      if (age < 0 || age > INJECT_MAX_AGE) continue;
      if (seen.has(r)) continue;
      seen.add(r);

      const ux = r.x;
      const uy = 1.0 - r.y;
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

    const current = pingPongRef.current;
    const prev = (current + 2) % 3;
    const next = (current + 1) % 3;

    fluidMaterial.uniforms.uPrevState.value = renderTargets[prev].texture;
    fluidMaterial.uniforms.uCurrentState.value = renderTargets[current].texture;

    gl.setRenderTarget(renderTargets[next]);
    gl.render(offscreenScene, offscreenCamera);
    gl.setRenderTarget(null);

    if (mat) {
      mat.uniforms.uDisplacement.value = renderTargets[next].texture;
    }

    pingPongRef.current = next;
    prevPointer.current.x = mx;
    prevPointer.current.y = my;
  });

  return (
    <mesh frustumCulled={false} renderOrder={-1}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={displayMat}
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
