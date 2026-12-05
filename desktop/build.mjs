// Prepares desktop/app/ for Electron: the client build, the server bundled into one ESM file, and the server's
// built-in data templates (without anyone's user/ templates). Run from anywhere: node desktop/build.mjs
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DESKTOP = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DESKTOP, "..");
const OUT = path.join(DESKTOP, "app");
const node = process.execPath;
const run = (args, cwd) => execFileSync(node, args, { cwd, stdio: "inherit" });

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

console.log("== sprite atlas");
run([path.join(ROOT, "scripts", "pack-atlas.mjs")], ROOT);

console.log("== client");
run([path.join(ROOT, "node_modules", "vite", "bin", "vite.js"), "build", "--outDir", path.join(OUT, "client"), "--emptyOutDir"], path.join(ROOT, "client"));

console.log("== server bundle");
const esbuild = await import("esbuild");
await esbuild.build({
  entryPoints: [path.join(ROOT, "server", "src", "index.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  outfile: path.join(OUT, "server", "dist", "server.mjs"),
  // ws (CommonJS) requires Node built-ins; give the ESM bundle a real require.
  banner: { js: "import { createRequire as __swornRequire } from 'node:module'; const require = __swornRequire(import.meta.url);" },
  logLevel: "warning",
});

console.log("== server data");
cpSync(path.join(ROOT, "server", "data"), path.join(OUT, "server", "data"), {
  recursive: true,
  filter: (src) => path.basename(src) !== "user", // creative-editor templates are per player, not shipped
});
if (!existsSync(path.join(OUT, "server", "data", "camps"))) throw new Error("server data missing");
console.log("desktop/app ready");
