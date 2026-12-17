import { createRoot } from "react-dom/client";
import ObsidianWaveTransition from "../src/surge/ObsidianWaveTransition";
import ProjectShowcase from "../src/components/sections/ProjectShowcase";
import "../src/surge/portfolio.css";
import "./demo.css";

export default function App() {
  return (
    <>
      <nav aria-label="Portfolio">
        <a href="#home">Arjun</a>
        <a href="#work">Work</a>
      </nav>
      <ObsidianWaveTransition>
        <section className="sea-section" id="home">
          <div className="tide-globe" aria-hidden="true">
            <div className="tide-globe__sea" />
          </div>
          <div data-refract>
            <p className="eyebrow">Creative developer · Portfolio</p>
            <h1 className="sea-title">Obsidian <em>Surge</em></h1>
            <a href="#work" className="demo-bubble">View projects ↓</a>
          </div>
        </section>
        <ProjectShowcase />
      </ObsidianWaveTransition>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
