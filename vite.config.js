import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// host: true  -> dev server reachable on your Wi-Fi so counters' phones can open it
// proxy       -> forwards /api calls to the Express server on port 4000
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 9001,
    strictPort: true,
    proxy: { "/api": "http://localhost:4000" },
  },
});
