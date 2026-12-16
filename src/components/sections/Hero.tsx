"use client";

import { motion } from "motion/react";
import FloatingSection from "@/components/FloatingSection";
import LiquidButton from "@/components/LiquidButton";
import { useDiveTransition } from "@/components/PageTransition";

export default function Hero() {
  const { diveTo } = useDiveTransition();

  return (
    <FloatingSection className="hero" amplitude={1} phase={0}>
      <motion.div
        className="hero-content"
        initial={{ opacity: 0, y: 72 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1.4, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      >
        <p className="eyebrow">Personal portfolio</p>
        <h1 className="display">
          Arjun
          <span className="display-sub">beneath the surface</span>
        </h1>
        <p className="lede">
          Creative developer crafting immersive digital experiences — where
          motion, light, and code move like water.
        </p>
        <div className="hero-actions">
          <LiquidButton onDive={() => diveTo("/work")}>
            Dive into work
          </LiquidButton>
          <LiquidButton
            className="liquid-btn--ghost"
            onDive={() => diveTo("/contact")}
          >
            Say hello
          </LiquidButton>
        </div>
      </motion.div>
    </FloatingSection>
  );
}
