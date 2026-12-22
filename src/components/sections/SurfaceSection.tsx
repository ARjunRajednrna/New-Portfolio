"use client";

import LiquidButton from "@/components/LiquidButton";
import { useDiveTransition } from "@/components/PageTransition";
import IstClock from "@/components/ui/IstClock";
import { profile } from "@/data/portfolioData";

export default function SurfaceSection() {
  const { diveTo } = useDiveTransition();
  return (
    <section id="surface" tabIndex={-1}>
      <div className="hero sea-section" data-swash-layer>
        <div className="tide-globe" aria-hidden="true">
          <div className="tide-globe__sea" />
          <i /><i /><i />
        </div>
        <div className="hero-content" data-refract>
          <div className="status-pill">
            {profile.available && <span className="status-pill__live">Available for work</span>}
            <IstClock />
          </div>
          <h1 className="display">
            Arjun
            <span className="display-sub">beneath the surface</span>
          </h1>
          <p className="lede">
            I build interactive websites with real-time graphics, fluid motion
            and a focus on the details you can feel.
          </p>
          <div className="hero-actions">
            <LiquidButton onDive={() => diveTo("/#depths")}>Dive into work</LiquidButton>
            <LiquidButton className="liquid-btn--ghost" onDive={() => diveTo("/#shore")}>Say hello</LiquidButton>
          </div>
        </div>
      </div>
    </section>
  );
}
