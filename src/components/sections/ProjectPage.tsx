import { projects, type Project } from "@/data/portfolioData";
import DiveLink from "./DiveLink";
import Glyph from "./Glyph";
import ProjectBubble from "./ProjectBubble";

/** What was in a bubble. */
export default function ProjectPage({ project }: { project: Project }) {
  const { slug, title, type, role, year, summary, overview, parts, tags, results, live, repo } = project;
  const next = projects[(projects.indexOf(project) + 1) % projects.length];
  return (
    <main className="find" tabIndex={-1} aria-labelledby="find-title">
      <article className="find__inner">
        <header className="find__head">
          <p className="find__type">{[type, role, year].filter(Boolean).join(" · ")}</p>
          <h1 id="find-title">{title}</h1>
          <p className="find__summary">{summary}</p>
          {(live || repo) && (
            <p className="find__links">
              {live && <a className="glass-link" href={live} target="_blank" rel="noopener noreferrer">Visit the site ↗</a>}
              {repo && <a className="glass-link" href={repo} target="_blank" rel="noopener noreferrer">Code on GitHub ↗</a>}
            </p>
          )}
        </header>
        <div className="find__orb" aria-hidden="true">
          <span className="bubble__skin" />
          <Glyph slug={slug} />
        </div>
        <p className="find__overview">{overview}</p>
        {results && (
          <dl className="find__results">
            {results.map(({ value, label }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        )}
        <section className="find__parts" aria-labelledby="find-parts">
          <h2 id="find-parts">What is inside</h2>
          <dl>
            {parts.map(({ label, detail }) => <div key={label}><dt>{label}</dt><dd>{detail}</dd></div>)}
          </dl>
        </section>
        <section className="find__made" aria-labelledby="find-made">
          <h2 id="find-made">Made with</h2>
          <ul>{tags.map((tag) => <li key={tag}>{tag}</li>)}</ul>
        </section>
        <nav className="find__on" aria-label="More projects">
          <DiveLink href="/#depths" className="glass-link">Back to the bubbles</DiveLink>
          <div className="find__next">
            <p>Something else is drifting by</p>
            <ProjectBubble project={next} />
          </div>
        </nav>
      </article>
    </main>
  );
}
