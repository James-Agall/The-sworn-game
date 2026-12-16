// The player's build (scripts/player-build.mjs) and its file server (scripts/serve-dist.mjs):
// review pages are left out, hero sheets keep every visible pixel as WebP, browsers are told what they already have.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dropReviewPages, webpHeroSheets } from "../scripts/player-build.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "client", "public");
const PORT = Number(process.env.PORT) || 31990;
const out = mkdtempSync(path.join(os.tmpdir(), "player-build-"));
let server;
try {
  // A small build: three real hero sheets, a review page and folder, a game file.
  const manifest = JSON.parse(readFileSync(path.join(PUBLIC, "hero-sprites", "manifest.json"), "utf8"));
  const keys = ["foot-t0-unarmed", ...Object.keys(manifest.sets).filter((k) => k.startsWith("mounted")).slice(0, 2)];
  manifest.sets = Object.fromEntries(keys.map((k) => [k, manifest.sets[k]]));
  mkdirSync(path.join(out, "hero-sprites", "atlases"), { recursive: true });
  for (const k of keys) cpSync(path.join(PUBLIC, "hero-sprites", manifest.sets[k].atlas), path.join(out, "hero-sprites", manifest.sets[k].atlas));
  writeFileSync(path.join(out, "hero-sprites", "manifest.json"), JSON.stringify(manifest));
  mkdirSync(path.join(out, "paper-doll")); mkdirSync(path.join(out, "assets"));
  writeFileSync(path.join(out, "paper-doll.html"), "x"); writeFileSync(path.join(out, "special-cast.html"), "x");
  writeFileSync(path.join(out, "index.html"), "<p>" + "sworn ".repeat(500)); writeFileSync(path.join(out, "assets", "index-abc.js"), "1;".repeat(500));

  assert.deepEqual(dropReviewPages(out).sort(), ["paper-doll", "paper-doll.html", "special-cast.html"]);
  assert.ok(existsSync(path.join(out, "index.html")) && existsSync(path.join(out, "hero-sprites")));
  console.log("PASS review pages are left out, the game's files stay");

  const made = await webpHeroSheets(out, path.join(out, "cache"));
  if (made) {
    const slim = JSON.parse(readFileSync(path.join(out, "hero-sprites", "manifest.json"), "utf8"));
    const pixels = (f) => execFileSync("ffmpeg", ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 28, windowsHide: true });
    for (const k of keys) {
      assert.match(slim.sets[k].atlas, /^atlases\/[a-zA-Z0-9-]+\.webp$/);
      assert.ok(!existsSync(path.join(out, "hero-sprites", manifest.sets[k].atlas)), "the PNG is gone");
      const a = pixels(path.join(PUBLIC, "hero-sprites", manifest.sets[k].atlas)), b = pixels(path.join(out, "hero-sprites", slim.sets[k].atlas));
      assert.equal(a.length, b.length);
      let seen = 0, off = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i + 3] !== b[i + 3]) off++;
        else if (a[i + 3]) { seen++; if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) off++; }
      }
      assert.ok(seen > 1000); assert.equal(off, 0, `${k}: every visible pixel the same`);
    }
    assert.ok(made.after < made.before * 0.7);
    console.log(`PASS hero sheets as WebP: every visible pixel the same, ${made.before} -> ${made.after} bytes`);
  } else console.log("PASS no ffmpeg here: hero sheets stay PNG");

  server = spawn(process.execPath, [path.join(ROOT, "scripts", "serve-dist.mjs"), out, String(PORT)], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true, env: { ...process.env, COLONY_HOST: "" } });
  await new Promise((r) => server.stdout.once("data", r));
  const get = (p, headers = {}) => new Promise((resolve, reject) => http.get({ host: "127.0.0.1", port: PORT, path: p, headers }, (res) => {
    const parts = []; res.on("data", (d) => parts.push(d)).on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
  }).on("error", reject));
  const page = await get("/", { "accept-encoding": "gzip" });
  assert.equal(page.status, 200); assert.equal(page.headers["content-encoding"], "gzip"); assert.ok(page.body.length < 500);
  const again = await get("/", { "accept-encoding": "gzip", "if-none-match": page.headers.etag });
  assert.equal(again.status, 304); assert.equal(again.body.length, 0);
  const plain = await get("/");
  assert.equal(plain.headers["content-encoding"], undefined); assert.ok(plain.body.length > 3000);
  assert.match((await get("/assets/index-abc.js")).headers["cache-control"], /immutable/);
  writeFileSync(path.join(out, "index.html"), "new page, other size");
  assert.equal((await get("/", { "accept-encoding": "gzip", "if-none-match": page.headers.etag })).status, 200, "a changed file is sent again");
  assert.equal((await get("/..%2f..%2fpackage.json")).status, 403);
  assert.equal((await get("/nope.png")).status, 404);
  console.log("PASS file server: compressed text, unchanged files not sent twice, nothing outside its folder");
} finally {
  server?.kill();
  rmSync(out, { recursive: true, force: true });
}
