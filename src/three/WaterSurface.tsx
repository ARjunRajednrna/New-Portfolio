"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { experience } from "@/lib/experience-store";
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
  distortionStrength: 0.065,
  aberration: 0.004,
  lightIntensity: 0.18,
  specularPower: 7.2,
} as const;

const RESOLUTION = 512;
const INJECT_SLOTS = 8;
const INJECT_MAX_AGE = 0.08;

type Props = {
  paused?: boolean;
};

export default function WaterSurface({ paused = false }: Props) {
  const { gl, viewport } = useThree();
  const displayMat = useRef<THREE.ShaderMaterial>(null);
  const pingPongRef = useRef(0);
  const prevPointer = useRef({ x: 0.5, y: 0.5 });
  const injectedIds = useRef(new Set<number>());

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
      new THREE.WebGLRenderTarget(RESOLUTION, RESOLUTION, options),
      new THREE.WebGLRenderTarget(RESOLUTION, RESOLUTION, options),
      new THREE.WebGLRenderTarget(RESOLUTION, RESOLUTION, options),
    ];
  }, []);

  const quadGeometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  const offscreenScene = useMemo(() => new THREE.Scene(), []);
  const offscreenCamera = useMemo(
    () => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    []
  );

  const fluidMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: quadVertexShader,
        fragmentShader: fluidUpdateShader,
        uniforms: {
          uPrevState: { value: null },
          uCurrentState: { value: null },
          uResolution: { value: new THREE.Vector2(RESOLUTION, RESOLUTION) },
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
    []
  );

  const displayUniforms = useMemo(
    () => ({
      uDisplacement: { value: renderTargets[0].texture },
      uDistortionStrength: { value: SETTINGS.distortionStrength },
      uAberration: { value: SETTINGS.aberration },
      uLightIntensity: { value: SETTINGS.lightIntensity },
      uSpecularPower: { value: SETTINGS.specularPower },
      uResolution: { value: new THREE.Vector2(RESOLUTION, RESOLUTION) },
      uTime: { value: 0 },
      uDive: { value: 0 },
      uScroll: { value: 0 },
      uDeepColor: { value: new THREE.Color("#02141c") },
      uShallowColor: { value: new THREE.Color("#0e6a7e") },
      uHighlight: { value: new THREE.Color("#a8e4f0") },
    }),
    [renderTargets]
  );

  useEffect(() => {
    renderTargets.forEach((rt) => {
      gl.setRenderTarget(rt);
      gl.setClearColor(0x000000, 0);
      gl.clear();
    });
    gl.setRenderTarget(null);
  }, [gl, renderTargets]);

  useEffect(() => {
    const mesh = new THREE.Mesh(quadGeometry, fluidMaterial);
    offscreenScene.add(mesh);
    return () => {
      offscreenScene.remove(mesh);
    };
  }, [quadGeometry, fluidMaterial, offscreenScene]);

  useEffect(() => {
    return () => {
      renderTargets.forEach((rt) => rt.dispose());
      quadGeometry.dispose();
      fluidMaterial.dispose();
    };
  }, [renderTargets, quadGeometry, fluidMaterial]);

  useFrame(() => {
    const t = performance.now() / 1000;
    experience.pruneRipples(t);
    experience.setWaveOffset(Math.sin(t * 0.55) * 6 + Math.sin(t * 0.23) * 3);

    const mat = displayMat.current;
    if (mat) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uDive.value = experience.diveProgress;
      mat.uniforms.uScroll.value = experience.scrollY * 0.002;
    }

    if (paused) return;

    const mx = experience.pointer.x;
    const my = 1.0 - experience.pointer.y;
    const active = experience.pointer.active;

    const dx = mx - prevPointer.current.x;
    const dy = my - prevPointer.current.y;
    const velocity = active ? Math.hypot(dx, dy) : 0;

    fluidMaterial.uniforms.uViscosity.value = SETTINGS.viscosity;
    fluidMaterial.uniforms.uDecay.value = SETTINGS.decay;
    fluidMaterial.uniforms.uRadius.value = SETTINGS.scale;
    fluidMaterial.uniforms.uIntensity.value = SETTINGS.intensity;
    fluidMaterial.uniforms.uMouse.value.set(mx, my);
    fluidMaterial.uniforms.uPrevMouse.value.set(
      prevPointer.current.x,
      prevPointer.current.y
    );
    fluidMaterial.uniforms.uMouseVelocity.value = velocity;

    const slots = fluidMaterial.uniforms.uInjects.value as THREE.Vector4[];
    let injectCount = 0;
    const seen = injectedIds.current;

    for (const r of experience.ripples) {
      if (injectCount >= INJECT_SLOTS) break;
      const age = t - r.born;
      if (age < 0 || age > INJECT_MAX_AGE) continue;
      const id = Math.round(r.born * 1000);
      if (seen.has(id)) continue;
      seen.add(id);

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

    // Bound the set so it does not grow forever
    if (seen.size > 64) seen.clear();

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
    <mesh scale={[viewport.width, viewport.height, 1]}>
      <planeGeometry args={[1, 1, 1, 1]} />
      <shaderMaterial
        ref={displayMat}
        vertexShader={waterVertexShader}
        fragmentShader={waterFragmentShader}
        uniforms={displayUniforms}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
}
