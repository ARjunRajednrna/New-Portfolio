"use client";

import { gsap } from "gsap";
import {
  Mesh,
  Program,
  Renderer,
  RenderTarget,
  Texture,
  Triangle,
  Vec2,
  type OGLRenderingContext,
} from "ogl";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { displayFragment, fluidFragment, quadVertex } from "./shaders";
import { createWaterAudio, type WaterAudioControls } from "./waterAudio";

const SESSION_KEY = "ripple-splash-seen";
const MIN_DURATION = 2.2;
const HEARTBEAT_MS = 2000;
const OBSIDIAN = [0.027, 0.043, 0.078] as [number, number, number]; // #070B14
const SIM_SIZE = 512;

export type RippleSplashProps = {
  /** Real asset loading progress 0–100. */
  progress?: number;
  /** Fired when the shockwave begins revealing content underneath. */
  onReveal?: () => void;
  /** Called once the curtain has fully revealed and disposed. */
  onComplete?: () => void;
  /** Force play even if sessionStorage says skip (useful in dev). */
  forcePlay?: boolean;
  className?: string;
  style?: CSSProperties;
};

type Sim = {
  renderer: Renderer;
  fluidProgram: Program;
  displayProgram: Program;
  fluidMesh: Mesh;
  displayMesh: Mesh;
  read: RenderTarget;
  write: RenderTarget;
  counterTexture: Texture;
  counterCanvas: HTMLCanvasElement;
  counterCtx: CanvasRenderingContext2D;
  mouse: Vec2;
  prevMouse: Vec2;
  lightDir: Vec2;
  audio: WaterAudioControls;
  disposed: boolean;
  settle: number;
  pulseStrength: number;
  lastHeartbeat: number;
  lastMoveAt: number;
  velocity: number;
};

function createTargets(gl: OGLRenderingContext, size: number) {
  const isWebgl2 = gl.renderer.isWebgl2;
  const halfExt = gl.renderer.extensions[
    "OES_texture_half_float"
  ] as { HALF_FLOAT_OES?: number } | undefined;

  let type: number = gl.UNSIGNED_BYTE;
  if (isWebgl2 && "HALF_FLOAT" in gl) {
    type = (gl as WebGL2RenderingContext).HALF_FLOAT;
  } else if (halfExt?.HALF_FLOAT_OES != null) {
    type = halfExt.HALF_FLOAT_OES;
  }

  const options = {
    width: size,
    height: size,
    type,
    format: gl.RGBA,
    internalFormat: isWebgl2
      ? type === gl.UNSIGNED_BYTE
        ? gl.RGBA
        : (gl as WebGL2RenderingContext).RGBA16F
      : gl.RGBA,
    minFilter: gl.LINEAR,
    magFilter: gl.LINEAR,
    wrapS: gl.CLAMP_TO_EDGE,
    wrapT: gl.CLAMP_TO_EDGE,
    depth: false,
  };

  return {
    read: new RenderTarget(gl, options),
    write: new RenderTarget(gl, options),
  };
}

function drawCounter(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  value: number,
  opacity: number
) {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (opacity <= 0.001) return;

  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const label = `${pct.toString().padStart(2, "0")}%`;

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const size = Math.min(w, h) * 0.18;
  ctx.font = `600 ${size}px ui-sans-serif, "Segoe UI", system-ui, sans-serif`;

  // Soft under-glow so refraction has density without a heavy card
  ctx.shadowColor = "rgba(180, 220, 255, 0.35)";
  ctx.shadowBlur = size * 0.35;
  ctx.lineWidth = Math.max(2, size * 0.035);
  ctx.strokeStyle = "rgba(244, 247, 251, 0.4)";
  ctx.strokeText(label, w * 0.5, h * 0.5);
  ctx.fillStyle = "#F4F7FB";
  ctx.fillText(label, w * 0.5, h * 0.5);
  ctx.restore();
}

function hasSeenSplash() {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markSplashSeen() {
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* private mode */
  }
}

/**
 * Awwwards-caliber Interactive Ripple Curtain splash.
 * OGL fluid FBO + GSAP choreography. No Three.js.
 */
export default function RippleSplash({
  progress = 0,
  onReveal,
  onComplete,
  forcePlay = false,
  className = "",
  style,
}: RippleSplashProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<Sim | null>(null);
  const rafRef = useRef(0);
  const progressRef = useRef({ display: 0, target: 0 });
  const exitStarted = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const onRevealRef = useRef(onReveal);
  const [soundOn, setSoundOn] = useState(false);
  const [visible, setVisible] = useState(true);
  const [readyGate, setReadyGate] = useState(false);
  const [skip, setSkip] = useState(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
    onRevealRef.current = onReveal;
  }, [onComplete, onReveal]);

  // Resolve session skip after mount so `forcePlay` / `?splash` win the race
  useEffect(() => {
    const shouldSkip = !forcePlay && hasSeenSplash();
    setSkip(shouldSkip);
    setReadyGate(true);
  }, [forcePlay]);

  const finish = useCallback((opts?: { markSeen?: boolean }) => {
    if (opts?.markSeen !== false) markSplashSeen();
    const sim = simRef.current;
    if (sim && !sim.disposed) {
      sim.disposed = true;
      cancelAnimationFrame(rafRef.current);
      sim.audio.dispose();
      try {
        sim.renderer.gl
          .getExtension("WEBGL_lose_context")
          ?.loseContext();
      } catch {
        /* ignore */
      }
      const canvas = sim.renderer.gl.canvas;
      canvas.remove();
      simRef.current = null;
    }
    setVisible(false);
    onCompleteRef.current?.();
  }, []);

  // Skip path — session already saw the curtain
  useEffect(() => {
    if (!readyGate || !skip) return;
    const id = requestAnimationFrame(() => finish());
    return () => cancelAnimationFrame(id);
  }, [readyGate, skip, finish]);

  // Sync external progress into GSAP-smoothed display value
  useEffect(() => {
    progressRef.current.target = Math.max(0, Math.min(100, progress));
  }, [progress]);

  // Minimum 2.2s fallback timer; real `progress` can pull ahead
  useEffect(() => {
    if (skip || exitStarted.current) return;

    const state = progressRef.current;
    const tween = gsap.to(state, {
      display: 100,
      duration: MIN_DURATION,
      ease: "power1.inOut",
      onUpdate: () => {
        state.display = Math.max(state.display, state.target);
      },
    });

    return () => {
      tween.kill();
    };
  }, [skip]);

  useEffect(() => {
    if (skip) return;
    const state = progressRef.current;
    if (state.target <= state.display) return;
    const tween = gsap.to(state, {
      display: state.target,
      duration: 0.35,
      ease: "power2.out",
      overwrite: "auto",
    });
    return () => {
      tween.kill();
    };
  }, [progress, skip]);

  // Boot WebGL scene
  useEffect(() => {
    if (!readyGate || skip) return;
    const mount = rootRef.current;
    const canvas = canvasRef.current;
    if (!mount || !canvas) return;

    let renderer: Renderer;
    try {
      renderer = new Renderer({
        canvas,
        width: Math.max(1, mount.clientWidth),
        height: Math.max(1, mount.clientHeight),
        dpr: Math.min(window.devicePixelRatio || 1, 1.75),
        alpha: true,
        depth: false,
        antialias: false,
        powerPreference: "high-performance",
        preserveDrawingBuffer: true,
        webgl: 2,
      });
    } catch (err) {
      console.error("[RippleSplash] WebGL init failed", err);
      finish({ markSeen: false });
      return;
    }
    const gl = renderer.gl;
    gl.clearColor(0.027, 0.043, 0.078, 1);

    const geometry = new Triangle(gl);
    let read: RenderTarget;
    let write: RenderTarget;
    try {
      ({ read, write } = createTargets(gl, SIM_SIZE));
    } catch {
      const opts = {
        width: SIM_SIZE,
        height: SIM_SIZE,
        type: gl.UNSIGNED_BYTE,
        format: gl.RGBA,
        internalFormat: gl.RGBA,
        minFilter: gl.LINEAR,
        magFilter: gl.LINEAR,
        wrapS: gl.CLAMP_TO_EDGE,
        wrapT: gl.CLAMP_TO_EDGE,
        depth: false,
      };
      read = new RenderTarget(gl, opts);
      write = new RenderTarget(gl, opts);
    }

    // Offscreen percentage texture
    const counterCanvas = document.createElement("canvas");
    counterCanvas.width = 1024;
    counterCanvas.height = 1024;
    const counterCtx = counterCanvas.getContext("2d", {
      alpha: true,
      willReadFrequently: false,
    });
    if (!counterCtx) {
      finish();
      return;
    }
    drawCounter(counterCtx, counterCanvas, 0, 1);
    const counterTexture = new Texture(gl, {
      image: counterCanvas,
      generateMipmaps: false,
      minFilter: gl.LINEAR,
      magFilter: gl.LINEAR,
      wrapS: gl.CLAMP_TO_EDGE,
      wrapT: gl.CLAMP_TO_EDGE,
      flipY: false,
    });
    counterTexture.needsUpdate = true;

    const mouse = new Vec2(0.5, 0.5);
    const prevMouse = new Vec2(0.5, 0.5);
    const lightDir = new Vec2(0.35, 0.55);

    const fluidProgram = new Program(gl, {
      vertex: quadVertex,
      fragment: fluidFragment,
      uniforms: {
        tHeight: { value: read.texture },
        uResolution: { value: new Vec2(SIM_SIZE, SIM_SIZE) },
        uMouse: { value: mouse },
        uPrevMouse: { value: prevMouse },
        uMouseVelocity: { value: 0 },
        uRadius: { value: 0.038 },
        uIntensity: { value: 0.38 },
        uViscosity: { value: 0.9 },
        uDecay: { value: 0.988 },
        uPulse: { value: new Vec2(0.5, 0.5) },
        uPulseStrength: { value: 0 },
        uGyroOffset: { value: 0 },
        uSettle: { value: 0 },
      },
    });

    const displayProgram = new Program(gl, {
      vertex: quadVertex,
      fragment: displayFragment,
      uniforms: {
        tHeight: { value: read.texture },
        tCounter: { value: counterTexture },
        uResolution: { value: new Vec2(SIM_SIZE, SIM_SIZE) },
        uTime: { value: 0 },
        uCounterOpacity: { value: 1 },
        uCurtainAlpha: { value: 1 },
        uShockCenter: { value: new Vec2(0.5, 0.5) },
        uShockRadius: { value: 0 },
        uShockWidth: { value: 0.02 },
        uShockStrength: { value: 0 },
        uLightDir: { value: lightDir },
        uObsidian: { value: new Float32Array(OBSIDIAN) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      cullFace: false,
    });

    if (!fluidProgram.uniformLocations || !displayProgram.uniformLocations) {
      console.error("[RippleSplash] Shader program failed to link");
      // Keep the curtain opaque CSS background; still hand off the site.
      finish({ markSeen: true });
      return;
    }

    const fluidMesh = new Mesh(gl, {
      geometry,
      program: fluidProgram,
      frustumCulled: false,
    });
    const displayMesh = new Mesh(gl, {
      geometry,
      program: displayProgram,
      frustumCulled: false,
    });

    const audio = createWaterAudio();

    const sim: Sim = {
      renderer,
      fluidProgram,
      displayProgram,
      fluidMesh,
      displayMesh,
      read,
      write,
      counterTexture,
      counterCanvas,
      counterCtx,
      mouse,
      prevMouse,
      lightDir,
      audio,
      disposed: false,
      settle: 0,
      pulseStrength: 0,
      lastHeartbeat: performance.now(),
      lastMoveAt: performance.now(),
      velocity: 0,
    };
    simRef.current = sim;

    const onPointer = (e: PointerEvent) => {
      if (sim.disposed || sim.settle > 0.5) return;
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = 1 - (e.clientY - rect.top) / rect.height;
      sim.prevMouse.copy(sim.mouse);
      sim.mouse.set(x, y);
      const dx = sim.mouse.x - sim.prevMouse.x;
      const dy = sim.mouse.y - sim.prevMouse.y;
      sim.velocity = Math.hypot(dx, dy);
      sim.lastMoveAt = performance.now();
      sim.audio.swish(sim.velocity * 8);
    };

    const onLeave = () => {
      sim.velocity = 0;
    };

    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });
    window.addEventListener("pointerleave", onLeave);

    // Gyroscope → gentle light / surface bias
    const onOrient = (e: DeviceOrientationEvent) => {
      if (sim.disposed) return;
      const beta = (e.beta ?? 0) / 180; // -1..1-ish
      const gamma = (e.gamma ?? 0) / 90;
      sim.lightDir.set(0.35 + gamma * 0.25, 0.55 + beta * 0.2);
      sim.fluidProgram.uniforms.uGyroOffset.value = gamma * 0.08;
    };
    window.addEventListener("deviceorientation", onOrient);

    const onResize = () => {
      if (!rootRef.current) return;
      renderer.setSize(rootRef.current.clientWidth, rootRef.current.clientHeight);
    };
    window.addEventListener("resize", onResize);
    onResize();

    let last = performance.now();
    const tick = (now: number) => {
      if (sim.disposed) return;
      rafRef.current = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      try {
        stepFrame(now, dt);
      } catch (err) {
        console.error("[RippleSplash] frame error", err);
        finish({ markSeen: false });
      }
    };

    const stepFrame = (now: number, dt: number) => {

      // Heartbeat pulse while idle
      if (
        now - sim.lastMoveAt > 900 &&
        now - sim.lastHeartbeat > HEARTBEAT_MS &&
        sim.settle < 0.1 &&
        !exitStarted.current
      ) {
        sim.lastHeartbeat = now;
        sim.pulseStrength = 0.22;
      }
      sim.pulseStrength = Math.max(0, sim.pulseStrength - dt * 1.6);

      const displayPct = Math.max(
        progressRef.current.display,
        progressRef.current.target
      );

      drawCounter(sim.counterCtx, sim.counterCanvas, displayPct, 1);
      sim.counterTexture.needsUpdate = true;

      // Fluid step
      sim.fluidProgram.uniforms.tHeight.value = sim.read.texture;
      sim.fluidProgram.uniforms.uMouseVelocity.value = sim.velocity;
      sim.fluidProgram.uniforms.uPulseStrength.value = sim.pulseStrength;
      sim.fluidProgram.uniforms.uSettle.value = sim.settle;
      sim.fluidProgram.uniforms.uPrevMouse.value = sim.prevMouse;
      sim.fluidProgram.uniforms.uMouse.value = sim.mouse;

      renderer.render({ scene: sim.fluidMesh, target: sim.write });
      // swap
      const tmp = sim.read;
      sim.read = sim.write;
      sim.write = tmp;

      sim.displayProgram.uniforms.tHeight.value = sim.read.texture;
      sim.displayProgram.uniforms.uTime.value = now * 0.001;
      sim.displayProgram.uniforms.uLightDir.value = sim.lightDir;

      gl.clearColor(0.027, 0.043, 0.078, 0);
      renderer.render({ scene: sim.displayMesh });

      // Decay velocity so trails fade when idle
      sim.velocity *= 0.85;
      sim.prevMouse.copy(sim.mouse);

      // Trip exit when we hit 100%
      if (displayPct >= 99.5 && !exitStarted.current) {
        exitStarted.current = true;
        try {
          runExit(sim);
        } catch (err) {
          console.error("[RippleSplash] exit failed", err);
          finish({ markSeen: true });
        }
      }
    };

    // Expose a tiny debug probe for manual verification
    (window as unknown as { __rippleSplash?: string }).__rippleSplash = "running";

    const runExit = (s: Sim) => {
      const uniforms = s.displayProgram.uniforms;
      const fluidUniforms = s.fluidProgram.uniforms;

      s.audio.droplet();

      const tl = gsap.timeline({
        onComplete: () => finish(),
      });

      // Fade counter
      tl.to(
        uniforms.uCounterOpacity,
        { value: 0, duration: 0.28, ease: "power2.in" },
        0
      );
      // Stillness
      tl.to({}, { duration: 0.15 });
      // Droplet impact stamp + wake underlying content
      tl.call(() => {
        s.pulseStrength = 1.15;
        fluidUniforms.uPulse.value.set(0.5, 0.5);
        onRevealRef.current?.();
      });
      // Multi-ring shockwave expands; curtain clears inside
      tl.fromTo(
        uniforms.uShockStrength,
        { value: 0 },
        { value: 1.35, duration: 0.12, ease: "power2.out" },
        ">-0.02"
      );
      tl.fromTo(
        uniforms.uShockRadius,
        { value: 0 },
        { value: 1.45, duration: 1.05, ease: "power3.out" },
        "<"
      );
      tl.to(
        uniforms.uShockWidth,
        { value: 0.055, duration: 0.35, ease: "sine.out" },
        "<"
      );
      tl.to(
        uniforms.uShockStrength,
        { value: 0, duration: 0.55, ease: "power2.in" },
        "-=0.45"
      );
      // Residual ripples settle
      tl.to(
        s,
        {
          settle: 1,
          duration: 1.5,
          ease: "power2.inOut",
          onUpdate: () => {
            fluidUniforms.uSettle.value = s.settle;
            fluidUniforms.uDecay.value = 0.988 - s.settle * 0.06;
          },
        },
        "-=1.0"
      );
      tl.to(
        uniforms.uCurtainAlpha,
        { value: 0, duration: 0.4, ease: "power2.inOut" },
        "-=1.2"
      );
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("deviceorientation", onOrient);
      window.removeEventListener("resize", onResize);
      // Soft dispose for React Strict Mode remounts — full loseContext only in finish()
      if (simRef.current && !simRef.current.disposed) {
        simRef.current.disposed = true;
        simRef.current.audio.dispose();
        simRef.current = null;
      }
      const probe = window as unknown as { __rippleSplash?: string };
      if (probe.__rippleSplash === "running") probe.__rippleSplash = "cleaned";
    };
  }, [readyGate, skip, finish]);

  // Sound toggle
  useEffect(() => {
    simRef.current?.audio.setEnabled(soundOn);
  }, [soundOn]);

  if (!readyGate || skip || !visible) {
    return null;
  }

  return (
    <div
      ref={rootRef}
      className={`ripple-splash ${className}`.trim()}
      data-ripple-splash="1"
      style={style}
      aria-hidden="true"
      role="presentation"
    >
      <canvas ref={canvasRef} className="ripple-splash__canvas" />
      <button
        type="button"
        className={`ripple-splash__sound${soundOn ? " is-on" : ""}`}
        onClick={() => setSoundOn((v) => !v)}
        aria-label={soundOn ? "Mute splash sound" : "Enable splash sound"}
        aria-pressed={soundOn}
      >
        <span className="ripple-splash__sound-dot" />
        {soundOn ? "Sound On" : "Sound Off"}
      </button>
    </div>
  );
}
