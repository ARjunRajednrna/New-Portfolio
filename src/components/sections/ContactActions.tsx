"use client";

import LiquidButton from "@/components/LiquidButton";

export default function ContactActions() {
  return (
    <div className="contact-actions">
      <LiquidButton
        onClick={() => {
          window.location.href = "mailto:hello@example.com";
        }}
      >
        hello@example.com
      </LiquidButton>
    </div>
  );
}
