// Culture armour for the player hero: helmet, shield and cloak. For every baked hero drawing of outfits 1-3 it paints the whole hero again in each
// town culture's gear (lib/hero-helmets.mjs, lib/hero-culture.mjs), then keeps only the pixels that differ from the drawing the game already has. James approved
// these patches on 2026-12-27 as the small alternative to a full set of sheets per culture; nothing here is a rig.
//   node scripts/hero-helmets-bake.mjs           writes client/public/hero-sprites/helmets/ (sheets and helmets.json)
//   node scripts/hero-helmets-bake.mjs --check   lays every saved patch on the saved drawing and compares it with the full painting
// A tile is two pictures side by side: what to clear (opaque where a pixel changes), then what to paint there.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { readPNG, writePNG } from "./lib/png.mjs";
import { composeHero } from "./lib/paper-doll-library-compose.mjs";
import { wear, headShift, HELMETS } from "./lib/hero-helmets.mjs";
import { MOVES, dressMove } from "./lib/hero-culture-moves.mjs";
import { cloak, cultureShield, mantle } from "./lib/hero-culture.mjs";

// The helmet of each culture on light and medium armour (outfits 1 and 2) and on heavy armour (outfit 3).
export const CULTURE_HELMETS = { hearthmoor: ["nasal", "nasal", "bevor"], riverwatch: ["sallet", "sallet", "visor"], ironhold: ["grille", "grille", "knight"] };
const root = fileURLToPath(new URL("..", import.meta.url)), game = root.replace(/[\\/]$/, "");
const src = root + "art-sources/paper-doll/hero-selected/", old = root + "client/public/paper-doll/hero-library/", hero = root + "client/public/hero-sprites/", out = hero + "helmets/";
const check = process.argv.includes("--check"), W = 320, H = 256, SHEET = 1536;
const cache = new Map(), png = (f) => { if (!cache.has(f)) cache.set(f, readPNG(f)); return cache.get(f); };
const manifest = JSON.parse(readFileSync(hero + "manifest.json", "utf8")), audit = JSON.parse(readFileSync(src + "bake-audit.json", "utf8"));
const itemMeta = JSON.parse(readFileSync(old + "manifest.json", "utf8")).items, items = Object.fromEntries(Object.keys(itemMeta).map((id) => [id, png(`${old}items/${id}.png`)]));
const worn = new Map();
// The finished body in the culture's helmet and cloak. Its shield goes in with the weapon, like the game's own.
const helmeted = (r, tier, helmet, culture) => {
  const k = `${r.body}-${r.pose}/${culture}/${tier}/${r.clip}`, key = `${r.body}-${r.pose}`;
  if (worn.has(k)) return worn.get(k);
  const raw = plainBody(r, tier), b = wear(game, raw, key, tier, helmet, r.fit), [dx, dy] = headShift(game, raw, key, tier), neck = [116 + dx, 101 + dy];
  mantle(b.data, b.w, culture, neck, (x, y) => [r.fit.near, r.fit.far].some(([p, q]) => Math.hypot(x + 0.5 - p, y + 0.5 - q) < 6.5));
  const both = cloak(b.w, b.h, culture, { neck, hem: key.startsWith("mounted") ? 134 + dy : 152, blow: r.clip === "walk" ? 7 : r.clip === "action" ? 4 : 0 }), d = both.data;
  for (let p = 0; p < d.length; p += 4) { const a = b.data[p + 3] / 255; if (!a) continue; const q = d[p + 3] / 255, t = a + q * (1 - a); for (let c = 0; c < 3; c++) d[p + c] = Math.round((b.data[p + c] * a + d[p + c] * q * (1 - a)) / t); d[p + 3] = Math.round(t * 255); }
  worn.set(k, both);
  return both;
};
const kits = {}, SHIELDS = [, "shieldWood", "shieldIron", "shieldSteel"];
const kit = (culture, tier) => kits[culture + tier] ??= (() => { const s = cultureShield(culture, tier), id = SHIELDS[tier]; return { items: { ...items, [id]: s.im }, itemMeta: { ...itemMeta, [id]: { ...itemMeta[id], ...s.meta } } }; })();
const compose = (set, r, body, culture) => composeHero({ body, ...(culture ? kit(culture, set.tier) : { items, itemMeta }), item: set.item, definition: manifest.equipment[set.item], clip: r.clip, frame: r.pose, ...r.fit, tier: set.tier, shield: set.shield });
const plainBody = (r, tier) => png(tier === 1 ? `${src}registered/${r.body}-${r.pose}.png` : `${old}bodies/${r.body}-${r.pose}.png`);
const baseKey = (key, set) => (set.coat ? key.slice(0, -set.coat.length - 1) : key);
// Riding drawings differ only in the horse, so one coat stands for all five.
const sets = Object.entries(manifest.sets).filter(([, s]) => s.tier > 0 && (!s.coat || s.coat === manifest.coats[0]));

// A rider's drawing already holds the horse, and a patch cannot bring back what was behind an old pixel. So where the horse
// shows, a pixel the new gear leaves open or half open becomes its dark edge.
function dressed(set, r, tier, culture, list, plainData) {
  const b = compose(set, r, helmeted(r, tier, list[tier - 1], culture), culture).data, a = plainData ?? compose(set, r, plainBody(r, tier)).data;
  if (!set.coat) return b;
  const coats = manifest.coats.map((c) => png(`${old}horse-${c}-${r.horseFrame}.png`)), horse = coats[0];
  for (let y = 0; y < Math.min(H, horse.h); y++) for (let x = 0; x < horse.w && x + 32 < W; x++) {
    const p = (y * W + x + 32) * 4;
    if (b[p + 3] === 255 || !coats.some((c) => c.data[(y * c.w + x) * 4 + 3]) || (a[p] === b[p] && a[p + 1] === b[p + 1] && a[p + 2] === b[p + 2] && a[p + 3] === b[p + 3])) continue;
    if (!b[p + 3]) b.set([30, 23, 21], p);
    b[p + 3] = 255;
  }
  return b;
}
// The drawings of the moves (extra/), which carry no weapon or shield.
const uprights = new Map();
function moveIn(name, tier, culture, list) {
  const k = culture + tier;
  if (!uprights.has(k)) uprights.set(k, wear(game, plainBody({ body: `foot-a${tier}`, pose: 0 }, tier), `foot-a${tier}-0`, tier, list[tier - 1], { near: [0, 0], far: [0, 0] }));
  return dressMove(game, name, tier, culture, uprights.get(k)).data;
}
// Only what changed: the box, and in it what to clear (opaque) beside what to paint.
function patch(a, b) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  const same = (p) => a[p] === b[p] && a[p + 1] === b[p + 1] && a[p + 2] === b[p + 2] && a[p + 3] === b[p + 3];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!same((y * W + x) * 4)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8Array(w * 2 * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = ((y + y0) * W + x + x0) * 4; if (same(p)) continue; d.set([0, 0, 0, 255], (y * w * 2 + x) * 4); d.set(b.subarray(p, p + 4), (y * w * 2 + w + x) * 4); }
  return { w, h, d, x0, y0 };
}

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
        const a = plain.get(pk), b = dressed(set, r, tier, culture, list, a);
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 4; if (a[p] !== b[p] || a[p + 1] !== b[p + 1] || a[p + 2] !== b[p + 2] || a[p + 3] !== b[p + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
        const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8Array(w * 2 * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = ((y + y0) * W + x + x0) * 4; if (a[p] === b[p] && a[p + 1] === b[p + 1] && a[p + 2] === b[p + 2] && a[p + 3] === b[p + 3]) continue; d.set([0, 0, 0, 255], (y * w * 2 + x) * 4); if (b[p + 3]) d.set(b.subarray(p, p + 4), (y * w * 2 + w + x) * 4); }
        const id = createHash("sha1").update(`${w}x${h}`).update(d).digest("hex");
        if (!known.has(id)) { known.set(id, tiles.length); tiles.push({ w, h, d }); }
        return [known.get(id), x0, y0];
      });
    }
    const moves = {};
    for (const name of Object.keys(MOVES)) {
      const t = patch(readPNG(`${hero}extra/t${tier}-${name}.png`).data, moveIn(name, tier, culture, list));
      if (!t) continue;
      moves[name] = [tiles.length, t.x0, t.y0];
      tiles.push(t);
    }
    // Shelves, tallest first.
    let x = 0, y = 0, row = 0;
    for (const t of [...tiles].sort((p, q) => q.h - p.h || q.w - p.w)) { if (x + t.w * 2 > SHEET) { x = 0; y += row; row = 0; } t.x = x; t.y = y; x += t.w * 2; row = Math.max(row, t.h); }
    const sheet = { w: SHEET, h: y + row, data: new Uint8Array(SHEET * (y + row) * 4) };
    for (const t of tiles) for (let j = 0; j < t.h; j++) sheet.data.set(t.d.subarray(j * t.w * 8, (j + 1) * t.w * 8), ((t.y + j) * SHEET + t.x) * 4);
    const name = `${culture}-t${tier}`;
    writePNG(`${out}${name}.png`, sheet);
    bytes += readFileSync(`${out}${name}.png`).length;
    index.looks[name] = { sheet: `helmets/${name}.png`, helmet: HELMETS[list[tier - 1]].name, tiles: tiles.map((t) => [t.x, t.y, t.w, t.h]), frames, moves };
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
        if (!full.has(fk)) full.set(fk, dressed(set, r, set.tier, culture, list));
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
  for (const [culture, list] of Object.entries(CULTURE_HELMETS)) for (const tier of [1, 2, 3]) for (const name of Object.keys(MOVES)) {
    const look = index.looks[`${culture}-t${tier}`], sheet = png(hero + look.sheet), d = new Uint8Array(readPNG(`${hero}extra/t${tier}-${name}.png`).data), want = moveIn(name, tier, culture, list), m = look.moves[name];
    if (m) { const [tx, ty, w, h] = look.tiles[m[0]]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = ((ty + y) * sheet.w + tx + x) * 4; if (sheet.data[q + 3]) d.set(sheet.data.subarray(q + w * 4, q + w * 4 + 4), ((m[2] + y) * W + m[1] + x) * 4); } }
    n++; if (d.some((v, p) => v !== want[p])) { off++; where = `${culture}-t${tier}-${name}`; }
  }
  console.log(`${n} drawings checked, ${off} differ from the full painting${off ? ` (worst: ${worst} pixels, ${where})` : ""}`);
  return off;
}
if (check) process.exitCode = verify() ? 1 : 0; else bake();
