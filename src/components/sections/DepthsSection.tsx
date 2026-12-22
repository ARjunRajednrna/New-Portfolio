"use client";

import { useState } from "react";
import { projects } from "@/data/portfolioData";
import CaseStudyDrawer from "./CaseStudyDrawer";
import ProjectCard from "./ProjectCard";

export default function DepthsSection() {
  // Keep the last project selected so its content stays put while closing.
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <section id="depths" tabIndex={-1} aria-labelledby="depths-title">
      <div className="sea-section" data-swash-layer>
        <div className="sea-inner" data-refract>
          <h2 className="sea-title" id="depths-title">Selected <em>work</em></h2>
          <div className="project-grid">
            {projects.map((project, index) => (
              <ProjectCard key={project.id} project={project} index={index} total={projects.length}
                onOpen={() => { setSelected(index); setOpen(true); }} />
            ))}
          </div>
        </div>
      </div>
      <CaseStudyDrawer project={projects[selected]} open={open} onClose={() => setOpen(false)} />
    </section>
  );
}
