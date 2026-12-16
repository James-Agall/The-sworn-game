import { defineConfig } from "vite";
import { slimBuild } from "../scripts/player-build.mjs";

let out = "";
export default defineConfig({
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
