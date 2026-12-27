// Culture helmets for the player hero. For every baked hero drawing of outfits 1-3 it paints the whole hero again in each
// town culture's helmet, then keeps only the pixels that differ from the drawing the game already has. James approved
// these patches on 2026-12-27 as the small alternative to a full set of sheets per culture; nothing here is a rig.
//   node scripts/hero-helmets-bake.mjs           writes client/public/hero-sprites/helmets/ (sheets and helmets.json)
//   node scripts/hero-helmets-bake.mjs --check   lays every saved patch on the saved drawing and compares it with the full painting
// A tile is two pictures side by side: what to clear (opaque where a pixel changes), then what to paint there.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { readPNG, writePNG } from "./lib/png.mjs";
import { composeHero } from "./lib/paper-doll-library-compose.mjs";
import { wear, HELMETS } from "./lib/hero-helmets.mjs";

// The helmet of each culture on light and medium armour (outfits 1 and 2) and on heavy armour (outfit 3).
export const CULTURE_HELMETS = { hearthmoor: ["nasal", "nasal", "bevor"], riverwatch: ["sallet", "sallet", "visor"], ironhold: ["grille", "grille", "knight"] };
const root = fileURLToPath(new URL("..", import.meta.url)), game = root.replace(/[\\/]$/, "");
const src = root + "art-sources/paper-doll/hero-selected/", old = root + "client/public/paper-doll/hero-library/", hero = root + "client/public/hero-sprites/", out = hero + "helmets/";
const check = process.argv.includes("--check"), W = 320, H = 256, SHEET = 1024;
const cache = new Map(), png = (f) => { if (!cache.has(f)) cache.set(f, readPNG(f)); return cache.get(f); };
const manifest = JSON.parse(readFileSync(hero + "manifest.json", "utf8")), audit = JSON.parse(readFileSync(src + "bake-audit.json", "utf8"));
const itemMeta = JSON.parse(readFileSync(old + "manifest.json", "utf8")).items, items = Object.fromEntries(Object.keys(itemMeta).map((id) => [id, png(`${old}items/${id}.png`)]));
const worn = new Map();
const helmeted = (r, tier, helmet) => { const k = `${r.body}-${r.pose}/${helmet}`; if (!worn.has(k)) worn.set(k, wear(game, png(tier === 1 ? `${src}registered/${r.body}-${r.pose}.png` : `${old}bodies/${r.body}-${r.pose}.png`), `${r.body}-${r.pose}`, tier, helmet, r.fit)); return worn.get(k); };
const compose = (set, r, body) => composeHero({ body, items, itemMeta, item: set.item, definition: manifest.equipment[set.item], clip: r.clip, frame: r.pose, ...r.fit, tier: set.tier, shield: set.shield });
const plainBody = (r, tier) => png(tier === 1 ? `${src}registered/${r.body}-${r.pose}.png` : `${old}bodies/${r.body}-${r.pose}.png`);
const baseKey = (key, set) => (set.coat ? key.slice(0, -set.coat.length - 1) : key);
// Riding drawings differ only in the horse, so one coat stands for all five.
const sets = Object.entries(manifest.sets).filter(([, s]) => s.tier > 0 && (!s.coat || s.coat === manifest.coats[0]));

function bake() {
  mkdirSync(out, { recursive: true });
  const index = { version: 1, looks: {} };
  let bytes = 0;
  const plain = new Map();
  for (const [culture, list] of Object.entries(CULTURE_HELMETS)) for (const tier of [1, 2, 3]) {
    const tiles = [], known = new Map(), frames = {};
    for (const [key, set] of sets) {
      if (set.tier !== tier) continue;
      frames[baseKey(key, set)] = audit.sets[key].map((r, i) => {
        const pk = `${key}/${i}`;
        if (!plain.has(pk)) plain.set(pk, compose(set, r, plainBody(r, tier)).data);
        const a = plain.get(pk), b = compose(set, r, helmeted(r, tier, list[tier - 1])).data;
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 4; if (a[p] !== b[p] || a[p + 1] !== b[p + 1] || a[p + 2] !== b[p + 2] || a[p + 3] !== b[p + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
        const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8Array(w * 2 * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = ((y + y0) * W + x + x0) * 4; if (a[p] === b[p] && a[p + 1] === b[p + 1] && a[p + 2] === b[p + 2] && a[p + 3] === b[p + 3]) continue; d.set([0, 0, 0, 255], (y * w * 2 + x) * 4); if (b[p + 3]) d.set(b.subarray(p, p + 4), (y * w * 2 + w + x) * 4); }
        const id = createHash("sha1").update(`${w}x${h}`).update(d).digest("hex");
        if (!known.has(id)) { known.set(id, tiles.length); tiles.push({ w, h, d }); }
        return [known.get(id), x0, y0];
      });
    }
    // Shelves, tallest first.
    let x = 0, y = 0, row = 0;
    for (const t of [...tiles].sort((p, q) => q.h - p.h || q.w - p.w)) { if (x + t.w * 2 > SHEET) { x = 0; y += row; row = 0; } t.x = x; t.y = y; x += t.w * 2; row = Math.max(row, t.h); }
    const sheet = { w: SHEET, h: y + row, data: new Uint8Array(SHEET * (y + row) * 4) };
    for (const t of tiles) for (let j = 0; j < t.h; j++) sheet.data.set(t.d.subarray(j * t.w * 8, (j + 1) * t.w * 8), ((t.y + j) * SHEET + t.x) * 4);
    const name = `${culture}-t${tier}`;
    writePNG(`${out}${name}.png`, sheet);
    bytes += readFileSync(`${out}${name}.png`).length;
    index.looks[name] = { sheet: `helmets/${name}.png`, helmet: HELMETS[list[tier - 1]].name, tiles: tiles.map((t) => [t.x, t.y, t.w, t.h]), frames };
    console.log(`${name}: ${Object.values(frames).flat().length} drawings, ${tiles.length} different patches, sheet ${SHEET}x${sheet.h}`);
  }
  writeFileSync(`${out}helmets.json`, JSON.stringify(index) + "\n");
  console.log(`${(bytes / 1e6).toFixed(2)} MB of sheets, ${(readFileSync(`${out}helmets.json`).length / 1e3).toFixed(0)} KB index`);
}

// Every culture, outfit, weapon, coat and drawing: saved drawing + saved patch against the full painting on its horse.
function verify() {
  const index = JSON.parse(readFileSync(`${out}helmets.json`, "utf8")), full = new Map();
  let n = 0, off = 0, worst = 0, where = "";
  for (const [key, set] of Object.entries(manifest.sets)) {
    if (!set.tier) continue;
    const atlas = readPNG(hero + set.atlas), base = baseKey(key, set);
    for (const [culture, list] of Object.entries(CULTURE_HELMETS)) {
      const look = index.looks[`${culture}-t${set.tier}`], sheet = png(hero + look.sheet);
      audit.sets[key].forEach((r, i) => {
        const [tile, px, py] = look.frames[base][i], [tx, ty, w, h] = look.tiles[tile], fk = `${base}/${i}/${culture}`;
        if (!full.has(fk)) full.set(fk, compose(set, r, helmeted(r, set.tier, list[set.tier - 1])).data);
        const f = full.get(fk), horse = set.coat ? png(`${old}horse-${set.coat}-${r.horseFrame}.png`) : null;
        let bad = 0;
        for (let y = py - 1; y <= py + h; y++) for (let x = px - 1; x <= px + w; x++) {
          const p = (y * W + x) * 4, ap = (((i >> 2) * H + y) * atlas.w + (i % 4) * W + x) * 4, inside = x >= px && y >= py && x < px + w && y < py + h, m = ((ty + y - py) * sheet.w + tx + x - px) * 4;
          const got = inside && sheet.data[m + 3] ? sheet.data.subarray(m + w * 4, m + w * 4 + 4) : atlas.data.subarray(ap, ap + 4);
          let want = f.subarray(p, p + 4);
          if (horse && x >= 32 && x - 32 < horse.w && y < horse.h) { const q = (y * horse.w + x - 32) * 4, a = want[3] / 255, b = horse.data[q + 3] / 255, t = a + b * (1 - a); if (b) want = [0, 1, 2].map((c) => Math.round((want[c] * a + horse.data[q + c] * b * (1 - a)) / t)).concat(Math.round(t * 255)); }
          if (Math.abs(got[3] - want[3]) > 2 || (want[3] > 8 && [0, 1, 2].some((c) => Math.abs(got[c] - want[c]) > 2))) bad++;
        }
        n++; if (bad) { off++; if (bad > worst) { worst = bad; where = `${key}/${i} ${culture}`; } }
      });
    }
    if (set.coat === manifest.coats.at(-1) || !set.coat) full.clear();
  }
  console.log(`${n} drawings checked, ${off} differ from the full painting${off ? ` (worst: ${worst} pixels, ${where})` : ""}`);
  return off;
}
if (check) process.exitCode = verify() ? 1 : 0; else bake();
