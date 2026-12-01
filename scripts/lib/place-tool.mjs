// place-tool.mjs: shared by slice-paper-doll.mjs and paper-doll-report.mjs.
// Draw a (normalised) tool image into a cell with its pivot at `p`, rotated by `deg` (clockwise, y down), optionally mirrored
// across the blade axis and squeezed along it by `scale`. Bilinear, alpha-over. Used for the anchors search and for recomposition.
export function placeTool(dst, tool, pivot, p, deg, flip = false, scale = 1) {
  const a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), R = Math.hypot(tool.w, tool.h);
  for (let y = Math.floor(p[1] - R); y <= p[1] + R; y++) for (let x = Math.floor(p[0] - R); x <= p[0] + R; x++) {
    if (x < 0 || y < 0 || x >= dst.w || y >= dst.h) continue;
    const dx = x + 0.5 - p[0], dy = y + 0.5 - p[1];
    let lx = (dx * ca + dy * sa) / scale, ly = -dx * sa + dy * ca; if (flip) ly = -ly;
    const sx = lx + pivot[0] - 0.5, sy = ly + pivot[1] - 0.5, ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
    let al = 0; const rgb = [0, 0, 0];
    for (const [ox, oy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
      const X = ix + ox, Y = iy + oy; if (X < 0 || Y < 0 || X >= tool.w || Y >= tool.h) continue;
      const k = (Y * tool.w + X) * 4, aa = tool.data[k + 3] * w; al += aa; for (let c = 0; c < 3; c++) rgb[c] += tool.data[k + c] * aa;
    }
    if (al < 1) continue;
    const o = (y * dst.w + x) * 4, sA = al / 255, dA = dst.data[o + 3] / 255, oA = sA + dA * (1 - sA);
    for (let c = 0; c < 3; c++) dst.data[o + c] = Math.round(((rgb[c] / al) * sA + dst.data[o + c] * dA * (1 - sA)) / oA);
    dst.data[o + 3] = Math.round(oA * 255);
  }
}
