"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createWaterAudio } from "./ripple-splash/waterAudio";
import { BEADS } from "@/three/splash/crown";
import { IMPACT, SUBMERGE, diveTimeline, type Shot } from "@/three/splash/dive";

const SESSION_KEY = "portfolio-dive-seen";

// Beads that come down while the camera is still above water to hear them.
const LANDINGS = BEADS.hits.map((hit) => hit.z).filter((time) => time < SUBMERGE - IMPACT);

type Props = {
  shot: Shot;
  page: RefObject<HTMLDivElement | null>;
  warmed: boolean;
  reduced: boolean | null;
  onComplete: () => void;
};

export default function SplashScreen({ shot, page, warmed, reduced, onComplete }: Props) {
  const [audio] = useState(createWaterAudio);
  const [preloaded, setPreloaded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const displacement = useRef<SVGFEDisplacementMapElement>(null);
  const timeline = useRef<ReturnType<typeof diveTimeline> | null>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const ready = warmed && preloaded && reduced === false;

  const finish = useCallback(() => {
    timeline.current?.revert();
    timeline.current = null;
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // A blocked storage API should never block entry.
    }
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (reduced === null) return;
    const params = new URLSearchParams(window.location.search);
    const replay = params.has("replay") || params.get("splash") === "1";
    let seen = false;
    try {
      seen = sessionStorage.getItem(SESSION_KEY) === "1";
    } catch {
      // Private browsing: allow a normal first visit.
    }
    if (reduced || (seen && !replay)) {
      onComplete();
      return;
    }
    const html = document.documentElement;
    html.classList.add("is-splashing");
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4500);
    Promise.allSettled([document.fonts.ready, audio.preload(controller.signal)]).then(() => {
      if (active) setPreloaded(true);
    });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
      html.classList.remove("is-splashing");
      timeline.current?.revert();
      timeline.current = null;
      audio.dispose();
    };
  }, [audio, onComplete, reduced]);

  function start() {
    if (!ready || timeline.current || !page.current || !displacement.current) return;
    audio.setEnabled(!muted);
    setPlaying(true);
    skip.current?.focus({ preventScroll: true });
    timeline.current = diveTimeline(
      shot, page.current, displacement.current,
      () => audio.plunk(LANDINGS), audio.underwater, finish
    );
    timeline.current.play();
  }

  return (
    <div className="splash-screen dive-intro" role="group" aria-label="Portfolio intro">
      <svg width="0" height="0" aria-hidden="true">
        <filter id="dive-refraction" x="-10%" y="-15%" width="120%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency=".008 .065" numOctaves="1" result="waves" />
          <feDisplacementMap ref={displacement} in="SourceGraphic" in2="waves"
            scale="52" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      {!playing && (
        <button type="button" className="dive-start" disabled={!ready} onClick={start}>
          {ready ? "Dive in" : "Preparing water"}
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3v15m-6-6 6 6 6-6M4 21h16" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
      )}
      <div className="dive-controls">
        <button type="button" onClick={() => {
          if (playing) audio.setEnabled(muted);
          setMuted(!muted);
        }}>
          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
            <path d={muted ? "M2 10h16" : "M2 8v4m4-8v12m4-14v16m4-12v8m4-6v4"}
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          {muted ? "Unmute" : "Mute"}
        </button>
        <button type="button" ref={skip} onClick={finish}>Skip</button>
      </div>
    </div>
  );
}
