// Q7.2: node node_modules/tsx/dist/cli.mjs scripts/art-audit.mts : every picture the game asks for, checked against
// client/public. It reads the art tables (every /sprites/ URL in what the client's art modules export) and every written-out
// URL in the client's code, and exits 1 for a picture that is asked for but not there. OWED is what still waits for art.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Enough of a browser for the art tables to load.
registerHooks({ load: (url, ctx, next) => (url.endsWith(".css") ? { format: "module", source: "", shortCircuit: true } : next(url, ctx)) });
const blank: unknown = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : blank), apply: () => blank, construct: () => blank as object, set: () => true });
for (const k of ["Image", "document", "window", "localStorage", "location", "HTMLElement", "Audio", "ResizeObserver", "matchMedia"]) if (!(k in globalThis)) (globalThis as Record<string, unknown>)[k] = blank;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "client", "src"), pub = path.join(root, "client", "public");
const files: string[] = [];
const walk = (d: string) => { for (const f of readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walk(path.join(d, f.name)) : f.name.endsWith(".ts") && files.push(path.join(d, f.name)); };
walk(src);

const asked = new Map<string, Set<string>>();
const ask = (url: string, by: string) => { const u = url.split("?")[0]; asked.set(u, (asked.get(u) ?? new Set()).add(by)); };
const isArt = (s: string) => /^\/sprites\/[^\s$*{}]+\.(png|webp|jpg)(\?.*)?$/.test(s);
function dig(v: unknown, by: string, seen: Set<unknown>, depth = 0) {
  if (typeof v === "string") { if (isArt(v)) ask(v, by); return; }
  if (!v || typeof v !== "object" || seen.has(v) || depth > 8) return;
  seen.add(v);
  for (const x of v instanceof Map ? [...v.values()] : Object.values(v)) dig(x, by, seen, depth + 1);
}
const skipped: string[] = [];
for (const f of files) {
  const name = path.relative(src, f).replace(/\\/g, "/"), text = readFileSync(f, "utf8");
  for (const m of text.matchAll(/["'`](\/sprites\/[^"'`\s]+)["'`]/g)) if (isArt(m[1])) ask(m[1], name);
  if (!text.includes("/sprites/") || name === "main.ts") continue;
  try { dig(await import(pathToFileURL(f).href), name, new Set()); } catch (e) { skipped.push(`${name}: ${String((e as Error).message).split("\n")[0]}`); }
}
// Tables of bare picture names (drawn as /sprites/<name>.png).
const wv = (await import(pathToFileURL(path.join(src, "worldVisuals.ts")).href)) as Record<string, unknown>;
const names = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(names) : []);
for (const t of ["TILE_OPTIONAL_ART", "TILE_OPTIONAL_ALT_ART", "TILE_LEVEL_ART", "FARM_STAGE_ART", "SITE_VARIANT_ART_NAMES"]) {
  if (!wv[t]) throw new Error(`worldVisuals.ts has no ${t}`);
  for (const n of names(wv[t])) ask(n.startsWith("/") ? n : `/sprites/${n}.png`, t);
}
const missing = [...asked].filter(([u]) => !existsSync(path.join(pub, u))).sort();
for (const [u, by] of missing) console.log(`missing ${u}  (${[...by].join(", ")})`);
for (const s of skipped) console.log(`not read: ${s}`);
console.log(`${asked.size} pictures asked for, ${missing.length} missing`);
process.exit(missing.length ? 1 : 0);
