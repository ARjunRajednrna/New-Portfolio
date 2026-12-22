"use client";

import { useState } from "react";
import LiquidButton from "@/components/LiquidButton";
import IstClock from "@/components/ui/IstClock";
import { profile, socials } from "@/data/portfolioData";
import { copyEmail } from "@/lib/actions";
import MessageDrawer from "./MessageDrawer";

export default function ShoreSection() {
  const [open, setOpen] = useState(false);
  return (
    <section id="shore" tabIndex={-1} aria-labelledby="shore-title">
      <div className="sea-section shore" data-swash-layer>
        <div className="sea-inner" data-refract>
          <h2 className="shore__title" id="shore-title">Hire me to make <em>waves.</em></h2>
          <p className="lede">
            I’m open to full-time roles and freelance projects. Tell me what you’re building.
          </p>
          <div className="shore__actions">
            <LiquidButton onClick={() => setOpen(true)}>Send a message</LiquidButton>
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
