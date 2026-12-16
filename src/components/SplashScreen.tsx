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

/** Caps the pixel count so the shader stays smooth on large displays. */
function pickDpr() {
  const device = window.devicePixelRatio || 1;
  const budget = Math.sqrt(
    2_600_000 / (window.innerWidth * window.innerHeight)
  );
  return Math.max(0.6, Math.min(device, 1.5, budget));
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
        preserveDrawingBuffer: true,
      }}
      onCreated={({ gl }) => {
        // Transparent clear so the circular reveal can show the DOM beneath.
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

    if (forced && experience.phase !== "splash") {
      experience.setPhase("splash");
      experience.setWaterLive(false);
    }

    if (seen && !forced) {
      finishSplash();
      setBoot({ forcePlay: false, skip: true });
      return;
    }

    setBoot({ forcePlay: forced, skip: false });
  }, []);

  useEffect(() => {
    if (reducedMotion === true && boot && !boot.forcePlay) {
      finishSplash();
    }
  }, [reducedMotion, boot]);

  useEffect(() => {
    if (phase !== "splash") return;
    const html = document.documentElement;
    html.classList.add("is-splashing");
    return () => html.classList.remove("is-splashing");
  }, [phase]);

  // Failsafe if WebGL never becomes ready.
  useEffect(() => {
    if (!playing || sceneReady) return;

    let raf = 0;
    let waited = 0;
    let last = performance.now();
    const tick = (now: number) => {
      waited += Math.min(now - last, 100);
      last = now;
      if (waited > 6000) {
        finishSplash();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(raf);
  }, [playing, sceneReady]);

  // Timeline: droplet choreography → circular UI window → curtain dissolve.
  useEffect(() => {
    const overlay = root.current;
    if (!playing || !sceneReady || !overlay) return;

    let cancelled = false;
    const menu = document.querySelector(MENU_SELECTOR) as HTMLElement | null;
    const startedAt = performance.now();

    splashClock.t = 0;
    splashClock.exposure = 0;
    splashClock.dolly = 0;
    splashReveal.radius = 0;
    splashReveal.width = 0.028;
    splashReveal.strength = 0;
    splashReveal.alpha = 1;

    gsap.set(overlay, { opacity: 1 });
    if (menu) {
      gsap.set(menu, {
        opacity: 0,
        scale: 0.92,
        y: 28,
        transformOrigin: "50% 42%",
      });
      menu.classList.add("is-under-curtain");
    }

    const tl = gsap.timeline({
      // Keep duration locked even if property tweens overwrite each other.
      defaults: { overwrite: false },
      onComplete: () => {
        if (cancelled) return;
        if (menu) {
          menu.classList.remove("is-under-curtain", "is-waiting");
          menu.classList.add("is-ready");
          gsap.set(menu, { clearProps: "opacity,scale,y,transform" });
        }
        finishSplash();
      },
    });

    // Anchor the timeline length explicitly.
    tl.to({}, { duration: SPLASH_TOTAL }, 0);

    tl.to(
      splashClock,
      { t: SPLASH_TOTAL, duration: SPLASH_TOTAL, ease: "none", overwrite: false },
      0
    );
    tl.to(
      splashClock,
      { exposure: 1, duration: 1.25, ease: "power2.out", overwrite: false },
      0
    );
    tl.to(
      splashClock,
      {
        dolly: 1,
        duration: SPLASH_TOTAL,
        ease: "sine.inOut",
        overwrite: false,
      },
      0
    );

    // Open the clear window through the splash while the crown is still alive.
    tl.to(
      splashReveal,
      {
        radius: 0.38,
        width: 0.034,
        strength: 1.15,
        duration: SPLASH_TIMING.windowDuration,
        ease: "power3.out",
        overwrite: false,
      },
      SPLASH_TIMING.windowAt
    );
    tl.call(wakeSiteWater, undefined, SPLASH_TIMING.windowAt + 0.2);

    if (menu) {
      tl.to(
        menu,
        {
          opacity: 1,
          scale: 1,
          y: 0,
          duration: SPLASH_TIMING.windowDuration * 0.95,
          ease: "power2.out",
          overwrite: false,
        },
        SPLASH_TIMING.windowAt + 0.12
      );
    }

    // Expand the hole to the edges, then dissolve remaining water.
    tl.to(
      splashReveal,
      {
        radius: 1.55,
        width: 0.08,
        strength: 0.35,
        duration: SPLASH_TIMING.revealDuration,
        ease: "power2.inOut",
        overwrite: false,
      },
      SPLASH_TIMING.revealAt
    );
    tl.to(
      splashReveal,
      {
        alpha: 0,
        duration: SPLASH_TIMING.revealDuration * 0.85,
        ease: "power2.in",
        overwrite: false,
      },
      SPLASH_TIMING.revealAt + 0.2
    );

    overlay.dataset.splash = "droplet";
    overlay.dataset.splashTotal = String(SPLASH_TOTAL);
    overlay.dataset.splashStarted = String(startedAt);

    return () => {
      cancelled = true;
      tl.kill();
    };
  }, [playing, sceneReady]);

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
