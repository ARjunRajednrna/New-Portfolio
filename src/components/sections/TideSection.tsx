"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import CodeBlock from "@/components/ui/CodeBlock";
import { capabilities, pipeline, uptime } from "@/data/portfolioData";
import LiveTelemetry from "./LiveTelemetry";

export default function TideSection() {
  const [active, setActive] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef(0);
  const current = capabilities[active];

  useGSAP(() => {
    if (shown.current === active) return;
    const direction = active > shown.current ? 1 : -1;
    shown.current = active;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(panel.current!.children,
      { x: 34 * direction, opacity: 0, filter: "blur(8px)" },
      { x: 0, opacity: 1, filter: "blur(0px)", duration: 0.6, stagger: 0.06, ease: "power3.out", clearProps: "all" });
  }, { dependencies: [active], scope: panel });

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const count = capabilities.length;
    let next: number;
    if (event.key === "ArrowRight") next = (active + 1) % count;
    else if (event.key === "ArrowLeft") next = (active + count - 1) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else return;
    event.preventDefault();
    setActive(next);
    event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[next].focus();
  }

  return (
    <section id="tide" tabIndex={-1} aria-labelledby="tide-title">
      <div className="sea-section" data-swash-layer>
        <div className="sea-inner" data-refract>
          <h2 className="sea-title" id="tide-title">Built to <em>hold pressure</em></h2>
          <div className="tide-tabs" role="tablist" aria-label="Engineering" onKeyDown={onKeyDown}>
            {capabilities.map(({ id, tab }, index) => (
              <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls="tide-panel"
                aria-selected={index === active} tabIndex={index === active ? 0 : -1}
                onClick={() => setActive(index)}>
                <span>0{index + 1} /</span> {tab}
              </button>
            ))}
          </div>
          <div className="tide-grid">
            <div ref={panel} id="tide-panel" className="tide-panel glass" role="tabpanel"
              aria-labelledby={`tab-${current.id}`} tabIndex={0}>
              <div className="tide-panel__intro">
                <h3>{current.title}</h3>
                <p>{current.description}</p>
              </div>
              {current.sample ? <CodeBlock sample={current.sample} /> : (
                <div className="pipeline">
                  <ol>
                    {pipeline.map(({ step, command }) => (
                      <li key={step}><span>{step}</span><code>{command}</code><small>Passed</small></li>
                    ))}
                  </ol>
                  <p><strong>{uptime}</strong> uptime</p>
                </div>
              )}
            </div>
            <LiveTelemetry />
          </div>
        </div>
      </div>
    </section>
  );
}
