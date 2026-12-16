"use client";

import { gsap } from "gsap";
import {
  Camera,
  Mesh,
  Plane,
  Program,
  Renderer,
  Sphere,
  Transform,
} from "ogl";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRippleFBO, type RippleFBO } from "./rippleFBO";
import {
  dropletFragment,
  dropletVertex,
  reflectionFragment,
  reflectionVertex,
  waterFragment,
  waterVertex,
} from "./underwaterShaders";

const SESSION_KEY = "two-cam-water-splash-seen";
const OBSIDIAN = [0.027, 0.043, 0.078] as [number, number, number];
const HIGHLIGHT = [0.72, 0.88, 1.0] as [number, number, number];

export type TwoCamWaterSplashProps = {
  onReveal?: () => void;
  onComplete?: () => void;
  forcePlay?: boolean;
  /** CSS selector for the DOM layer under the curtain (Hero / Dashboard). */
  menuSelector?: string;
  className?: string;
};

type CamState = { y: number; z: number };

function hasSeen() {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* private mode */
  }
}

/**
 * Awwwards-style two-camera 3D water splash.
 * Camera 1 plunges from above → impact → Camera 2 looks up from underwater
 * while a shockwave punches a clear opening onto the DOM menu beneath.
 */
export default function TwoCamWaterSplash({
  onReveal,
  onComplete,
  forcePlay = false,
  menuSelector = ".page-shell",
  className = "",
}: TwoCamWaterSplashProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onRevealRef = useRef(onReveal);
  const onCompleteRef = useRef(onComplete);
  const [visible, setVisible] = useState(true);
  const [boot, setBoot] = useState<{ skip: boolean } | null>(null);

  useEffect(() => {
    onRevealRef.current = onReveal;
    onCompleteRef.current = onComplete;
  }, [onReveal, onComplete]);

  useEffect(() => {
    setBoot({ skip: !forcePlay && hasSeen() });
  }, [forcePlay]);

  const finish = useCallback(
    (opts?: { mark?: boolean; loseGl?: WebGLRenderingContext | WebGL2RenderingContext | null }) => {
      if (opts?.mark !== false) markSeen();
      try {
        opts?.loseGl?.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        /* ignore */
      }
      setVisible(false);
      onCompleteRef.current?.();
    },
    []
  );

  useEffect(() => {
    if (!boot?.skip) return;
    const id = requestAnimationFrame(() => finish({ mark: true }));
    return () => cancelAnimationFrame(id);
  }, [boot, finish]);

  useEffect(() => {
    if (!boot || boot.skip || !visible) return;
    const mount = rootRef.current;
    const canvas = canvasRef.current;
    if (!mount || !canvas) return;

    let disposed = false;
    let raf = 0;
    let renderer: Renderer | null = null;
    let fbo: RippleFBO | null = null;
    const timeline = gsap.timeline({ paused: true });

    const menu = document.querySelector(menuSelector) as HTMLElement | null;
    if (menu) {
      gsap.set(menu, { opacity: 0, scale: 0.94, transformOrigin: "50% 40%" });
      menu.classList.add("is-under-curtain");
    }

    try {
      renderer = new Renderer({
        canvas,
        width: Math.max(1, mount.clientWidth),
        height: Math.max(1, mount.clientHeight),
        dpr: Math.min(window.devicePixelRatio || 1, 1.75),
        alpha: true,
        depth: true,
        antialias: true,
        powerPreference: "high-performance",
        premultipliedAlpha: false,
        webgl: 2,
      });
    } catch (err) {
      console.error("[TwoCamWaterSplash] WebGL init failed", err);
      finish({ mark: false });
      return;
    }

    const gl = renderer.gl;
    gl.clearColor(0.027, 0.043, 0.078, 1);

    const assertProgram = (p: Program, name: string) => {
      if (!p.uniformLocations) {
        throw new Error(`[TwoCamWaterSplash] ${name} shader failed to link`);
      }
    };

    const scene = new Transform();
    const camera = new Camera(gl, { fov: 42, near: 0.1, far: 80 });
    // Camera 1 start — above the surface
    camera.position.set(0, 3.5, 7);
    camera.lookAt([0, 0, 0]);

    let waterProgram: Program;
    let dropProgram: Program;
    let reflProgram: Program;
    let droplet: Mesh;
    let reflection: Mesh;
    let water: Mesh;

    try {
      fbo = createRippleFBO(renderer);

      // ── Horizontal XZ water plane (double-sided) ─────────────
      const waterGeo = new Plane(gl, {
        width: 48,
        height: 48,
        widthSegments: 128,
        heightSegments: 128,
      });
      waterProgram = new Program(gl, {
        vertex: waterVertex,
        fragment: waterFragment,
        uniforms: {
          tHeight: fbo.texture,
          uDisplace: { value: 0.55 },
          uObsidian: { value: new Float32Array(OBSIDIAN) },
          uHighlight: { value: new Float32Array(HIGHLIGHT) },
          uTime: { value: 0 },
          uUnderwater: { value: 0 },
          uShockCenter: { value: [0.5, 0.5] },
          uShockRadius: { value: 0 },
          uShockWidth: { value: 0.025 },
          uShockStrength: { value: 0 },
          uCurtainAlpha: { value: 1 },
          uCrown: { value: 0 },
        },
        transparent: true,
        // CRITICAL: keep the surface visible from above AND below
        cullFace: false,
        depthTest: true,
        depthWrite: false,
      });
      assertProgram(waterProgram, "water");
      water = new Mesh(gl, { geometry: waterGeo, program: waterProgram });
      water.rotation.x = -Math.PI / 2; // lay onto XZ
      water.setParent(scene);

      // ── Falling droplet ──────────────────────────────────────
      const dropGeo = new Sphere(gl, {
        radius: 0.18,
        widthSegments: 32,
        heightSegments: 24,
      });
      dropProgram = new Program(gl, {
        vertex: dropletVertex,
        fragment: dropletFragment,
        uniforms: {
          uHighlight: { value: new Float32Array(HIGHLIGHT) },
          uOpacity: { value: 1 },
        },
        transparent: true,
        cullFace: false,
        depthTest: true,
      });
      assertProgram(dropProgram, "droplet");
      droplet = new Mesh(gl, { geometry: dropGeo, program: dropProgram });
      droplet.position.set(0, 5, 0);
      droplet.setParent(scene);

      // ── Surface reflection disc under the droplet ────────────
      const reflGeo = new Plane(gl, { width: 1.2, height: 1.2 });
      reflProgram = new Program(gl, {
        vertex: reflectionVertex,
        fragment: reflectionFragment,
        uniforms: {
          uStrength: { value: 0 },
          uHighlight: { value: new Float32Array(HIGHLIGHT) },
        },
        transparent: true,
        cullFace: false,
        depthTest: true,
        depthWrite: false,
      });
      assertProgram(reflProgram, "reflection");
      reflection = new Mesh(gl, { geometry: reflGeo, program: reflProgram });
      reflection.rotation.x = -Math.PI / 2;
      reflection.position.set(0, 0.02, 0);
      reflection.scale.set(0.15, 0.15, 0.15);
      reflection.setParent(scene);
    } catch (err) {
      console.error("[TwoCamWaterSplash] scene setup failed", err);
      finish({ mark: false });
      return;
    }

    const camState: CamState = { y: 3.5, z: 7 };
    const shock = { radius: 0, width: 0.025, strength: 0 };
    const crown = { value: 0 };
    // Plain proxies — GSAP is unreliable against OGL Vec3 array subclasses
    const dropY = { y: 5 };
    const reflScale = { s: 0.15 };
    const reflStrength = { value: 0.05 };
    const underwater = { value: 0 };
    const curtain = { value: 1 };

    const onResize = () => {
      if (!rootRef.current || !renderer) return;
      const w = rootRef.current.clientWidth;
      const h = rootRef.current.clientHeight;
      renderer.setSize(w, h);
      camera.perspective({ aspect: w / h });
    };
    window.addEventListener("resize", onResize);
    onResize();

    // ── GSAP choreography ──────────────────────────────────────
    // 0.0–0.8: Camera 1 watch + Y-axis droplet plunge
    timeline.to(
      dropY,
      {
        y: 0,
        duration: 0.8,
        ease: "power3.in",
        onUpdate: () => {
          droplet.position.y = dropY.y;
        },
      },
      0
    );
    timeline.to(
      reflScale,
      {
        s: 0.85,
        duration: 0.8,
        ease: "power2.in",
        onUpdate: () => {
          reflection.scale.set(reflScale.s, reflScale.s, reflScale.s);
        },
      },
      0
    );
    timeline.to(
      reflStrength,
      {
        value: 0.95,
        duration: 0.8,
        ease: "power2.in",
        onUpdate: () => {
          reflProgram.uniforms.uStrength.value = reflStrength.value;
        },
      },
      0
    );

    // 0.8–1.0: Impact & crown splash + FBO impulse
    timeline.call(
      () => {
        droplet.position.y = -0.4;
        dropProgram.uniforms.uOpacity.value = 0;
        fbo?.inject(0.5, 0.5, 1.35, 0.055);
        fbo?.inject(0.5, 0.5, 0.55, 0.1);
      },
      undefined,
      0.8
    );
    timeline.fromTo(
      crown,
      { value: 0 },
      { value: 1, duration: 0.12, ease: "power2.out" },
      0.8
    );
    timeline.to(crown, { value: 0, duration: 0.28, ease: "power2.in" }, 0.92);
    timeline.to(
      reflStrength,
      {
        value: 0,
        duration: 0.25,
        ease: "power2.in",
        onUpdate: () => {
          reflProgram.uniforms.uStrength.value = reflStrength.value;
        },
      },
      0.8
    );
    timeline.to(
      reflScale,
      {
        s: 1.6,
        duration: 0.35,
        ease: "power2.out",
        onUpdate: () => {
          reflection.scale.set(reflScale.s, reflScale.s, reflScale.s);
        },
      },
      0.8
    );

    // 1.0–2.4: Surface dive — Camera 2 under the plane looking up
    timeline.to(
      camState,
      {
        y: -2.5,
        z: 5.5,
        duration: 1.4,
        ease: "power2.inOut",
      },
      1.0
    );
    timeline.to(
      underwater,
      {
        value: 1,
        duration: 0.55,
        ease: "sine.in",
        onUpdate: () => {
          waterProgram.uniforms.uUnderwater.value = underwater.value;
        },
      },
      1.15
    );

    // Shockwave opens the optical hole + DOM rises
    timeline.call(
      () => {
        onRevealRef.current?.();
        if (menu) {
          gsap.to(menu, {
            opacity: 1,
            scale: 1,
            duration: 1.15,
            ease: "power2.out",
          });
        }
      },
      undefined,
      1.15
    );
    timeline.fromTo(
      shock,
      { radius: 0, strength: 0, width: 0.02 },
      {
        radius: 1.55,
        strength: 1.25,
        width: 0.05,
        duration: 1.25,
        ease: "power3.out",
      },
      1.15
    );
    timeline.to(
      shock,
      { strength: 0, duration: 0.45, ease: "power2.in" },
      2.05
    );

    // 2.4–3.0: Settle & cleanup
    const settle = { v: 0 };
    timeline.to(
      settle,
      {
        v: 1,
        duration: 0.6,
        ease: "power2.inOut",
        onUpdate: () => fbo?.setSettle(settle.v),
      },
      2.4
    );
    timeline.to(
      curtain,
      {
        value: 0,
        duration: 0.35,
        ease: "power2.inOut",
        onUpdate: () => {
          waterProgram.uniforms.uCurtainAlpha.value = curtain.value;
        },
      },
      2.55
    );
    timeline.call(() => {
      if (menu) menu.classList.remove("is-under-curtain");
      finish({ mark: true, loseGl: renderer?.gl ?? null });
    }, undefined, 3.0);

    // ── Render loop — lookAt every frame (no gimbal flip) ───────
    const tick = (t: number) => {
      if (disposed || !renderer || !fbo) return;
      raf = requestAnimationFrame(tick);

      // Prevent camera gimbal lock through the surface plane
      camera.position.set(0, camState.y, camState.z);
      camera.lookAt([0, 0, 0]);

      waterProgram.uniforms.uTime.value = t * 0.001;
      waterProgram.uniforms.uCrown.value = crown.value;
      waterProgram.uniforms.uShockRadius.value = shock.radius;
      waterProgram.uniforms.uShockWidth.value = shock.width;
      waterProgram.uniforms.uShockStrength.value = shock.strength;
      waterProgram.uniforms.tHeight.value = fbo.texture.value;

      fbo.step();

      // Opaque clear until the shockwave opens — then let the DOM show through
      const clearA = shock.radius > 0.02 ? 0 : 1;
      gl.clearColor(0.027, 0.043, 0.078, clearA);
      renderer.render({ scene, camera });
    };

    // Drop the opaque boot fill once WebGL is painting the curtain
    mount.classList.remove("is-booting");

    raf = requestAnimationFrame(tick);
    timeline.play(0);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      timeline.kill();
      window.removeEventListener("resize", onResize);
      if (menu) {
        menu.classList.remove("is-under-curtain");
        gsap.set(menu, { clearProps: "opacity,transform,scale" });
      }
      fbo?.dispose();
      // loseContext only on successful finish; soft cleanup on unmount
    };
  }, [boot, visible, finish, menuSelector]);

  if (!boot || boot.skip || !visible) return null;

  return (
    <div
      ref={rootRef}
      className={`two-cam-splash is-booting ${className}`.trim()}
      data-two-cam-splash="1"
      aria-hidden="true"
      role="presentation"
    >
      <canvas
        ref={canvasRef}
        className="two-cam-splash__canvas"
      />
    </div>
  );
}
