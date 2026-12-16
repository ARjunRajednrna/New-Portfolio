import ContentPage from "@/components/sections/ContentPage";

export const instant = false;

const projects = [
  {
    year: "2025",
    title: "Lumen Drift",
    note: "Interactive brand world with fluid WebGL transitions",
  },
  {
    year: "2024",
    title: "Harbor Atlas",
    note: "Spatial storytelling site for a coastal design studio",
  },
  {
    year: "2024",
    title: "Cascade OS",
    note: "Product narrative with scroll-driven wave choreography",
  },
];

export default function WorkPage() {
  return (
    <main>
      <ContentPage
        eyebrow="Selected depths"
        title="Work"
        lede="A handful of pieces where interface becomes environment — soft light, deliberate motion, lasting impression."
      >
        <ul className="project-list">
          {projects.map((p) => (
            <li key={p.title} className="project-item">
              <span className="project-item__year">{p.year}</span>
              <div>
                <h2 className="project-item__title">{p.title}</h2>
                <p className="project-item__note">{p.note}</p>
              </div>
            </li>
          ))}
        </ul>
      </ContentPage>
    </main>
  );
}
