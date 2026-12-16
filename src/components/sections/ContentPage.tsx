"use client";

import { motion } from "motion/react";
import FloatingSection from "@/components/FloatingSection";
import type { ReactNode } from "react";

type Props = {
  eyebrow: string;
  title: string;
  lede: string;
  children?: ReactNode;
};

export default function ContentPage({
  eyebrow,
  title,
  lede,
  children,
}: Props) {
  return (
    <FloatingSection className="content-page" amplitude={0.85} phase={0.6}>
      <motion.div
        className="content-page__inner"
        initial={{ opacity: 0, y: 48 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
      >
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display display--page">{title}</h1>
        <p className="lede">{lede}</p>
        {children}
      </motion.div>
    </FloatingSection>
  );
}
