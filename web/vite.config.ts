import { defineConfig } from "vite"; import react from "@vitejs/plugin-react";
export default defineConfig({ plugins: [react()], build: { assetsDir: "static", target: "es2022", chunkSizeWarningLimit: 700 }, server: { port: 4601, proxy: { "/api": "http://127.0.0.1:4600" } } });
