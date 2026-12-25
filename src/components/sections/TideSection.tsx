import { layers, profile, skills } from "@/data/portfolioData";
import FoundCount from "./FoundCount";
import Sand from "./Sand";

const SKILLS = "skills";

export default function TideSection() {
  return (
    <section id="tide" tabIndex={-1} aria-labelledby="tide-title" data-dark="0.54">
      <div className="sea-section dig" data-swash-layer>
        <div className="sea-inner" data-refract>
          <header className="dig__head" data-lit>
            <h2 className="sea-title" id="tide-title">Buried in <em>the seabed</em></h2>
            <div>
              <p className="lede">
                I’m a full-stack developer with about a year of professional experience. I build admin
                platforms, REST APIs and game backends with Next.js, React, Node.js, TypeScript and MongoDB.
              </p>
              <p className="lede dig__how">
                How I got here lies under the sand. <span>Swim over it to dig.</span>
                <span className="dig__touch">Scroll on and the diver digs it up.</span>
              </p>
              <FoundCount ids={[...layers.map(({ id }) => id), SKILLS]} shortcut="Dig it all up" />
            </div>
          </header>
          <div className="seabed">
            <ol className="strata">
              {layers.map(({ id, when, title, place, points, extra }) => (
                <li key={id} className="slab" data-find={id} data-buried>
                  <p className="slab__when">{when}</p>
                  <h3>{title}</h3>
                  <p className="slab__place">{place}</p>
                  {points && <ul>{points.map((point) => <li key={point}>{point}</li>)}</ul>}
                  {extra?.map(({ text, href }) => (
                    <p key={text} className="slab__extra">
                      {href ? <a href={href} target="_blank" rel="noopener noreferrer">{text} ↗</a> : text}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
            <div className="slab skills" data-find={SKILLS} data-buried>
              <h3>What I work with</h3>
              <dl>
                {skills.map(({ group, names }) => (
                  <div key={group}><dt>{group}</dt><dd>{names.join(", ")}</dd></div>
                ))}
              </dl>
              <p className="slab__extra">
                <a href={profile.resume} target="_blank" rel="noopener noreferrer">All of it on paper: my resume ↗</a>
              </p>
            </div>
            <Sand />
          </div>
        </div>
      </div>
    </section>
  );
}
