# Portfolio

An interactive portfolio told as a dive: a diver leaps off a rock, waves carry you between sections, and each project waits in a bubble.

## Highlights

- Water, splash and diver scenes in Three.js with custom shaders
- Wave and whirlpool transitions drawn with OGL
- Scroll and motion handled with GSAP, Lenis and Motion
- A command palette for navigation
- All content kept in one file, `src/data/portfolioData.ts`

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Three.js, React Three Fiber, OGL, GSAP

## Run locally

Requires Node.js 20.9 or later.

```bash
git clone https://github.com/ARjunRajednrna/New-Portfolio.git
cd New-Portfolio
npm install
npm run dev
```

Open http://localhost:3000.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run dev:wave` | Run the standalone wave demo |

## Structure

```text
src/app/         Routes and layout
src/components/  Sections, UI and WebGL components
src/data/        Portfolio content
src/surge/       Wave transition
src/three/       Three.js scenes and shaders
wave-example/    Standalone wave demo
```
