import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { slimBuild } from "../scripts/player-build.mjs";

let out = "";
export default defineConfig({
  // The one version number: the desktop app's.
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8")).version) },
  server: {
    port: 5173,
  },
  plugins: [{
    name: "player-build",
    apply: "build",
    configResolved(config) { out = config.build.outDir.match(/^([a-zA-Z]:)?[\\/]/) ? config.build.outDir : `${config.root}/${config.build.outDir}`; },
    async closeBundle(error?: Error) { if (!error) await slimBuild(out); },
  }],
});
