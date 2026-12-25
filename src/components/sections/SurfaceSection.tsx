"use client";

import LiquidButton from "@/components/LiquidButton";
import { useDiveTransition } from "@/components/PageTransition";
import IstClock from "@/components/ui/IstClock";
import { profile } from "@/data/portfolioData";

export default function SurfaceSection() {
  const { diveTo } = useDiveTransition();
  const [first, last] = profile.name.split(" ");
  return (
    <section id="surface" tabIndex={-1}>
      <div className="hero sea-section" data-swash-layer>
        {/* The splash may light it before React gets here. */}
        <div className="tide-globe" aria-hidden="true" suppressHydrationWarning>
          <div className="tide-globe__sea" />
          <i /><i /><i />
        </div>
        <div className="hero-content" data-refract>
          <div className="status-pill">
            <span>{profile.role}</span>
            <IstClock />
          </div>
          <h1 className="display">
            {first}
            <span className="display-last">{last}</span>
          </h1>
          <p className="lede">
            I build web apps from the database up to the screen. What I’ve made lies
            further down, in the dark. Take the lamp and go looking for it.
          </p>
          <div className="hero-actions">
            <LiquidButton onDive={() => diveTo("/#depths")}>Go deeper</LiquidButton>
            <LiquidButton className="liquid-btn--ghost" onDive={() => diveTo("/#shore")}>Say hello</LiquidButton>
          </div>
        </div>
      </div>
    </section>
  );
}
