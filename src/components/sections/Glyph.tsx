/** What can be made out inside a project's bubble: a hint, not a logo. */
const shapes: Record<string, string[]> = {
  "pranite-essentials": ["M16 25h32l3 29H13z", "M24 31V20a8 8 0 0 1 16 0v11"],
  "attendance-platform": [
    "M17 19a20 20 0 0 1 31 2", "M13 32a19 19 0 0 1 38-1c0 7-1 12-3 17", "M19 45c2-5 2-9 2-13a11 11 0 0 1 22 0c0 9-2 15-5 21",
    "M25 51c3-6 4-12 4-19a3 3 0 0 1 6 0c0 8-1 14-4 21",
  ],
  "ai-legal-assistant": ["M32 11v41", "M22 52h20", "M13 20h38", "M13 20 6 36a8 8 0 0 0 14 0z", "M51 20l-7 16a8 8 0 0 0 14 0z"],
  "resume-builder": ["M17 9h21l10 10v36H17z", "M38 9v10h10", "M24 29h17", "M24 37h17", "M24 45h9"],
  "air-quality-prediction": ["M9 25h29a6 6 0 1 0-6-6", "M9 34h41a6 6 0 1 1-6 6", "M9 43h20a5 5 0 1 1-5 5"],
  "online-editor": ["M21 20 9 32l12 12", "M43 20l12 12-12 12", "M36 14 28 50"],
  cryptonow: ["M12 32a20 20 0 1 0 40 0a20 20 0 1 0-40 0", "M21 38l7-8 6 5 9-12", "M37 23h6v6"],
  "beneath-the-surface": ["M8 24c6-6 10-6 16 0s10 6 16 0 10-6 16 0", "M8 34c6-6 10-6 16 0s10 6 16 0 10-6 16 0", "M8 44c6-6 10-6 16 0s10 6 16 0 10-6 16 0"],
};

export default function Glyph({ slug }: { slug: string }) {
  return (
    <svg className="glyph" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(shapes[slug] ?? []).map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
