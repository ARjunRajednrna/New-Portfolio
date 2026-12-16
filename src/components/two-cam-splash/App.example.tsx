/**
 * Vite + React integration example
 * --------------------------------
 * npm install ogl gsap
 *
 * // main.tsx
 * import { createRoot } from "react-dom/client";
 * import App from "./App";
 * createRoot(document.getElementById("root")!).render(<App />);
 */

import { useState } from "react";
import { TwoCamWaterSplash } from "./index";

function Dashboard() {
  return (
    <main className="page-shell">
      <h1>Dashboard</h1>
      <p>Your portfolio / app content lives here.</p>
    </main>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);

  return (
    <>
      {/* DOM stays mounted under the transparent WebGL canvas */}
      <div
        className={`page-shell${ready ? " is-ready" : " is-waiting is-under-curtain"}`}
      >
        <Dashboard />
      </div>

      {!ready && (
        <TwoCamWaterSplash
          menuSelector=".page-shell"
          onReveal={() => {
            /* optional: wake background audio / analytics */
          }}
          onComplete={() => setReady(true)}
        />
      )}
    </>
  );
}
