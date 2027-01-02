// The coach's straw man: the field scarecrow without its grass, wearing the face of the archery target.
//   node art-sources/straw-man/make.mjs <sprite-making skill folder>   (run in the repository's root)
import { pathToFileURL } from "node:url";
const { readPNG, writePNG } = await import(pathToFileURL(`${process.argv[2]}/png.mjs`));
const a = readPNG("client/public/sprites/crops/scarecrow.png"), b = readPNG("client/public/sprites/festival/target_butt.png");
const W = 88, H = 90, out = { w: W, h: H, data: new Uint8Array(W * H * 4) };
const at = (im, x, y) => (y * im.w + x) * 4;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const sx = x + 6, sy = y + 3;
  if (sy >= 73 && (sx < 42 || sx > 56)) continue; // the grass at its foot
  for (let c = 0; c < 4; c++) out.data[at(out, x, y) + c] = a.data[at(a, sx, sy) + c];
}
// The target's disc (middle 62.5, 62, radius 36), made small by averaging, with a dark rim like the rest of the art.
const cx = 43.5, cy = 54.5, r = 13, k = 36 / r, N = 4;
for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) {
  let sum = [0, 0, 0], cover = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const px = x + (i + 0.5) / N, py = y + (j + 0.5) / N, d = Math.hypot(px - cx, py - cy);
    if (d > r + 1.6) continue;
    cover++;
    const p = d > r - 0.2 ? null : at(b, Math.round(62.5 + (px - cx) * k), Math.round(62 + (py - cy) * k));
    const col = p === null || b.data[p + 3] < 200 ? [30, 22, 18] : [b.data[p], b.data[p + 1], b.data[p + 2]];
    for (let c = 0; c < 3; c++) sum[c] += col[c];
  }
  if (!cover) continue;
  const o = at(out, x, y), f = cover / (N * N);
  for (let c = 0; c < 3; c++) out.data[o + c] = Math.round((sum[c] / cover) * f + out.data[o + c] * (1 - f));
  out.data[o + 3] = Math.max(out.data[o + 3], Math.round(255 * f));
}
writePNG("client/public/sprites/straw-man.png", out);
