import ContentPage from "@/components/sections/ContentPage";

export const instant = false;

export default function AboutPage() {
  return (
    <main>
      <ContentPage
        eyebrow="The current"
        title="About"
        lede="I design and build digital experiences that feel alive — atmospheric, performant, and quietly cinematic."
      >
        <div className="about-grid">
          <p>
            Preferring fewer features done with intention, I work at the
            intersection of design systems, real-time graphics, and editorial
            motion. Water is a metaphor here: pressure, flow, reflection.
          </p>
          <ul className="skill-tide">
            <li>React / Next.js</li>
            <li>WebGL / R3F</li>
            <li>GSAP / Motion</li>
            <li>Creative direction</li>
          </ul>
        </div>
      </ContentPage>
    </main>
  );
}
