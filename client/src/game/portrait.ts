// Cuts a drawn figure out of its empty surroundings, for the talk window's picture: head to hip, a little air around it.
export function trimmed(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width, h = src.height, copy = document.createElement("canvas");
  copy.width = w; copy.height = h;
  const g = copy.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(src, 0, 0);
  const px = g.getImageData(0, 0, w, h).data;
  let l = w, r = 0, t = h, b = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  if (l > r) return copy;
  const tall = (b - t + 1) * 0.72, out = document.createElement("canvas"), wide = tall * 72 / 88;
  out.width = 144; out.height = 176;
  const to = out.getContext("2d")!;
  to.imageSmoothingQuality = "high";
  to.drawImage(copy, (l + r + 1) / 2 - wide / 2, t - tall * 0.08, wide, tall, 0, 0, 144, 176);
  return out;
}
