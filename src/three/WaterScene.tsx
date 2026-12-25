"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HalfFloatType, Mesh, Points, WebGLRenderTarget, type DataTexture, type Object3D } from "three";
import { experience } from "@/lib/experience-store";
import { createSwashPass, prepareSwash } from "@/components/webgl/swashPass";
import { needsOverlay, swash } from "@/components/webgl/swashStore";
import { grasp, whirl } from "@/components/webgl/whirlStore";
import { lightGraphics } from "@/surge/surgePass";
import DiveEffects from "./splash/DiveEffects";
import type { Shot } from "./splash/dive";
import { MIRROR_LAYER, loadCliff, type Cliff } from "./splash/cliff";
import { loadDiver, type Diver } from "./splash/diver";
import WaterSurface from "@/three/WaterSurface";
import { createWindNoise } from "@/three/windNoise";

/** Quarter seconds to wait for a model before going on without it. Counted in
 *  ticks, so time in which the page was blocked does not use up the wait. */
const PATIENCE = 48;

/** Undefined while loading, null when it never came. */
function useModel<T extends { group: Object3D; dispose: () => void }>(
  load: ((wind: DataTexture) => Promise<T | null>) | null,
  wind: DataTexture,
  compile: (group: Object3D) => Promise<unknown>
) {
  const [model, setModel] = useState<T | null>();
  useEffect(() => {
    if (!load) return;
    let waiting = true;
    const settle = (next: T | null) => {
      clearInterval(timer);
      if (waiting) setModel(next);
      else next?.dispose();
      waiting = false;
    };
    let ticks = 0;
    const timer = window.setInterval(() => {
      if (++ticks === PATIENCE) settle(null);
    }, 250);
    void load(wind).then(async (next) => {
      if (next) await compile(next.group);
      settle(next);
    });
    return () => {
      clearInterval(timer);
      waiting = false;
    };
  }, [load, wind, compile]);
  useEffect(() => () => model?.dispose(), [model]);
  return model;
}

type Props = {
  shot: Shot;
  onReady: () => void;
  live: boolean;
};

function SceneContent({ shot, onReady, live }: Props) {
  const frames = useRef(0);
  const drawn = useRef(false);
  const wind = useMemo(() => createWindNoise(), []);
  useEffect(() => () => wind.dispose(), [wind]);
  const renderer = useThree(state => state.gl);
  const scene = useThree(state => state.scene);
  const camera = useThree(state => state.camera);
  // Shaders are built side by side in the background, and nothing is drawn with
  // one before it is done: drawing would wait for them, one after another.
  const compile = useCallback((group: Object3D) => {
    const jobs: Promise<unknown>[] = [];
    // What the water reflects is drawn into a target of its own, in linear light.
    const reflection = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    group.traverse((object) => {
      if (!(object instanceof Mesh || object instanceof Points)) return;
      renderer.setRenderTarget(object.layers.isEnabled(MIRROR_LAYER) ? reflection : null);
      jobs.push(renderer.compileAsync(object, camera, scene));
    });
    renderer.setRenderTarget(null);
    return Promise.all(jobs).finally(() => reflection.dispose());
  }, [renderer, camera, scene]);
  const [water, setWater] = useState(false);
  useEffect(() => {
    let wanted = true;
    void renderer.compileAsync(scene, camera).then(() => {
      if (wanted) setWater(true);
    });
    return () => {
      wanted = false;
    };
  }, [renderer, scene, camera]);
  const diver = useModel<Diver>(loadDiver, wind, compile);
  // Only the dive needs the cliff; later visits go straight to the page.
  const cliff = useModel<Cliff>(live ? null : loadCliff, wind, compile);
  const complete = diver !== undefined && cliff !== undefined;
  const advance = useThree(state => state.advance);
  const overlay = useRef<ReturnType<typeof createSwashPass> | null>(null);
  useEffect(() => {
    let wanted = true;
    void prepareSwash(renderer.getContext() as WebGL2RenderingContext).then((release) => {
      if (wanted) {
        renderer.resetState();
        overlay.current = createSwashPass(renderer.domElement);
        renderer.resetState();
      }
      release();
    });
    return () => {
      wanted = false;
      overlay.current?.dispose();
      overlay.current = null;
    };
  }, [renderer]);

  useEffect(() => {
    if (!live) return;
    const lite = lightGraphics();
    let last = 0;
    let id = 0;
    function tick(now: number) {
      const active = now < experience.rippleUntil || needsOverlay();
      // The pointer is drawn here, so every frame counts until it has settled.
      const leading = swash.on || swash.tumbling || whirl.on || grasp.on || now - experience.pointerMovedAt < 900;
      const fps = leading ? (lite ? 60 : Infinity) : active ? (lite ? 30 : 60) : (lite ? 24 : 30);
      if (now - last >= 1000 / fps - 1) {
        // At once: asking for a frame would show the pointer one frame late.
        advance(now);
        last = now;
      }
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [advance, live]);

  useFrame(({ gl, scene, camera }) => {
    if (!water || !(live || complete)) return;
    if (!drawn.current) {
      drawn.current = true;
      gl.domElement.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: "ease-out" });
    }
    gl.render(scene, camera);
    if (live && overlay.current && needsOverlay()) {
      overlay.current.draw(performance.now() / 1000);
      gl.resetState();
      // The waves roll over the page, not over its pointer, and he rides them.
      if (experience.pointer.mouse || swash.on || whirl.on) diver?.drawOver(gl, scene, camera);
    }
    if (complete && ++frames.current === 3) onReady();
  }, 1);
  return (
    <>
      <DiveEffects
        shot={shot} wind={wind}
        diver={water && diver ? diver : null} cliff={cliff ?? null}
      />
      <WaterSurface shot={shot} wind={wind} diver={diver ?? null} cliff={cliff ?? null} />
    </>
  );
}

export default function WaterScene({ shot, onReady, live }: Props) {
  const lite = lightGraphics();
  const budget = Math.sqrt((lite ? 650_000 : 1_850_000) / (window.innerWidth * window.innerHeight));
  return (
    <Canvas
      frameloop={live ? "demand" : "always"}
      camera={{ position: [-1.7, 2.8, 8.01], fov: 52, near: 0.025, far: 60 }}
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
