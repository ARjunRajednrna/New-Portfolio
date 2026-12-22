"use client";

import { useState } from "react";

export const projects = [
  {
    year: "2025", title: "Lumen Drift", type: "Interactive identity",
    note: "Interactive brand world with fluid WebGL transitions",
    detail: "A study in how a brand can move. Light trails carry the eye from one composition to the next without a hard cut.",
    tags: ["WebGL", "Motion", "Art direction"],
  },
  {
    year: "2024", title: "Harbor Atlas", type: "Editorial platform",
    note: "Spatial storytelling site for a coastal design studio",
    detail: "A coastal archive organized like a map. The work moves between a wide view of the shoreline and individual design stories.",
    tags: ["Spatial design", "Editorial", "Interaction"],
  },
  {
    year: "2024", title: "Cascade OS", type: "Product experience",
    note: "Product narrative with scroll-driven wave choreography",
    detail: "A product walkthrough built around scroll position. Layers of the interface separate, reveal their purpose, and come back together.",
    tags: ["Interface design", "Scroll", "Motion"],
  },
];

export function Artwork({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 500 350" fill="none" stroke="currentColor" aria-hidden="true">
      {index === 0 && Array.from({ length: 46 }, (_, i) => (
        <path key={i} opacity={.26+i*.014} strokeWidth="1.3"
          d={`M-15 ${80+3*i} C170 ${-50+9*i} 257 ${490-11*i} 515 ${115+3*i}`} />
      ))}
      {index === 1 && Array.from({ length: 32 }, (_, i) => (
        <path key={i} opacity=".6" transform={`translate(${i*11-74} ${i*2-90})`}
          d="M100 -40 C-130 130 155 150 98 249 S291 410 30 495" />
      ))}
      {index === 2 && Array.from({ length: 7 }, (_, i) => (
        <rect key={i} x="104" y="45" width="255" height="155" rx="22"
          transform={`translate(16 ${i*22}) skewY(-12) rotate(15 250 170)`}
          fill="#15314a" fillOpacity=".74" strokeWidth="1.5" />
      ))}
    </svg>
  );
}

export default function ProjectShowcase() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section id="work" className="sea-section work-section" tabIndex={-1} aria-labelledby="work-title">
      <div className="sea-inner" data-refract>
        <p className="eyebrow">01 &nbsp; / &nbsp; Portfolio</p>
        <h2 className="sea-title" id="work-title">Selected <em>work</em></h2>
        <div className="work-grid">
          {projects.map((project, i) => (
            <article className={`work-card art-${i}`} key={project.title}>
              <button type="button" aria-expanded={open === i} aria-controls={`project-${i}`}
                onClick={() => setOpen(open === i ? null : i)}>
                <span className="project-art">
                  <Artwork index={i} />
                  <span>0{i+1} &nbsp; / &nbsp; {project.year}</span>
                  <span className="bubble-icon" aria-hidden="true">{open === i ? "−" : "+"}</span>
                </span>
                <span className="project-name">{project.title}</span>
                <span className="project-kind">{project.type}</span>
              </button>
              <div id={`project-${i}`} className="project-details" hidden={open !== i}>
                <p>{project.detail}</p>
                <small>{project.tags.join("  ·  ")}</small>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
