// The Orchard Lodge's three levels, put together from the game's own art: the cottages, an apple tree beside the house and
// the Forager's Hut's fruit baskets at the wall. Run: node art-sources/orchard-lodge-2026-12-28/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG } from "../../scripts/lib/png.mjs";

const DIR = fileURLToPath(new URL("../../client/public/sprites/", import.meta.url)), N = 128;
const load = (f) => { const p = decodePNG(readFileSync(DIR + f)); return { w: p.w ?? p.width, h: p.h ?? p.height, data: p.data }; };
// A box of `src` (inside `keep`, when given) drawn at (x, y), `k` times as large, averaged over the area of each pixel.
function put(out, src, [sx, sy, sw, sh], x, y, k, keep) {
  const S = 6;
  for (let oy = 0; oy < Math.round(sh * k); oy++) for (let ox = 0; ox < Math.round(sw * k); ox++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const px = sx + (ox + (i + 0.5) / S) / k, py = sy + (oy + (j + 0.5) / S) / k;
      if (px >= sx + sw || py >= sy + sh || (keep && !keep(px, py))) continue;
      const q = (Math.floor(py) * src.w + Math.floor(px)) * 4, al = src.data[q + 3];
      r += src.data[q] * al; g += src.data[q + 1] * al; b += src.data[q + 2] * al; a += al;
    }
    const X = x + ox, Y = y + oy;
    if (!a || X < 0 || Y < 0 || X >= N || Y >= N) continue;
    const t = (Y * N + X) * 4, sa = a / (S * S * 255), da = out[t + 3] / 255, oa = sa + da * (1 - sa);
    [r / a, g / a, b / a].forEach((c, n) => { out[t + n] = Math.round((c * sa + out[t + n] * da * (1 - sa)) / oa); });
    out[t + 3] = Math.round(oa * 255);
  }
}
const hut = load("foragerHut.png"), tree = load("orchard.png");
const RED = [18, 95, 27, 31], GOLD = [87, 95, 26, 31];
// A basket alone: a heap of fruit over a barrel, without the wall behind it.
const basket = (cx) => (x, y) => (y < 108 ? ((x - cx) / 12.4) ** 2 + ((y - 108.5) / 11.5) ** 2 < 1 : Math.abs(x - cx) < 12.4 - (y - 108) * 0.09 && y < 125);
const full = (p) => [0, 0, p.w, p.h];
for (const [name, house, gold] of [["orchardLodge", "cottage.png", false], ["orchardLodgeLv2", "cottageLv2.png", false], ["orchardLodgeLv3", "bigCottage.png", true]]) {
  const out = new Uint8Array(N * N * 4), h = load(house), K = 0.86;
  put(out, h, full(h), N - Math.round(N * K) + 2, N - Math.round(N * K) - 2, K);
  // The tree stands before the left corner, clear of the door.
  put(out, tree, full(tree), -3, 63, 0.5);
  if (gold) put(out, hut, GOLD, 102, 97, 0.9, basket(99));
  put(out, hut, RED, 46, 97, 0.9, basket(31));
  writeFileSync(`${DIR}${name}.png`, encodePNG({ w: N, h: N, data: out }));
}
