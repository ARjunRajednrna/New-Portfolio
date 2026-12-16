"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { experience } from "@/lib/experience-store";

type Props = {
  children: ReactNode;
  className?: string;
  onDive?: () => void;
  onClick?: () => void;
  type?: "button" | "submit" | "reset";
  ariaLabel?: string;
};

export default function LiquidButton({
  children,
  className = "",
  onDive,
  onClick,
  type = "button",
  ariaLabel,
}: Props) {
  return (
    <motion.button
      type={type}
      aria-label={ariaLabel}
      className={`liquid-btn ${className}`}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 380, damping: 22 }}
      onHoverStart={(e) => {
        const el = e.currentTarget as HTMLElement;
        const rect = el.getBoundingClientRect();
        const nx = (rect.left + rect.width / 2) / window.innerWidth;
        const ny = (rect.top + rect.height / 2) / window.innerHeight;
        experience.addRipple(nx, ny, 0.35, 0.06);
      }}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = (rect.left + rect.width / 2) / window.innerWidth;
        const ny = (rect.top + rect.height / 2) / window.innerHeight;
        experience.addRipple(nx, ny, 0.75, 0.04);
        experience.addRipple(nx, ny, 0.35, 0.07);
        onClick?.();
        onDive?.();
      }}
    >
      <span className="liquid-btn__surface" />
      <span className="liquid-btn__label">{children}</span>
    </motion.button>
  );
}
