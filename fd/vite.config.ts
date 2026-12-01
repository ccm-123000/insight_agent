import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 前端构建产物直接输出到后端托管目录 app/static/dist
export default defineConfig({
  plugins: [react()],
  base: "/",
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:7300",
        changeOrigin: true,
        ws: true,
      },
      "/auth-api": {
        target: "http://127.0.0.1:7300",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "../app/static/dist",
    emptyOutDir: true,
  },
});
