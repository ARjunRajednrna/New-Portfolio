"use client";

import { useState } from "react";
import LiquidButton from "@/components/LiquidButton";
import IstClock from "@/components/ui/IstClock";
import { profile, socials } from "@/data/portfolioData";
import { copyEmail } from "@/lib/actions";
import Bottle from "./Bottle";
import MessageDrawer from "./MessageDrawer";
import Tally from "./Tally";

export default function ShoreSection() {
  const [open, setOpen] = useState(false);
  return (
    <section id="shore" tabIndex={-1} aria-labelledby="shore-title">
      <div className="sea-section shore" data-swash-layer>
        <div className="sea-inner" data-refract>
          {/* The button below does the same, and says so. */}
          <button type="button" className="bottle" tabIndex={-1} aria-hidden="true" onClick={() => setOpen(true)}>
            <Bottle />
          </button>
          <h2 className="shore__title" id="shore-title">Back on <em>the shore</em></h2>
          <p className="lede">
            <Tally />Put a message in the bottle, and I’ll find it.
          </p>
          <div className="shore__actions">
            <LiquidButton onClick={() => setOpen(true)}>Write a message</LiquidButton>
            <LiquidButton className="liquid-btn--ghost" onClick={() => void copyEmail()}>Copy email</LiquidButton>
          </div>
          <footer className="shore__footer">
            <a href={`mailto:${profile.email}`}>{profile.email}</a>
            <IstClock />
            <nav aria-label="Social links">
              {socials.map(({ id, label, href }) => (
                <a key={id} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
              ))}
            </nav>
            <span className="shore__hint"><kbd>⌘ / Ctrl</kbd> <kbd>K</kbd> for shortcuts</span>
          </footer>
        </div>
      </div>
      <MessageDrawer open={open} onClose={() => setOpen(false)} />
    </section>
  );
}
