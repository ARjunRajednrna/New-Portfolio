"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import {
  splashFragmentShader,
  splashVertexShader,
} from "@/three/shaders/splashShaders";
import {
  DROP_SLOTS,
  RIPPLE_SLOTS,
  RIPPLE_SOURCES,
  computeSplashFrame,
  splashClock,
  splashReveal,
  syncSplashReveal,
} from "@/three/splash/choreography";

type Props = {
  /** Fires once the shader has compiled and real frames are on screen. */
  onReady: () => void;
};

/**
 * Procedural droplet impact — crown splash, Worthington jet, concentric
 * ripples. An expanding circular window (splashReveal) punches through so
 * the DOM under the transparent canvas can show through the splash.
 */
export default function SplashScene({ onReady }: Props) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const framesDrawn = useRef(0);

  const uniforms = useMemo(
    () => ({
      uRes: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uTau: { value: -10 },
      uExposure: { value: 0 },
      uDolly: { value: 0 },
      uMacro: { value: new THREE.Vector3(0, 0.26, 0) },
      uDrops: {
        value: Array.from({ length: DROP_SLOTS }, () => new THREE.Vector2()),
      },
      uStem: { value: new THREE.Vector4() },
      uSources: {
        value: Array.from({ length: RIPPLE_SLOTS }, (_, i) => {
          const [birth, strength] = RIPPLE_SOURCES[i] ?? [0, 0];
          return new THREE.Vector2(birth, strength);
        }),
      },
      uCoreTop: { value: 0 },
      uCoreActive: { value: 0 },
      uRevealRadius: { value: 0 },
      uRevealWidth: { value: 0.03 },
      uRevealStrength: { value: 0 },
      uCurtainAlpha: { value: 1 },
    }),
    []
  );

  useFrame(({ gl }) => {
    const mat = material.current;
    if (!mat) return;

    const u = mat.uniforms;
    syncSplashReveal(splashClock.t);
    const frame = computeSplashFrame(splashClock.t);

    gl.getDrawingBufferSize(bufferSize);
    u.uRes.value.copy(bufferSize);
    u.uTime.value = splashClock.t;
    u.uTau.value = frame.tau;
    u.uExposure.value = splashClock.exposure;
    u.uDolly.value = splashClock.dolly;
    u.uMacro.value.set(frame.macroAmp, frame.macroRadius, frame.macroBound);
    u.uStem.value.set(
      frame.stemTip,
      frame.stemBaseRadius,
      frame.stemTipRadius,
      frame.stemOn ? 1 : 0
    );
    u.uCoreTop.value = frame.coreTop;
    u.uCoreActive.value = frame.coreActive ? 1 : 0;
    u.uRevealRadius.value = splashReveal.radius;
    u.uRevealWidth.value = splashReveal.width;
    u.uRevealStrength.value = splashReveal.strength;
    u.uCurtainAlpha.value = splashReveal.alpha;

    const drops = u.uDrops.value as THREE.Vector2[];
    for (let i = 0; i < DROP_SLOTS; i++) {
      drops[i].set(frame.drops[i * 2], frame.drops[i * 2 + 1]);
    }

    framesDrawn.current += 1;
    if (framesDrawn.current === 3) onReady();
  });

  return (
    <mesh frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={material}
        vertexShader={splashVertexShader}
        fragmentShader={splashFragmentShader}
        uniforms={uniforms}
        transparent
        toneMapped={false}
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  );
}

const bufferSize = new THREE.Vector2();
