"use client";

import { Canvas } from "@react-three/fiber";
import { gsap } from "gsap";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useExperiencePhase } from "@/hooks/useExperiencePhase";
import { experience } from "@/lib/experience-store";
import SplashScene from "@/three/splash/SplashScene";
import {
  SPLASH_TIMING,
  SPLASH_TOTAL,
  splashClock,
  splashReveal,
} from "@/three/splash/choreography";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const SESSION_KEY = "droplet-splash-seen";
const MENU_SELECTOR = ".page-shell";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** `null` until the browser has answered (server render and hydration). */
function usePrefersReducedMotion(): boolean | null {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => null
  );
}

function wakeSiteWater() {
  experience.setWaterLive(true);
  experience.addRipple(0.5, 0.55, 0.95, 0.04);
  experience.addRipple(0.5, 0.55, 0.5, 0.065);
}

function finishSplash() {
  wakeSiteWater();
  experience.setPhase("ready");
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
}

function pickDpr() {
  const device = window.devicePixelRatio || 1;
  const budget = Math.sqrt(
    2_600_000 / (window.innerWidth * window.innerHeight)
  );
  return Math.max(0.6, Math.min(device, 1.5, budget));
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function SplashCanvas({ onReady }: { onReady: () => void }) {
  const [dpr] = useState(pickDpr);

  return (
    <Canvas
      dpr={dpr}
      gl={{
        antialias: false,
        alpha: true,
        premultipliedAlpha: false,
        depth: false,
        stencil: false,
        powerPreference: "high-performance",
      }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
      }}
      style={{ width: "100%", height: "100%", background: "transparent" }}
    >
      <SplashScene onReady={onReady} />
    </Canvas>
  );
}

/**
 * Procedural droplet splash gate.
 * Reuses the raymarched crown / jet / ripples, then opens a circular
 * clear window so the portfolio DOM shows through (reference look).
 * Append `?splash=1` to force replay within a session.
 */
export default function SplashScreen() {
  const phase = useExperiencePhase();
  const reducedMotion = usePrefersReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const waterWoken = useRef(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [boot, setBoot] = useState<{
    forcePlay: boolean;
    skip: boolean;
  } | null>(null);

  const playing =
    phase === "splash" &&
    reducedMotion === false &&
    boot !== null &&
    !boot.skip;
  const handleReady = useCallback(() => setSceneReady(true), []);

  const complete = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    const menu = document.querySelector(MENU_SELECTOR) as HTMLElement | null;
    if (menu) {
      menu.classList.remove("is-under-curtain", "is-waiting");
      menu.classList.add("is-ready");
      gsap.set(menu, { clearProps: "opacity,scale,y,transform" });
    }
    finishSplash();
  }, []);

  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).has("splash");
    let seen = false;
    try {
      if (forced) {
        sessionStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem("two-cam-water-splash-seen");
        sessionStorage.removeItem("ripple-splash-seen");
      } else {
        seen = sessionStorage.getItem(SESSION_KEY) === "1";
      }
    } catch {
      /* ignore */
    }

    if (forced) {
      finished.current = false;
      waterWoken.current = false;
      if (experience.phase !== "splash") {
        experience.setPhase("splash");
        experience.setWaterLive(false);
      }
    }

    if (seen && !forced) {
      finished.current = true;
      finishSplash();
      setBoot({ forcePlay: false, skip: true });
      return;
    }

    setBoot({ forcePlay: forced, skip: false });
  }, []);

  useEffect(() => {
    if (reducedMotion === true && boot && !boot.forcePlay) {
      complete();
    }
  }, [reducedMotion, boot, complete]);

  useEffect(() => {
    if (phase !== "splash") return;
    const html = document.documentElement;
    html.classList.add("is-splashing");
    return () => html.classList.remove("is-splashing");
  }, [phase]);

  useEffect(() => {
    if (!playing || sceneReady) return;

    let raf = 0;
    let waited = 0;
    let last = performance.now();
    const tick = (now: number) => {
      waited += Math.min(now - last, 100);
      last = now;
      if (waited > 6000) {
        complete();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(raf);
  }, [playing, sceneReady, complete]);

  // Wall-clock driven splash — no GSAP timeline (avoids kill/lag races).
  useEffect(() => {
    const overlay = root.current;
    if (!playing || !sceneReady || !overlay) return;

    const menu = document.querySelector(MENU_SELECTOR) as HTMLElement | null;
    let cancelled = false;
    let raf = 0;
    const t0 = performance.now();

    splashClock.t = 0;
    splashClock.exposure = 0;
    splashClock.dolly = 0;
    splashReveal.radius = 0;
    splashReveal.width = 0.028;
    splashReveal.strength = 0;
    splashReveal.alpha = 1;
    waterWoken.current = false;

    overlay.style.opacity = "1";
    if (menu) {
      menu.classList.add("is-under-curtain");
      menu.style.opacity = "0";
      menu.style.transform = "scale(0.92) translateY(28px)";
      menu.style.transformOrigin = "50% 42%";
    }

    const tick = (now: number) => {
      if (cancelled) return;

      const t = Math.min(SPLASH_TOTAL, (now - t0) / 1000);
      splashClock.t = t;
      splashClock.exposure = smoothstep(0, 1.25, t);
      splashClock.dolly = t / SPLASH_TOTAL;

      if (menu) {
        const rise = smoothstep(
          SPLASH_TIMING.windowAt + 0.12,
          SPLASH_TIMING.windowAt + 0.12 + SPLASH_TIMING.windowDuration * 0.95,
          t
        );
        menu.style.opacity = String(rise);
        const scale = 0.92 + 0.08 * rise;
        const y = 28 * (1 - rise);
        menu.style.transform = `scale(${scale}) translateY(${y}px)`;
      }

      if (t >= SPLASH_TIMING.windowAt + 0.2 && !waterWoken.current) {
        waterWoken.current = true;
        wakeSiteWater();
      }

      if (t >= SPLASH_TOTAL) {
        complete();
        return;
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [playing, sceneReady, complete]);

  if (phase !== "splash") return null;

  if (!boot || boot.skip) {
    return null;
  }

  if (reducedMotion === true && !boot.forcePlay) return null;

  return (
    <div
      ref={root}
      className={`splash-screen${sceneReady ? "" : " is-booting"}`}
      aria-hidden="true"
      role="presentation"
    >
      {playing ? <SplashCanvas onReady={handleReady} /> : null}
    </div>
  );
}
