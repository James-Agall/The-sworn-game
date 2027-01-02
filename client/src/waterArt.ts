// Q3.0e: how water looks. Every water tile shows one of a few shared surface pictures (WaterLook x flow direction) on
// one small canvas that is redrawn a few times a second with its ripples moved: down the river for rivers, landward
// for the sea, a slow swell for lakes and ponds. No sprite changes texture to animate. Shores are separate, still
// pictures from an atlas, chosen by which of the 8 neighbours are land (water side, drawn over the surface) or water
// (land side, baked into the floor): sand by the sea, mud by rivers, mud and reeds by lakes and in marshes. All
// pictures are 64 px a tile (one screen pixel per picture pixel at zoom 2).
import { Rectangle, Texture, type Renderer } from "pixi.js";
import { textureCanvas } from "./terrainTextures";

// Still water that is not the sea (lakes, ponds, marsh pools) all looks like the lake, so they meet without a seam.
export const WaterLook = { River: 0, Deep: 1, Rough: 2, Lake: 3, Sea: 4 } as const;
export const ShoreStyle = { Sand: 0, Mud: 1, Reeds: 2 } as const;
// Neighbour bits for shore masks, clockwise from north.
export const NEIGHBOURS: readonly [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const S = 64, LOOKS = 5, DIRS = 9, ATLAS = 1024;
// Flow directions as in shared/water.ts FLOW_DIRS (1 = east, clockwise).
const FLOW: readonly [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
// Ripple speed (picture px a second) of the base water and of the streaks over it.
const SPEED = [15, 11, 34, 0, 0], STREAK_SPEED = [26, 19, 52, 0, 0];

// Deterministic 0..1 hash and a value noise that repeats every `period` px (so a pattern tiles seamlessly).
function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function loopNoise(x: number, y: number, cell: number, s: number, period = S): number {
  const n = period / cell, gx = x / cell, gy = y / cell, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
  const at = (a: number, b: number) => hash(((a % n) + n) % n, ((b % n) + n) % n, s);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
// A picture made to repeat without seams: each edge fades into the picture moved half a tile over, so pixels on both
// sides of a tile border come from neighbouring pixels of the one picture (picture centre untouched).
function seamless(c: HTMLCanvasElement): HTMLCanvasElement {
  const g = c.getContext("2d")!, src = g.getImageData(0, 0, c.width, c.height), out = g.createImageData(c.width, c.height), W = c.width, H = c.height;
  const edge = (i: number, n: number) => { const t = Math.min(1, Math.sin(Math.PI * (i + .5) / n) * 2); return t * t * (3 - 2 * t); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const w = edge(x, W) * edge(y, H), a = (y * W + x) * 4, b = (((y + (H >> 1)) % H) * W + (x + (W >> 1)) % W) * 4;
    for (let k = 0; k < 4; k++) out.data[a + k] = Math.round(src.data[a + k] * w + src.data[b + k] * (1 - w));
  }
  g.putImageData(out, 0, 0);
  return c;
}
// For pictures whose pixels are read back: kept in plain memory, not on the graphics card (each read from there waits for it).
const READ: CanvasRenderingContext2DSettings = { willReadFrequently: true };
function makeCanvas(w: number, h = w): HTMLCanvasElement { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

export function createWaterArt(renderer: Renderer, art: { water: Texture; sand: Texture; dirt: Texture; reeds?: Texture }) {
  // ---- Surface patterns (64 px, seamless) ----
  const waterSrc = textureCanvas(art.water, renderer);
  const grade = (tint: string, light: string | null, mode: GlobalCompositeOperation = "multiply") => {
    const c = makeCanvas(S), g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.drawImage(waterSrc, 0, 0, S, S);
    g.globalCompositeOperation = mode; g.fillStyle = tint; g.fillRect(0, 0, S, S);
    if (light) { g.globalCompositeOperation = "screen"; g.fillStyle = light; g.fillRect(0, 0, S, S); }
    g.globalCompositeOperation = "destination-in"; g.drawImage(waterSrc, 0, 0, S, S);
    return seamless(c);
  };
  const base: HTMLCanvasElement[] = [];
  base[WaterLook.River] = grade("#ffffff", "#0a1a1a");
  base[WaterLook.Deep] = grade("#a2b4d2", null);
  base[WaterLook.Rough] = grade("#d8e8f0", "#2a3c48");
  base[WaterLook.Lake] = grade("#c8e2dc", "#061612");
  base[WaterLook.Sea] = grade("#7c98c0", null);
  // Short light streaks along a flow direction, drawn with wrap so the pattern tiles.
  const streaks = (dir: number, count: number, len: number, colour: string, seed: number) => {
    const c = makeCanvas(S), g = c.getContext("2d")!, [fx, fy] = FLOW[dir], k = Math.hypot(fx, fy) || 1;
    g.strokeStyle = colour; g.lineCap = "round";
    for (let i = 0; i < count; i++) {
      const x = hash(i, 1, seed) * S, y = hash(i, 2, seed) * S, l = len * (.5 + hash(i, 3, seed));
      g.lineWidth = hash(i, 4, seed) < .3 ? 2 : 1;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        g.beginPath(); g.moveTo(Math.round(x + ox) + .5, Math.round(y + oy) + .5);
        g.lineTo(Math.round(x + ox + fx / k * l) + .5, Math.round(y + oy + fy / k * l) + .5); g.stroke();
      }
    }
    return c;
  };
  const streak = FLOW.map((_, d) => d ? streaks(d, 9, 9, "rgba(225,245,255,0.55)", 11) : null);
  const foam = FLOW.map((_, d) => d ? streaks(d, 22, 7, "rgba(255,255,255,0.85)", 13) : null);
  // Sea crests (broken light bands across the landward direction) and lake / pond glints repeat only every 3 tiles
  // (L px): still water shows the third of them its tile's place picks (`part` in surface), so no grid shows.
  const L = S * 3;
  const crestFor = (dir: number) => {
    const c = makeCanvas(L), g = c.getContext("2d")!, img = g.createImageData(L, L), [fx, fy] = FLOW[dir];
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
      const t = ((x * fx + y * fy) / L * 2 + loopNoise(x, y, 64, 5, L) * 1.5) * 2 * Math.PI;
      const a = Math.max(0, Math.sin(t)) ** 3 * (.4 + .6 * loopNoise(x, y, 32, 6, L));
      const o = (y * L + x) * 4; img.data[o] = 220; img.data[o + 1] = 240; img.data[o + 2] = 255; img.data[o + 3] = Math.round(a * 42);
    }
    g.putImageData(img, 0, 0); return c;
  };
  const crest = FLOW.map((_, d) => d ? crestFor(d) : null);
  const glint = (() => {
    const c = makeCanvas(L), g = c.getContext("2d")!;
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(235,250,255,${.35 + .4 * hash(i, 9, 21)})`; g.fillRect(Math.floor(hash(i, 7, 21) * L), Math.floor(hash(i, 8, 21) * L), 2 + Math.floor(hash(i, 6, 21) * 4), 1); }
    return c;
  })();

  // ---- The animated surface canvas: one slot per (look, direction or part) in use ----
  const surfaceCanvas = makeCanvas(S * DIRS, S * LOOKS), sg = surfaceCanvas.getContext("2d")!;
  sg.imageSmoothingEnabled = false;
  const surfaceTexture = Texture.from(surfaceCanvas);
  surfaceTexture.source.scaleMode = "nearest";
  const slots = new Map<number, Texture>();
  const patterns = new Map<HTMLCanvasElement, CanvasPattern>();
  const pattern = (c: HTMLCanvasElement) => { let p = patterns.get(c); if (!p) patterns.set(c, p = sg.createPattern(c, "repeat")!); return p; };
  // The sea's waves roll toward the land (the coast is the map edge the sea lies on).
  let seaDir = 1;
  // Fills slot (x, y) with pattern c moved by (ox, oy); part picks which tile-sized piece of a large pattern shows.
  const fill = (c: HTMLCanvasElement, x: number, y: number, ox: number, oy: number, alpha = 1, part = 0) => {
    const p = pattern(c), W = c.width, m = new DOMMatrix();
    const sx = Math.round(ox) - (W > S ? (part % 3) * S : 0), sy = Math.round(oy) - (W > S ? Math.floor(part / 3) * S : 0);
    p.setTransform(m.translateSelf(x + ((sx % W) + W) % W, y + ((sy % W) + W) % W));
    sg.globalAlpha = alpha; sg.fillStyle = p; sg.fillRect(x, y, S, S); sg.globalAlpha = 1;
  };
  const flowing = (look: number) => look === WaterLook.River || look === WaterLook.Deep || look === WaterLook.Rough;
  // Slot column: the flow direction (1..8) for running water, else the tile's part (0..8) of the 3-tile patterns.
  function drawSlot(look: number, col: number, t: number) {
    const x = col * S, y = look * S;
    sg.clearRect(x, y, S, S);
    if (look === WaterLook.Sea) {
      const [sx, sy] = FLOW[seaDir], swell = Math.sin(t * 1.1) * 2.5;
      fill(base[look], x, y, sx * (t * 3 + swell), sy * (t * 3 + swell));
      fill(crest[seaDir]!, x, y, sx * (t * 7 + swell * 2), sy * (t * 7 + swell * 2), .75 + .25 * Math.sin(t * 1.1), col);
    } else if (!flowing(look)) {
      fill(base[look], x, y, Math.sin(t * .7) * 3, Math.cos(t * .5) * 2);
      fill(glint, x, y, Math.sin(t * .4 + 1) * 5, Math.cos(t * .3) * 3, .35 + .3 * Math.sin(t * 1.7), col);
    } else {
      const [fx, fy] = FLOW[col], k = Math.hypot(fx, fy), ux = fx / k, uy = fy / k, v = SPEED[look] * t, w = STREAK_SPEED[look] * t;
      const jx = look === WaterLook.Rough ? Math.sin(t * 9) * 1.5 : 0, jy = look === WaterLook.Rough ? Math.cos(t * 7) * 1.5 : 0;
      fill(base[look], x, y, ux * v + jx, uy * v + jy);
      fill(streak[col]!, x, y, ux * w, uy * w, look === WaterLook.Deep ? .6 : .9);
      if (look === WaterLook.Rough) { fill(foam[col]!, x, y, ux * w * 1.3 - jy, uy * w * 1.3 + jx); fill(foam[col]!, x, y, ux * v * .8 + 23, uy * v * .8 + 37, .6); }
    }
  }
  let lastTick = -1;
  function tick(now: number) {
    for (const p of pages) if (p.fresh) { p.fresh = false; p.texture.source.update(); }
    if (!slots.size || now - lastTick < 66) return;
    lastTick = now;
    const t = now / 1000;
    for (const key of slots.keys()) drawSlot(Math.floor(key / DIRS), key % DIRS, t);
    surfaceTexture.source.update();
  }
  // The surface picture for a water tile: running water by its flow direction (1..8), still water by its part (a river
  // with no known direction looks like a lake).
  function surface(look: number, dir: number, part: number): Texture {
    if (flowing(look) && !dir) look = WaterLook.Lake;
    const col = flowing(look) ? dir : part % 9;
    const key = look * DIRS + col;
    let tex = slots.get(key);
    if (!tex) {
      slots.set(key, tex = new Texture({ source: surfaceTexture.source, frame: new Rectangle(col * S, look * S, S, S) }));
      drawSlot(look, col, performance.now() / 1000); surfaceTexture.source.update();
    }
    return tex;
  }

  // ---- Shores: still pictures in atlas pages ----
  // A floor picture's light and shade moved onto one colour (its edge pixels left out: some floors have a rim).
  const groundOf = (t: Texture, [r, g, b]: number[]) => {
    const c = makeCanvas(S), ctx = c.getContext("2d", READ)!, src = textureCanvas(t, renderer);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 2, 2, src.width - 4, src.height - 4, 0, 0, S, S);
    const d = ctx.getImageData(0, 0, S, S).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11;
    const mean = sum / (d.length / 4);
    for (let i = 0; i < d.length; i += 4) {
      const k = .55 + .45 * (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / mean;
      d[i] = Math.min(255, r * k); d[i + 1] = Math.min(255, g * k); d[i + 2] = Math.min(255, b * k);
    }
    return d;
  };
  const ground = [groundOf(art.sand, [222, 198, 142]), groundOf(art.dirt, [128, 108, 70]), groundOf(art.dirt, [112, 104, 64])];
  // Per style: water-side band width, land-side solid and faded reach, wet-line and shallows colours.
  const STYLE = [
    { band: 15, solid: 10, fade: 26, wet: [248, 250, 240, 215], shallow: [170, 225, 215, 110] },
    { band: 8, solid: 3, fade: 16, wet: [200, 196, 160, 120], shallow: [120, 132, 92, 95] },
    { band: 9, solid: 3, fade: 16, wet: [190, 196, 150, 110], shallow: [104, 128, 84, 105] },
  ];
  const pages: { canvas: HTMLCanvasElement; texture: Texture; used: number; fresh: boolean }[] = [];
  const shoreCache = new Map<string, Texture | null>();
  function place(img: ImageData): Texture {
    let page = pages[pages.length - 1];
    if (!page || page.used >= (ATLAS / S) ** 2) {
      const canvas = makeCanvas(ATLAS), texture = Texture.from(canvas);
      texture.source.scaleMode = "nearest";
      pages.push(page = { canvas, texture, used: 0, fresh: false });
    }
    const n = page.used++, x = (n % (ATLAS / S)) * S, y = Math.floor(n / (ATLAS / S)) * S;
    page.canvas.getContext("2d")!.putImageData(img, x, y);
    page.fresh = true; // sent to the card once a frame (tick), however many tiles were added
    return new Texture({ source: page.texture.source, frame: new Rectangle(x, y, S, S) });
  }
  // Distance (px) from a picture pixel to the nearest flagged neighbour square, with the corner between two flagged
  // side neighbours rounded off (radius `round`) and a lone flagged corner square reaching `corner` px further, so
  // a bank curves instead of turning square corners and a staircase of tiles reads as a slope.
  function distanceField(mask: number, round: number, corner = 0): Float32Array {
    const out = new Float32Array(S * S);
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const x = px + .5, y = py + .5;
      let d = Infinity;
      for (let b = 0; b < 8; b++) {
        if (!(mask & (1 << b))) continue;
        const [dx, dy] = NEIGHBOURS[b], ex = Math.max(dx * S - x, 0, x - (dx * S + S)), ey = Math.max(dy * S - y, 0, y - (dy * S + S));
        const lone = dx && dy && !(mask & (1 << ((b + 1) % 8))) && !(mask & (1 << ((b + 7) % 8)));
        d = Math.min(d, Math.hypot(ex, ey) - (lone ? corner : 0));
      }
      if (round) for (let b = 0; b < 8; b += 2) {
        const b2 = (b + 2) % 8;
        if (!(mask & (1 << b)) || !(mask & (1 << b2))) continue;
        const da = [y, S - x, S - y, x][b / 2], db = [y, S - x, S - y, x][b2 / 2];
        d = Math.min(d, round - Math.hypot(Math.max(round - da, 0), Math.max(round - db, 0)));
      }
      out[py * S + px] = d;
    }
    return out;
  }
  // A ragged edge that repeats every tile, so a long straight shore has no seam.
  const wobble = (x: number, y: number) => (loopNoise(x, y, 16, 31) - .5) * 5 + (loopNoise(x, y, 8, 32) - .5) * 2.5;
  // Reed clumps (the marsh reeds picture, small) where `near` allows, kept off the tile's sides so none is cut off.
  const reedSrc = art.reeds ? textureCanvas(art.reeds, renderer) : null;
  function reeds(img: ImageData, near: (x: number, y: number) => boolean, variant: number): ImageData {
    if (!reedSrc) return img;
    const c = makeCanvas(S), g = c.getContext("2d", READ)!;
    g.putImageData(img, 0, 0);
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      const x = 9 + Math.floor(hash(i, 1, 40 + variant) * (S - 18)), y = 20 + Math.floor(hash(i, 2, 40 + variant) * (S - 22));
      if (near(x, y) && spots.every(([sx, sy]) => Math.abs(sx - x) + Math.abs(sy - y) > 12)) spots.push([x, y, 13 + hash(i, 3, 40 + variant) * 8]);
      if (spots.length >= 3) break;
    }
    spots.sort((p, q) => p[1] - q[1]);
    for (const [x, y, h] of spots) { const w = h * reedSrc.width / reedSrc.height; g.drawImage(reedSrc, Math.round(x - w / 2), Math.round(y - h), Math.round(w), Math.round(h)); }
    return g.getImageData(0, 0, S, S);
  }
  // Water side: the bank's ground at the very edge, a wet line, then a fading shallows tint.
  function shore(style: number, landMask: number, variant = 0): Texture | undefined {
    if (!landMask) return undefined;
    variant = style === ShoreStyle.Reeds ? variant & 1 : 0;
    const key = `w${style}:${landMask}:${variant}`;
    if (shoreCache.has(key)) return shoreCache.get(key) ?? undefined;
    const st = STYLE[style], gr = ground[style], field = distanceField(landMask, 26, 9);
    let img = new ImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const px = i % S, py = (i / S) | 0, d = field[i] - wobble(px, py), o = i * 4;
      let r = 0, g = 0, b = 0, a = 0;
      if (d < st.band - 2) { const dark = d > st.band - 5 ? .82 : 1; r = gr[o] * dark; g = gr[o + 1] * dark; b = gr[o + 2] * dark; a = 255; }
      else if (d < st.band + 1) [r, g, b, a] = st.wet;
      else if (d < st.band + 13) { [r, g, b] = st.shallow; a = st.shallow[3] * (1 - (d - st.band - 1) / 12); }
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = a;
    }
    if (style === ShoreStyle.Reeds) img = reeds(img, (x, y) => { const d = field[y * S + x] - wobble(x, y); return d > st.band - 3 && d < st.band + 7; }, variant);
    const tex = place(img);
    shoreCache.set(key, tex);
    return tex;
  }
  // Land side: the same ground spilling out of the water's edge, solid then dithered away into the grass.
  function bank(style: number, waterMask: number, variant = 0): Texture | undefined {
    if (!waterMask) return undefined;
    variant = style === ShoreStyle.Reeds ? variant & 1 : 0;
    const key = `l${style}:${waterMask}:${variant}`;
    if (shoreCache.has(key)) return shoreCache.get(key) ?? undefined;
    const st = STYLE[style], gr = ground[style], field = distanceField(waterMask, 0);
    let img = new ImageData(S, S);
    let any = false;
    for (let i = 0; i < S * S; i++) {
      const px = i % S, py = (i / S) | 0, d = field[i] + wobble(px, py) * .8, o = i * 4;
      const keep = d < st.solid || (d < st.fade && hash(px >> 1, py >> 1, 77) < (st.fade - d) / (st.fade - st.solid));
      if (!keep) continue;
      any = true;
      img.data[o] = gr[o]; img.data[o + 1] = gr[o + 1]; img.data[o + 2] = gr[o + 2]; img.data[o + 3] = 255;
    }
    if (style === ShoreStyle.Reeds) img = reeds(img, (x, y) => field[y * S + x] < 9 && hash(x >> 3, y >> 3, 91 + variant) < .6, variant + 2);
    const tex = any ? place(img) : null;
    shoreCache.set(key, tex);
    return tex ?? undefined;
  }
  // A floor picture spilling about half a tile over its edges, dithered away (the marsh floor into the land around it,
  // so a marsh has no square outline). mask: the neighbours that have this floor.
  function fringe(floor: Texture, mask: number): Texture | undefined {
    if (!mask) return undefined;
    const key = `f${floor.uid}:${mask}`;
    if (shoreCache.has(key)) return shoreCache.get(key) ?? undefined;
    const c = makeCanvas(S), g = c.getContext("2d", READ)!;
    g.imageSmoothingEnabled = false;
    g.drawImage(textureCanvas(floor, renderer), 0, 0, S, S);
    const img = g.getImageData(0, 0, S, S), field = distanceField(mask, 0);
    for (let i = 0; i < S * S; i++) {
      const px = i % S, py = (i / S) | 0, d = field[i] + wobble(px, py) * 1.6;
      if (!(hash(px >> 1, py >> 1, 78) < (34 - d) / 34)) img.data[i * 4 + 3] = 0;
    }
    const tex = place(img);
    shoreCache.set(key, tex);
    return tex;
  }
  // A whole-tile ground picture (marsh) with the sides facing `open` neighbours dithered away, so a patch of them has
  // a ragged outline instead of square corners.
  function soften(picture: Texture, open: number): Texture {
    if (!open) return picture;
    const key = `m${picture.uid}:${open}`;
    const hit = shoreCache.get(key);
    if (hit) return hit;
    const c = makeCanvas(S), g = c.getContext("2d", READ)!;
    g.imageSmoothingEnabled = false;
    g.drawImage(textureCanvas(picture, renderer), 0, 0, S, S);
    const img = g.getImageData(0, 0, S, S), field = distanceField(open, 0);
    for (let i = 0; i < S * S; i++) {
      const px = i % S, py = (i / S) | 0, d = field[i] + wobble(px, py) * 1.4 - 2;
      if (d < 16 && !(hash(px >> 1, py >> 1, 79) < d / 16)) img.data[i * 4 + 3] = 0;
    }
    const tex = place(img);
    shoreCache.set(key, tex);
    return tex;
  }
  function setCoast(coast: "N" | "E" | "S" | "W" | undefined) { seaDir = coast === "N" ? 3 : coast === "S" ? 7 : coast === "E" ? 5 : 1; }
  return { surface, tick, shore, bank, fringe, soften, setCoast, flowIndex: (dx: number, dy: number) => FLOW.findIndex(([x, y]) => x === dx && y === dy) };
}
export type WaterArt = ReturnType<typeof createWaterArt>;
