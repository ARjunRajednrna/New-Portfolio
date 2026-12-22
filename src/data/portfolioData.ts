/**
 * Everything editable about the portfolio lives here.
 *
 * TODO(Arjun): replace the placeholder contact details, the LinkedIn and X
 * URLs, and public/resume.pdf before publishing.
 */
export const profile = {
  name: "Arjun",
  role: "Creative developer",
  location: "Mumbai",
  timeZone: "Asia/Kolkata",
  available: true,
  email: "hello@example.com",
  resume: "/resume.pdf",
  resumeFileName: "Arjun-Resume.pdf",
} as const;

export const socials = [
  { id: "github", label: "GitHub", href: "https://github.com/ARjunRajednrna" },
  { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/" },
  { id: "x", label: "X", href: "https://x.com/" },
] as const;

export const depths = [
  { id: "surface", label: "Surface", depth: 0 },
  { id: "depths", label: "Depths", depth: 200 },
  { id: "tide", label: "Tide", depth: 1000 },
  { id: "shore", label: "Shore", depth: 4000 },
] as const;

export const formatDepth = (metres: number) => {
  const value = Math.round(metres);
  return value === 0 ? "0m" : `-${value.toLocaleString("en-US")}m`;
};

export type CodeSample = { file: string; language: "ts" | "glsl"; code: string };

export type Project = {
  id: string;
  title: string;
  type: string;
  year: string;
  summary: string;
  overview: string;
  tags: string[];
  architecture: { label: string; detail: string }[];
  /** Engineering targets for the build, not measured business results. */
  metrics: { value: string; label: string }[];
  sample: CodeSample;
  image?: string;
  /** Leave undefined until there is a real URL to open. */
  live?: string;
  repo?: string;
};

export const projects: Project[] = [
  {
    id: "beneath-the-surface",
    title: "Beneath the Surface",
    type: "Immersive portfolio",
    year: "2026",
    summary: "This site: one continuous dive, with every wave drawn on a single WebGL canvas.",
    overview:
      "A portfolio staged as a descent. The intro, the pointer ripples and the swash between sections all share one persistent canvas, so moving down the page never starts a new scene.",
    tags: ["Next.js", "OGL", "Three.js", "GSAP"],
    architecture: [
      { label: "Shared context", detail: "Three.js renders the water. An OGL pass then draws the swash on the same WebGL2 context and hands the GL state back." },
      { label: "Scroll as input", detail: "ScrollTrigger writes progress and velocity into a plain object. The shader reads it each frame, with no React renders in between." },
      { label: "Graceful exits", detail: "Reduced motion removes the canvas, blur and snapping. The content stays exactly where it is." },
    ],
    metrics: [
      { value: "1", label: "WebGL context" },
      { value: "60 fps", label: "Swash target" },
      { value: "0", label: "React renders per wave frame" },
    ],
    sample: {
      file: "swashPass.ts",
      language: "ts",
      code: `// getContext() returns the context Three.js already uses.
const renderer = new Renderer({ canvas, autoClear: false });

function draw(seconds: number) {
  takeOver();                       // forget OGL's cached GL state
  water.uSwashProgress.value = swash.progress;
  water.uVelocity.value = swash.velocity;
  swashProgram.use();
  triangle.draw({ program: swashProgram });
}`,
    },
    image: "/work/beneath-the-surface.webp",
    repo: "https://github.com/ARjunRajednrna/New-Portfolio",
  },
  {
    id: "lumen-drift",
    title: "Lumen Drift",
    type: "Interactive identity",
    year: "2025",
    summary: "An interactive brand world with fluid WebGL transitions.",
    overview:
      "A study in how a brand can move. Light trails carry the eye from one composition to the next without a hard cut.",
    tags: ["WebGL", "Motion", "Art direction"],
    architecture: [
      { label: "Flow mask", detail: "A noise-warped threshold decides which composition each pixel belongs to, so the seam travels like light." },
      { label: "One timeline", detail: "Type, colour and shader progress are tweened together and can be reversed at any point." },
      { label: "Still fallback", detail: "Every composition also stands alone as a static layout." },
    ],
    metrics: [
      { value: "16.7 ms", label: "Frame budget" },
      { value: "1", label: "Draw call per transition" },
      { value: "2", label: "Textures in flight" },
    ],
    sample: {
      file: "drift.frag",
      language: "glsl",
      code: `// The seam between two compositions follows the flow.
float flow = fbm(vUv * 3.0 + uTime * 0.05);
float edge = uProgress * 1.4 - 0.2;
float mask = smoothstep(edge - 0.12, edge + 0.12, vUv.x + flow * 0.3);

vec3 from = texture(uFrom, vUv + flow * (1.0 - mask) * 0.04).rgb;
vec3 to = texture(uTo, vUv).rgb;
outColor = vec4(mix(to, from, mask), 1.0);`,
    },
  },
  {
    id: "harbor-atlas",
    title: "Harbor Atlas",
    type: "Editorial platform",
    year: "2024",
    summary: "Spatial storytelling for a coastal design studio.",
    overview:
      "A coastal archive organized like a map. The work moves between a wide view of the shoreline and individual design stories.",
    tags: ["Spatial design", "Editorial", "Interaction"],
    architecture: [
      { label: "Camera model", detail: "Pan and zoom are one transform. Stories are places on the map, not separate pages." },
      { label: "Addressable views", detail: "Each story keeps its own URL, so the back button returns to the same stretch of coast." },
      { label: "Reading order", detail: "The map sits over a plain list, which stays available to keyboards and screen readers." },
    ],
    metrics: [
      { value: "1", label: "Transform per frame" },
      { value: "100%", label: "Stories with a URL" },
      { value: "AA", label: "Contrast target" },
    ],
    sample: {
      file: "camera.ts",
      language: "ts",
      code: `type Camera = { x: number; y: number; zoom: number };

/** Zoom around the pointer, keeping the coast beneath it still. */
export function zoomAt(camera: Camera, px: number, py: number, factor: number): Camera {
  const zoom = Math.min(8, Math.max(1, camera.zoom * factor));
  const ratio = zoom / camera.zoom;
  return {
    x: px - (px - camera.x) * ratio,
    y: py - (py - camera.y) * ratio,
    zoom,
  };
}`,
    },
  },
  {
    id: "cascade-os",
    title: "Cascade OS",
    type: "Product experience",
    year: "2024",
    summary: "A product story told through scroll-driven layers.",
    overview:
      "A product walkthrough built around scroll position. Layers of the interface separate, reveal their purpose, and come back together.",
    tags: ["Interface design", "Scroll", "Motion"],
    architecture: [
      { label: "Real interface", detail: "The layers are live components rather than video, so the text stays sharp and selectable." },
      { label: "Scrubbed timeline", detail: "One GSAP timeline covers the full story. Scroll position is the playhead." },
      { label: "Compositor only", detail: "Layers move with transforms and opacity, which keeps layout out of the animation loop." },
    ],
    metrics: [
      { value: "60 fps", label: "Scroll target" },
      { value: "0", label: "Layout passes while scrubbing" },
      { value: "7", label: "Interface layers" },
    ],
    sample: {
      file: "layers.ts",
      language: "ts",
      code: `const story = gsap.timeline({
  scrollTrigger: { trigger: stage, pin: true, scrub: 0.6, end: "+=300%" },
});

story
  .to(layers, { z: (i) => i * 90, rotateX: 52, stagger: 0.04 })
  .to(captions, { autoAlpha: 1, stagger: 0.3 })
  .to(layers, { z: 0, rotateX: 0, stagger: { each: 0.04, from: "end" } });`,
    },
  },
];

export type Capability = {
  id: string;
  tab: string;
  title: string;
  description: string;
  sample?: CodeSample;
};

export const capabilities: Capability[] = [
  {
    id: "architecture",
    tab: "Architecture",
    title: "Typed from the edge inward",
    description:
      "Requests are parsed once at the boundary. Everything after that works with a known shape.",
    sample: {
      file: "api/contact/route.ts",
      language: "ts",
      code: `import { z } from "zod";

const Message = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email(),
  message: z.string().trim().min(10).max(4000),
});
type Message = z.infer<typeof Message>;

export async function POST(request: Request) {
  const body = Message.safeParse(await request.json());
  if (!body.success) {
    return Response.json(z.flattenError(body.error), { status: 422 });
  }
  await deliver(body.data satisfies Message);
  return Response.json({ ok: true }, { status: 201 });
}`,
    },
  },
  {
    id: "motion",
    tab: "Motion & Shaders",
    title: "The wave you just scrolled through",
    description:
      "The crest is a parabola. Scroll velocity lifts it, and gravity takes over once it slows.",
    sample: {
      file: "swash.frag",
      language: "glsl",
      code: `// Surge slows into the crest, then drains.
float surge = 1.0 - pow(1.0 - clamp(p / 0.6, 0.0, 1.0), 2.3);
float drain = smoothstep(0.56, 1.0, p);

// The middle of the sheet always runs ahead of its edges.
float centerCurve = 1.0 - pow(abs(uv.x - 0.5) * 1.6, 2.0) * 0.14;
float front = (mix(-0.12, 0.96, surge) - 0.30 * drain * drain)
            * centerCurve + 0.045 * uVelocity;

// Clear water: only glancing angles reflect.
vec3 N = normalize(vec3(-slope * 1.35, 1.0));
float fresnel = 0.02 + 0.98 * pow(1.0 - N.z, 3.0);`,
    },
  },
  {
    id: "production",
    tab: "Production",
    title: "Every push earns its deploy",
    description: "Types, lint and the production build have to pass before anything reaches the edge.",
  },
];

export const pipeline = [
  { step: "Typecheck", command: "tsc --noEmit" },
  { step: "Lint", command: "eslint" },
  { step: "Build", command: "next build" },
  { step: "Deploy", command: "edge / production" },
] as const;

export const uptime = "99.98%";
