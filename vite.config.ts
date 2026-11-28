import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [viteSingleFile()],
  base: "/furry-fighters/",
  define: {
    __FF_BUILD__: JSON.stringify(process.env.GITHUB_SHA || process.env.FF_BUILD || "dev"),
  },
  server: { host: "0.0.0.0", port: 8737, strictPort: true, allowedHosts: true },
  preview: { host: "0.0.0.0", port: 8738, strictPort: true, allowedHosts: true },
  build: {
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
    target: "es2022",
  },
});
