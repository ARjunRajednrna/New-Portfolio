"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { experience } from "@/lib/experience-store";
import { createSwashPass } from "@/components/webgl/swashPass";
import { needsOverlay } from "@/components/webgl/swashStore";
import { lightGraphics } from "@/surge/surgePass";
import DiveEffects from "./splash/DiveEffects";
import type { Shot } from "./splash/dive";
import WaterSurface from "@/three/WaterSurface";
import { createWindNoise } from "@/three/windNoise";

type Props = {
  shot: Shot;
  onReady: () => void;
  live: boolean;
};

function SceneContent({ shot, onReady, live }: Props) {
  const frames = useRef(0);
  const wind = useMemo(() => createWindNoise(), []);
  useEffect(() => () => wind.dispose(), [wind]);
  const renderer = useThree(state => state.gl);
  const invalidate = useThree(state => state.invalidate);
  const overlay = useRef<ReturnType<typeof createSwashPass> | null>(null);
  useEffect(() => {
    renderer.resetState();
    const pass = createSwashPass(renderer.domElement);
    overlay.current = pass;
    renderer.resetState();
    return () => {
      overlay.current = null;
      pass.dispose();
    };
  }, [renderer]);

  useEffect(() => {
    if (!live) return;
    const lite = lightGraphics();
    let last = 0;
    let id = 0;
    function tick(now: number) {
      const active = now < experience.rippleUntil || needsOverlay();
      const fps = active ? (lite ? 30 : 60) : (lite ? 15 : 24);
      if (now - last >= 1000 / fps - 1) {
        invalidate();
        last = now;
      }
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [invalidate, live]);

  useFrame(({ gl, scene, camera }) => {
    gl.render(scene, camera);
    if (live && overlay.current && needsOverlay()) {
      overlay.current.draw(performance.now() / 1000);
      gl.resetState();
    }
    if (++frames.current === 3) onReady();
  }, 1);
  return (
    <>
      <DiveEffects shot={shot} wind={wind} />
      <WaterSurface shot={shot} wind={wind} />
    </>
  );
}

export default function WaterScene({ shot, onReady, live }: Props) {
  const lite = lightGraphics();
  const budget = Math.sqrt((lite ? 650_000 : 1_850_000) / (window.innerWidth * window.innerHeight));
  return (
    <Canvas
      frameloop={live ? "demand" : "always"}
      camera={{ position: [0, 2.3, 3.98], fov: 46, near: 0.025, far: 60 }}
      dpr={Math.min(window.devicePixelRatio || 1, lite ? 1 : 1.5, budget)}
      gl={{
        antialias: !lite,
        alpha: true,
        powerPreference: lite ? "low-power" : "high-performance",
      }}
      style={{ width: "100%", height: "100%" }}
    >
      <SceneContent shot={shot} onReady={onReady} live={live} />
    </Canvas>
  );
}
