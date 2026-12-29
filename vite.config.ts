import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(({ mode }) => {
  const offline = mode === "offline" || process.env.SINGLE_FILE === "1";

  const appVersion = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
  const version = {
    name: "workbench-version",
    transformIndexHtml: (html:string)=>html.replace("{{workbenchVersion}}", appVersion),
  };
  return {
    base: "./",
    plugins: offline ? [react(), viteSingleFile(),version] : [react(),version],
    worker: {
      // A file:// page has an opaque origin. Chrome rejects module Workers
      // from its blob:null URLs, but permits self-contained classic workers.
      format: offline ? "iife" : "es",
    },
    build: offline
      ? {outDir:"dist-offline"}
      : {
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (id.includes("node_modules/three") || id.includes("node_modules/three-mesh-bvh")) {
                  return "vendor-three";
                }
                if (id.includes("node_modules/gsap") || id.includes("node_modules/@gsap")) {
                  return "vendor-gsap";
                }
                if (id.includes("node_modules/react") || id.includes("node_modules/react-dom")) {
                  return "vendor-react";
                }
                if (id.includes("node_modules/clipper-lib")) {
                  return "vendor-geometry";
                }
              },
            },
          },
        },
    server: { port: 4198, strictPort: true },
    preview: { port: 4198, strictPort: true },
  };
});
