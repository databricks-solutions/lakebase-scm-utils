import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The SPA talks to the JSON API over relative /api (and /health) paths so the
// same code works in dev (Vite proxies to the backend) and in prod (the backend
// serves the built client from client/dist, so the paths are same-origin).
// run-dev.sh sets VITE_PROXY_TARGET to the backend it booted; default to the
// conventional local backend port when running Vite directly.
const proxyTarget = process.env.VITE_PROXY_TARGET ?? "http://localhost:8000";

// The test settings live in the kit-owned vitest.config.ts (Vitest reads it first), not here.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: proxyTarget, changeOrigin: true },
      "/health": { target: proxyTarget, changeOrigin: true },
    },
  },
  build: {
    outDir: "dist",
  },
});
