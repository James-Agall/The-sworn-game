// The Prison, put together from the game's own art: the City Watch house without its bell and shield, with the camp
// cage's barred door in the arch. Run: node art-sources/prison-2026-12-29/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG } from "../../scripts/lib/png.mjs";

const DIR = fileURLToPath(new URL("../../client/public/sprites/", import.meta.url));
const load = (f) => { const p = decodePNG(readFileSync(DIR + f)); return { w: p.w ?? p.width, h: p.h ?? p.height, data: p.data }; };
const watch = load("industry-complete/city-watch.png"), cage = load("regions-v2/cage.png");
const out = new Uint8Array(watch.data), W = watch.w;
const clear = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) out[(y * W + x) * 4 + 3] = 0; };
const copy = (sx, sy, w, h, dx, dy) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) out[((dy + y) * W + dx + x) * 4 + k] = watch.data[((sy + y) * W + sx + x) * 4 + k]; };
// The sliver of the next picture on the sheet, and the bell with its arm.
clear(236, 0, W, watch.h);
clear(0, 96, 31, 152);
// Stone over the shield: the plain wall under the lantern.
copy(172, 200, 46, 36, 44, 162); copy(172, 200, 46, 14, 44, 196);
// The barred door, averaged down into the arch; the arch's round top stays (only what lies inside it is painted).
const [sx, sy, sw, sh] = [80, 88, 98, 142], [ax, ay, aw, ah] = [96, 163, 61, 74];
const inArch = (x, y) => { const cx = ax + aw / 2, r = aw / 2; return y >= ay + r ? true : (x - cx) ** 2 + (y - ay - r) ** 2 <= r * r; };
for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
  if (!inArch(ax + x + 0.5, ay + y + 0.5)) continue;
  let r = 0, g = 0, b = 0, a = 0; const S = 5;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const q = (Math.floor(sy + ((y + (j + 0.5) / S) * sh) / ah) * cage.w + Math.floor(sx + ((x + (i + 0.5) / S) * sw) / aw)) * 4, al = cage.data[q + 3];
    r += cage.data[q] * al; g += cage.data[q + 1] * al; b += cage.data[q + 2] * al; a += al;
  }
  const t = ((ay + y) * W + ax + x) * 4, sa = a / (S * S * 255);
  // Darkness behind the bars.
  const dark = [24, 19, 17];
  for (let k = 0; k < 3; k++) out[t + k] = Math.round((a ? [r, g, b][k] / a : 0) * sa + dark[k] * (1 - sa));
  out[t + 3] = 255;
}
writeFileSync(`${DIR}prison.png`, encodePNG({ w: W, h: watch.h, data: out }));
