import type { CSSProperties } from "react";
import { projects } from "@/data/portfolioData";
import FoundCount from "./FoundCount";
import ProjectBubble from "./ProjectBubble";

/** Where the bubbles hang on a wide screen, and how big they are: from the left
 *  and the top, and across, in hundredths of the water they are in. */
const places = [
  { x: 1, y: 51, size: 25 },
  { x: 45, y: -3, size: 23.5 },
  { x: 74, y: 8, size: 25.5 },
  { x: 30, y: 42, size: 16.5 },
  { x: 53.5, y: 45, size: 17 },
  { x: 70.5, y: 65, size: 14.5 },
  { x: 87, y: 60, size: 13 },
  { x: 42, y: 74, size: 13.5 },
];

export default function DepthsSection() {
  return (
    <section id="depths" tabIndex={-1} aria-labelledby="depths-title" data-dark="0.94">
      <div className="sea-section" data-swash-layer>
        <div className="sea-inner find-field" data-refract>
          <header className="find-field__head" data-lit>
            <h2 className="sea-title" id="depths-title">Something drifts <em>in the dark</em></h2>
            <p className="lede">
              Every bubble down here holds something I made. Swim up to one and touch it.
            </p>
            <FoundCount ids={projects.map(({ slug }) => slug)} shortcut="Light them all" />
          </header>
          <ul className="bubbles">
            {projects.map((project, i) => (
              <li key={project.slug} data-find={project.slug} style={{
                "--x": `${places[i]?.x ?? 0}%`, "--y": `${places[i]?.y ?? 0}%`, "--size": places[i]?.size ?? 14, "--i": i,
              } as CSSProperties}>
                <ProjectBubble project={project} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
