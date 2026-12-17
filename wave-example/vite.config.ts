import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  publicDir: "../public",
  esbuild: { jsx: "automatic" },
  server: { fs: { allow: [fileURLToPath(new URL("../", import.meta.url))] } },
});
