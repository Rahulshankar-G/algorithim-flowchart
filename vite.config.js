import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/@xyflow/") || id.includes("/node_modules/@reactflow/")) return "react-flow";
          if (id.includes("/node_modules/")) return "vendor";
        },
      },
    },
  },
});
