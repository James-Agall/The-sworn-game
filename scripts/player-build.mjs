// What a player's copy of the client leaves out or carries smaller. client/vite.config.ts runs slimBuild on every build's
// output folder; the repo's own files are never touched.
//  - Review pages and their parts (paper-doll*, rig, special-cast.html, sprite-preview.html): the game loads none of them.
//  - Hero sheets become lossless WebP (about half the size) when ffmpeg is installed, else they stay PNG. Converted
//    sheets are kept in node_modules/.cache/hero-webp, named by their content, so only new art costs time.
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const CACHE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", ".cache", "hero-webp");
const isReview = (name) => /^paper-doll/.test(name) || ["rig", "special-cast.html", "sprite-preview.html"].includes(name);

export function dropReviewPages(out) {
  const gone = readdirSync(out).filter(isReview);
  for (const name of gone) rmSync(path.join(out, name), { recursive: true, force: true });
  return gone;
}

function hasFfmpeg() {
  try { return /libwebp/.test(execFileSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] })); } catch { return false; }
}

export async function webpHeroSheets(out, cache = CACHE) {
  const dir = path.join(out, "hero-sprites"), manifestFile = path.join(dir, "manifest.json");
  if (!existsSync(manifestFile) || !hasFfmpeg()) return null;
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  const sheets = [...new Set(Object.values(manifest.sets).map((s) => s.atlas))].filter((f) => f.endsWith(".png"));
  mkdirSync(cache, { recursive: true });
  let before = 0, after = 0, next = 0;
  const worker = async () => {
    while (next < sheets.length) {
      const sheet = sheets[next++], png = path.join(dir, sheet), bytes = readFileSync(png);
      const kept = path.join(cache, `${createHash("sha256").update(bytes).digest("hex")}.webp`);
      if (!existsSync(kept)) {
        const part = `${kept}.${process.pid}.part`;
        await run("ffmpeg", ["-v", "error", "-y", "-i", png, "-c:v", "libwebp", "-lossless", "1", "-compression_level", "6", "-quality", "100", "-pix_fmt", "bgra", "-f", "webp", part], { windowsHide: true });
        renameSync(part, kept);
      }
      copyFileSync(kept, png.replace(/\.png$/, ".webp"));
      before += bytes.length;
      after += statSync(kept).size;
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, os.cpus().length - 2)) }, worker));
  // Only once every sheet is there: the manifest names them, then the PNGs go.
  for (const set of Object.values(manifest.sets)) set.atlas = set.atlas.replace(/\.png$/, ".webp");
  writeFileSync(manifestFile, JSON.stringify(manifest));
  for (const sheet of sheets) rmSync(path.join(dir, sheet));
  return { sheets: sheets.length, before, after };
}

export async function slimBuild(out) {
  const gone = dropReviewPages(out);
  const hero = await webpHeroSheets(out);
  const mb = (n) => `${(n / 1e6).toFixed(0)} MB`;
  console.log(`player build: ${gone.length} review pages / folders left out; ${hero ? `${hero.sheets} hero sheets ${mb(hero.before)} -> ${mb(hero.after)}` : "hero sheets stay PNG (no ffmpeg)"}`);
}
