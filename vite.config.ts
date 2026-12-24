import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The screen. While developing it runs on its own port and passes anything
// under /api to the Cerberus server; when built, the server hands it out itself.
export default defineConfig({
  root: "src/web",
  plugins: [react()],
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    sourcemap: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:42070", changeOrigin: false },
    },
  },
});
