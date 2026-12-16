"use client";

import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useState } from "react";
import WaterSurface from "@/three/WaterSurface";

function SceneContent({ paused }: { paused: boolean }) {
  return (
    <>
      <color attach="background" args={["#020a10"]} />
      <WaterSurface paused={paused} />
    </>
  );
}

type Props = {
  /** Compiles and draws one frame, then idles (used while the splash plays). */
  paused?: boolean;
};

export default function WaterScene({ paused = false }: Props) {
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return (
    <Canvas
      camera={{ position: [0, 0, 5], fov: 50, near: 0.1, far: 100 }}
      dpr={mobile ? [1, 1.25] : [1, 1.75]}
      frameloop={paused ? "demand" : "always"}
      gl={{
        antialias: !mobile,
        alpha: true,
        powerPreference: "high-performance",
      }}
      style={{ width: "100%", height: "100%" }}
    >
      <Suspense fallback={null}>
        <SceneContent paused={paused} />
      </Suspense>
    </Canvas>
  );
}
