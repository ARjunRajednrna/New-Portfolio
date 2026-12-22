"use client";

import CodeBlock from "@/components/ui/CodeBlock";
import GlassDrawer from "@/components/ui/GlassDrawer";
import type { Project } from "@/data/portfolioData";

type Props = { project: Project; open: boolean; onClose: () => void };

function ProjectLink({ href, label }: { href?: string; label: string }) {
  if (!href) return <span className="glass-link is-disabled">{label} link coming soon</span>;
  return <a className="glass-link" href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>;
}

export default function CaseStudyDrawer({ project, open, onClose }: Props) {
  return (
    <GlassDrawer open={open} onClose={onClose} labelledBy="case-title">
      <article className="case-study" key={project.id}>
        <p className="case-study__meta">{project.type}, {project.year}</p>
        <h2 id="case-title">{project.title}</h2>
        <p className="case-study__overview">{project.overview}</p>
        <p className="case-study__tags">{project.tags.join(" · ")}</p>
        <dl className="case-study__metrics">
          {project.metrics.map(({ value, label }) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        <h3>Architecture</h3>
        <dl className="case-study__architecture">
          {project.architecture.map(({ label, detail }) => (
            <div key={label}><dt>{label}</dt><dd>{detail}</dd></div>
          ))}
        </dl>
        <h3>From the build</h3>
        <CodeBlock sample={project.sample} />
        <div className="case-study__links">
          <ProjectLink href={project.live} label="Live" />
          <ProjectLink href={project.repo} label="GitHub" />
        </div>
      </article>
    </GlassDrawer>
  );
}
