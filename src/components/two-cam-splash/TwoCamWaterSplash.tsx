"use client";

import { gsap } from "gsap";
import {
  Camera,
  Mesh,
  Plane,
  Program,
  RenderTarget,
  Renderer,
  Sphere,
  Transform,
  Triangle,
  Vec2,
} from "ogl";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRippleFBO, type RippleFBO } from "./rippleFBO";
import {
  dropletFragment,
  dropletVertex,
  meniscusFragment,
  meniscusVertex,
  reflectionFragment,
  reflectionVertex,
  waterFragment,
  waterVertex,
} from "./underwaterShaders";

const SESSION_KEY = "two-cam-water-splash-seen";
/** Deep navy-obsidian — never pure black (#07131F) */
const OBSIDIAN = [0.0275, 0.0745, 0.1216] as [number, number, number];
const HIGHLIGHT = [0.78, 0.94, 1.0] as [number, number, number];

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
    (opts?: {
      mark?: boolean;
      loseGl?: WebGLRenderingContext | WebGL2RenderingContext | null;
    }) => {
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
    let sceneTarget: RenderTarget | null = null;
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
    gl.clearColor(OBSIDIAN[0], OBSIDIAN[1], OBSIDIAN[2], 1);

    const assertProgram = (p: Program, name: string) => {
      const linked = gl.getProgramParameter(p.program, gl.LINK_STATUS);
      if (!linked) {
        throw new Error(
          `[TwoCamWaterSplash] ${name} shader failed to link: ${gl.getProgramInfoLog(p.program)}`
        );
      }
    };

    const scene = new Transform();
    const camera = new Camera(gl, { fov: 42, near: 0.08, far: 80 });
    // Camera 1 start — above the surface, centered on the fall axis
    camera.position.set(0, 3.5, 7);
    camera.lookAt([0, 0, 0]);

    let waterProgram: Program;
    let dropProgram: Program;
    let reflProgram: Program;
    let meniscusProgram: Program;
    let droplet: Mesh;
    let reflection: Mesh;
    let water: Mesh;
    let meniscusMesh: Mesh;
    let dropVisible = true;

    try {
      fbo = createRippleFBO(renderer);

      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      const dpr = renderer.dpr;
      sceneTarget = new RenderTarget(gl, {
        width: Math.floor(w * dpr),
        height: Math.floor(h * dpr),
        depth: true,
      });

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
          uShockWidth: { value: 0.022 },
          uShockStrength: { value: 0 },
          uCurtainAlpha: { value: 1 },
          uCrown: { value: 0 },
          uMeniscus: { value: 0 },
          uShaftStrength: { value: 0 },
        },
        transparent: true,
        cullFace: false,
        depthTest: true,
        depthWrite: false,
      });
      assertProgram(waterProgram, "water");
      water = new Mesh(gl, { geometry: waterGeo, program: waterProgram });
      water.rotation.x = -Math.PI / 2;
      water.setParent(scene);

      // ── Falling droplet — exact screen center (x=0, z=0) ─────
      const dropGeo = new Sphere(gl, {
        radius: 0.18,
        widthSegments: 48,
        heightSegments: 36,
      });
      dropProgram = new Program(gl, {
        vertex: dropletVertex,
        fragment: dropletFragment,
        uniforms: {
          uHighlight: { value: new Float32Array(HIGHLIGHT) },
          uObsidian: { value: new Float32Array(OBSIDIAN) },
          uOpacity: { value: 1 },
          uRes: { value: new Vec2(w * dpr, h * dpr) },
          tScene: { value: sceneTarget.texture },
          uHasScene: { value: 1 },
        },
        transparent: true,
        // Front faces only — back faces invert Fresnel and read as opaque matte
        cullFace: gl.BACK,
        depthTest: true,
        depthWrite: false,
      });
      dropProgram.setBlendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      assertProgram(dropProgram, "droplet");
      droplet = new Mesh(gl, { geometry: dropGeo, program: dropProgram });
      droplet.position.set(0, 2.55, 0);
      droplet.scale.set(1, 1, 1);
      droplet.setParent(scene);

      // ── Surface reflection disc under the droplet ────────────
      const reflGeo = new Plane(gl, { width: 1.2, height: 1.2 });
      reflProgram = new Program(gl, {
        vertex: reflectionVertex,
        fragment: reflectionFragment,
        uniforms: {
          uStrength: { value: 0 },
          uHighlight: { value: new Float32Array(HIGHLIGHT) },
          uObsidian: { value: new Float32Array(OBSIDIAN) },
        },
        transparent: true,
        cullFace: false,
        depthTest: true,
        depthWrite: false,
      });
      assertProgram(reflProgram, "reflection");
      reflection = new Mesh(gl, { geometry: reflGeo, program: reflProgram });
      reflection.rotation.x = -Math.PI / 2;
      reflection.position.set(0, 0.025, 0);
      reflection.scale.set(0.18, 0.18, 0.18);
      reflProgram.uniforms.uStrength.value = 0.2;
      reflection.setParent(scene);

      // ── Meniscus post composite ──────────────────────────────
      const meniscusGeo = new Triangle(gl);
      meniscusProgram = new Program(gl, {
        vertex: meniscusVertex,
        fragment: meniscusFragment,
        uniforms: {
          tMap: { value: sceneTarget.texture },
          uMeniscus: { value: 0 },
          uRes: { value: new Vec2(w * dpr, h * dpr) },
        },
        depthTest: false,
        depthWrite: false,
        transparent: true,
      });
      assertProgram(meniscusProgram, "meniscus");
      meniscusMesh = new Mesh(gl, {
        geometry: meniscusGeo,
        program: meniscusProgram,
      });
    } catch (err) {
      console.error("[TwoCamWaterSplash] scene setup failed", err);
      finish({ mark: false });
      return;
    }

    const camState: CamState = { y: 3.5, z: 7 };
    const shock = { radius: 0, width: 0.022, strength: 0 };
    const crown = { value: 0 };
    // Fall along the camera→origin ray so the drop stays at exact screen center
    // while the water plane stays in frame (lookAt origin the whole time).
    const dropY = { y: 2.55 };
    const dropStretch = { sx: 1, sy: 1 };
    const reflScale = { s: 0.18 };
    const reflStrength = { value: 0.2 };
    const underwater = { value: 0 };
    const curtain = { value: 1 };
    const meniscus = { value: 0 };
    const shafts = { value: 0 };

    /** Place droplet on the view ray through screen center (world origin). */
    const placeDropOnViewRay = (y: number) => {
      const camY = camState.y;
      const camZ = camState.z;
      const dy = 0 - camY;
      const dz = 0 - camZ;
      // Avoid division when camera is already underwater looking up
      if (Math.abs(dy) < 1e-4) {
        droplet.position.set(0, y, 0);
        return;
      }
      const t = (y - camY) / dy;
      const z = camZ + t * dz;
      droplet.position.set(0, y, z);
      reflection.position.set(0, 0.02, z * 0.15);
    };
    placeDropOnViewRay(dropY.y);

    const onResize = () => {
      if (!rootRef.current || !renderer || !sceneTarget) return;
      const rw = rootRef.current.clientWidth;
      const rh = rootRef.current.clientHeight;
      renderer.setSize(rw, rh);
      camera.perspective({ aspect: rw / Math.max(rh, 1) });
      const dw = Math.floor(rw * renderer.dpr);
      const dh = Math.floor(rh * renderer.dpr);
      sceneTarget.setSize(dw, dh);
      dropProgram.uniforms.uRes.value.set(dw, dh);
      meniscusProgram.uniforms.uRes.value.set(dw, dh);
      meniscusProgram.uniforms.tMap.value = sceneTarget.texture;
      dropProgram.uniforms.tScene.value = sceneTarget.texture;
    };
    window.addEventListener("resize", onResize);
    onResize();

    // ── GSAP choreography ──────────────────────────────────────
    // 0.0–0.85: Camera 1 watch + droplet plunge on the screen-center ray
    timeline.to(
      dropY,
      {
        y: 0.04,
        duration: 0.85,
        ease: "power3.in",
        onUpdate: () => {
          placeDropOnViewRay(dropY.y);
        },
      },
      0
    );
    // Vertical stretch as the drop accelerates
    timeline.to(
      dropStretch,
      {
        sx: 0.85,
        sy: 1.35,
        duration: 0.85,
        ease: "power3.in",
        onUpdate: () => {
          droplet.scale.set(dropStretch.sx, dropStretch.sy, dropStretch.sx);
        },
      },
      0
    );
    // Faint mirror reflection rises to meet at impact
    timeline.to(
      reflScale,
      {
        s: 0.9,
        duration: 0.85,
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
        duration: 0.85,
        ease: "power2.in",
        onUpdate: () => {
          reflProgram.uniforms.uStrength.value = reflStrength.value;
        },
      },
      0
    );

    // 0.85: Impact & crown splash + FBO impulse
    timeline.call(
      () => {
        dropVisible = false;
        droplet.position.y = -0.5;
        dropProgram.uniforms.uOpacity.value = 0;
        fbo?.inject(0.5, 0.5, 1.35, 0.055);
        fbo?.inject(0.5, 0.5, 0.55, 0.1);
      },
      undefined,
      0.85
    );
    timeline.fromTo(
      crown,
      { value: 0 },
      { value: 1, duration: 0.12, ease: "power2.out" },
      0.85
    );
    timeline.to(crown, { value: 0, duration: 0.28, ease: "power2.in" }, 0.97);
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
      0.85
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
      0.85
    );
    // 1.05–2.45: Surface dive — Camera 2 under the plane looking up
    // y crosses 0 around t ≈ 1.05 + 1.4 * (3.5/6) ≈ 1.87
    timeline.to(
      camState,
      {
        y: -2.5,
        z: 5.5,
        duration: 1.4,
        ease: "power2.inOut",
      },
      1.05
    );

    // 120ms optical meniscus blur + CA pulse at waterline
    timeline.fromTo(
      meniscus,
      { value: 0 },
      {
        value: 1,
        duration: 0.06,
        ease: "power2.out",
        onUpdate: () => {
          const v = meniscus.value;
          waterProgram.uniforms.uMeniscus.value = v;
          meniscusProgram.uniforms.uMeniscus.value = v;
        },
      },
      1.82
    );
    timeline.to(
      meniscus,
      {
        value: 0,
        duration: 0.06,
        ease: "power2.in",
        onUpdate: () => {
          const v = meniscus.value;
          waterProgram.uniforms.uMeniscus.value = v;
          meniscusProgram.uniforms.uMeniscus.value = v;
        },
      },
      1.88
    );

    timeline.to(
      underwater,
      {
        value: 1,
        duration: 0.5,
        ease: "sine.in",
        onUpdate: () => {
          waterProgram.uniforms.uUnderwater.value = underwater.value;
        },
      },
      1.2
    );
    timeline.to(
      shafts,
      {
        value: 1,
        duration: 0.55,
        ease: "sine.out",
        onUpdate: () => {
          waterProgram.uniforms.uShaftStrength.value = shafts.value;
        },
      },
      1.25
    );

    // Shockwave opens Snell's Window + DOM rises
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
      1.2
    );
    timeline.fromTo(
      shock,
      { radius: 0, strength: 0, width: 0.018 },
      {
        radius: 1.55,
        strength: 1.35,
        width: 0.042,
        duration: 1.3,
        ease: "power3.out",
      },
      1.2
    );
    timeline.to(
      shock,
      { strength: 0, duration: 0.45, ease: "power2.in" },
      2.15
    );

    // 2.5–3.1: Settle & cleanup
    const settle = { v: 0 };
    timeline.to(
      settle,
      {
        v: 1,
        duration: 0.6,
        ease: "power2.inOut",
        onUpdate: () => fbo?.setSettle(settle.v),
      },
      2.5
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
      2.65
    );
    timeline.call(
      () => {
        if (menu) menu.classList.remove("is-under-curtain");
        finish({ mark: true, loseGl: renderer?.gl ?? null });
      },
      undefined,
      3.1
    );

    // ── Render loop ────────────────────────────────────────────
    const tick = (t: number) => {
      if (disposed || !renderer || !fbo || !sceneTarget) return;
      raf = requestAnimationFrame(tick);

      camera.position.set(0, camState.y, camState.z);
      // Always aim at the impact point — drop rides the screen-center ray
      camera.lookAt([0, 0, 0]);

      waterProgram.uniforms.uTime.value = t * 0.001;
      waterProgram.uniforms.uCrown.value = crown.value;
      waterProgram.uniforms.uShockRadius.value = shock.radius;
      waterProgram.uniforms.uShockWidth.value = shock.width;
      waterProgram.uniforms.uShockStrength.value = shock.strength;
      waterProgram.uniforms.tHeight.value = fbo.texture.value;

      fbo.step();

      // Always clear to deep navy — never a black frame at the waterline
      const clearA = shock.radius > 0.02 ? 0 : 1;
      gl.clearColor(OBSIDIAN[0], OBSIDIAN[1], OBSIDIAN[2], clearA);

      // Pass 1: scene without droplet → refraction plate
      const prevVisible = droplet.visible;
      droplet.visible = false;
      renderer.render({ scene, camera, target: sceneTarget });
      droplet.visible = prevVisible && dropVisible;

      dropProgram.uniforms.tScene.value = sceneTarget.texture;
      dropProgram.uniforms.uHasScene.value = 1;
      meniscusProgram.uniforms.tMap.value = sceneTarget.texture;

      if (meniscus.value > 0.001) {
        // Pass 2: full scene into target, then meniscus composite to screen
        renderer.render({ scene, camera, target: sceneTarget });
        gl.clearColor(OBSIDIAN[0], OBSIDIAN[1], OBSIDIAN[2], clearA);
        renderer.render({ scene: meniscusMesh });
      } else {
        renderer.render({ scene, camera });
      }
    };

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
      sceneTarget = null;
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
      <canvas ref={canvasRef} className="two-cam-splash__canvas" />
    </div>
  );
}
