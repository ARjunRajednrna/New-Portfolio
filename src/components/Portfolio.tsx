"use client";

import { useState } from "react";
import Hero from "./sections/Hero";
import ProjectShowcase from "./sections/ProjectShowcase";
import ContactActions from "./sections/ContactActions";
import { useDiveTransition } from "./PageTransition";
import ObsidianWaveTransition from "@/surge/ObsidianWaveTransition";
import { portfolioSurge } from "@/surge/surgePass";

const processSteps = [
  ["Map the story", "I start with the reader’s questions and sketch the shortest path from the first impression to the next action.", "Content · Wireframes"],
  ["Design the motion", "I prototype the key interaction before building the page. The same idea needs to read clearly on a phone and with motion turned off.", "Prototyping · GSAP"],
  ["Build the scene", "I pair semantic React components with shaders for the details that need real-time light, depth or distortion.", "Next.js · TypeScript · WebGL"],
  ["Test and refine", "I check keyboard navigation, contrast and frame times, then simplify the effects where they cost too much.", "Accessibility · Performance"],
];

export default function Portfolio() {
  const [step, setStep] = useState(0);
  const { diveTo } = useDiveTransition();
  return (
    <ObsidianWaveTransition host={portfolioSurge}>
      <Hero />
      <ProjectShowcase />
      <section id="about" className="sea-section" tabIndex={-1} aria-labelledby="about-title">
        <div className="sea-inner sea-pair" data-refract>
          <div>
            <p className="eyebrow">02 &nbsp; / &nbsp; About me</p>
            <h2 className="sea-title" id="about-title">Design in <em>motion.</em></h2>
            <p className="lede">I’m Arjun, a creative developer working across design systems, real-time graphics and editorial motion. I like interfaces that respond to how you move through them.</p>
          </div>
          <div className="sea-stack">
            <p className="eyebrow">My toolkit</p>
            <p>React <em>/</em> Next.js</p>
            <p>Three.js <em>/</em> OGL</p>
            <p>GSAP <em>/</em> Motion</p>
          </div>
        </div>
      </section>
      <section id="process" className="sea-section" tabIndex={-1} aria-labelledby="process-title">
        <div className="sea-inner" data-refract>
          <p className="eyebrow">03 &nbsp; / &nbsp; Process</p>
          <h2 id="process-title" className="sea-title">How I <em>build</em></h2>
          <div className="sea-pair">
            <div className="step-picker">
              {processSteps.map(([label], index) => (
                <button type="button" key={label} aria-pressed={step === index}
                  onClick={() => setStep(index)} aria-controls="step-description">
                  <small>0{index + 1}</small> {label} <span aria-hidden="true">↗</span>
                </button>
              ))}
            </div>
            <div className="step-description" id="step-description" aria-live="polite">
              <p className="eyebrow">0{step + 1} &nbsp; / &nbsp; {processSteps[step][0]}</p>
              <p>{processSteps[step][1]}</p>
              <small>{processSteps[step][2]}</small>
            </div>
          </div>
        </div>
      </section>
      <section id="contact" className="sea-section" tabIndex={-1} aria-labelledby="contact-title">
        <div className="sea-inner" data-refract>
          <p className="eyebrow">04 &nbsp; / &nbsp; Contact</p>
          <h2 className="sea-title" id="contact-title">Let’s make <em>waves.</em></h2>
          <p className="lede">Have a project in mind? Tell me what you’re building.</p>
          <ContactActions />
          <button type="button" className="back-to-top" onClick={() => diveTo("/")}>Back to the surface ↑</button>
        </div>
      </section>
    </ObsidianWaveTransition>
  );
}
