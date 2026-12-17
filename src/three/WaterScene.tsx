"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import DiveEffects from "./splash/DiveEffects";
import type { Shot } from "./splash/dive";
import WaterSurface from "@/three/WaterSurface";

type Props = {
  shot: Shot;
  onReady: () => void;
};

function SceneContent({ shot, onReady }: Props) {
  const frames = useRef(0);
  useFrame(() => {
    // All three materials draw even when the splash geometry is collapsed.
    if (++frames.current === 3) onReady();
  });
  return (
    <>
      <DiveEffects shot={shot} />
      <WaterSurface shot={shot} />
    </>
  );
}

export default function WaterScene({ shot, onReady }: Props) {
  const budget = Math.sqrt(1_850_000 / (window.innerWidth * window.innerHeight));
  return (
    <Canvas
      camera={{ position: [0, 3.4, 3.4], fov: 60, near: 0.025, far: 60 }}
      dpr={Math.min(window.devicePixelRatio || 1, 1.5, budget)}
      gl={{
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
      }}
      style={{ width: "100%", height: "100%" }}
    >
      <SceneContent shot={shot} onReady={onReady} />
    </Canvas>
  );
}
