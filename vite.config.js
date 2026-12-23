import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

// Every build gets its own id. The app carries it (__APP_BUILD__) and the
// build also writes it to /version.json; when the two differ, a newer
// DataChat is live and the app offers to update (src/appUpdate.js).
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const BUILD = `${version}+${Date.now().toString(36)}`;

const versionFile = () => ({
  name: "datachat-version-file",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version, build: BUILD }) });
  },
});

export default defineConfig({
  plugins: [react(), versionFile()],
  define: { __APP_BUILD__: JSON.stringify(BUILD) },
  server: {
    proxy: { "/api": "http://localhost:4242" },
    // wrangler dev writes local emails and D1 files here; don't reload on them.
    watch: { ignored: ["**/.wrangler/**"] },
  },
  build: {
    // Older Android phones keep an old web engine. Without this the build
    // rewrites every "max-width: 780px" rule to "width <= 780px", which
    // engines before Chrome 104 skip: phones then got the desktop layout.
    target: ["chrome80", "safari14"],
    cssTarget: ["chrome80", "safari14"],
    rollupOptions: {
      input: {
        app: resolve(__dirname, "index.html"),
        admin: resolve(__dirname, "admin.html"),
      },
    },
  },
});
