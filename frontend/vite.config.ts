import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development `npm run dev` proxies /api (HTTP + WebSocket) to the FastAPI backend on :8000.
// In Docker, nginx does the same job (see nginx.conf).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:8000", changeOrigin: true, ws: true },
    },
  },
});
