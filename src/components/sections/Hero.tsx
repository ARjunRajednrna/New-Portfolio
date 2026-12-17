"use client";

import LiquidButton from "@/components/LiquidButton";
import { useDiveTransition } from "@/components/PageTransition";

export default function Hero() {
  const { diveTo } = useDiveTransition();

  return (
    <section className="hero sea-section" id="home" tabIndex={-1}>
      <div className="tide-globe" aria-hidden="true">
        <div className="tide-globe__sea" />
        <i /><i /><i />
      </div>
      <div className="hero-content" data-refract>
        <p className="eyebrow">Creative developer &nbsp; / &nbsp; Portfolio</p>
        <h1 className="display">
          Arjun
          <span className="display-sub">beneath the surface</span>
        </h1>
        <p className="lede">
          I build interactive websites with real-time graphics, fluid motion
          and a focus on the details you can feel.
        </p>
        <div className="hero-actions">
          <LiquidButton onDive={() => diveTo("/work")}>
            View projects ↓
          </LiquidButton>
          <LiquidButton
            className="liquid-btn--ghost"
            onDive={() => diveTo("/contact")}
          >
            Say hello ↗
          </LiquidButton>
        </div>
      </div>
    </section>
  );
}
