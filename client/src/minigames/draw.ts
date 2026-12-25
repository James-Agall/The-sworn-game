// Phase 7b mini games: the drawings the games share, on a 640 x 380 canvas in the parchment's colours. Each part here
// draws a part of shared/src/minigames/parts.ts.
import { MINI_H, MINI_W, type MiniIo } from "@colony/shared/minigames";
import { MINI_ART, miniUrl } from "./art";
import type { Heat, Marks, Needle, Pt, Rhythm, Trace } from "@colony/shared/minigames/parts";

export type G = CanvasRenderingContext2D;
export interface View<S = any> { (g: G, s: S, io: MiniIo, t: number, ease: number): void }
export const INK = "#392b1d", BROWN = "#6e5436", TAN = "#a88856", CREAM = "#fff1cf", GOOD = "#4f7a2a", BAD = "#a02a1c", GOLD = "#d9a020";

const images = new Map<string, HTMLImageElement>();
function load(url: string): HTMLImageElement | undefined {
  let img = images.get(url);
  if (!img) { img = new Image(); img.src = url; images.set(url, img); }
  return img.complete && img.naturalWidth ? img : undefined;
}
// Fetch a game's painted pieces while its offer is read, so that the round opens with them.
export const warm = (game: string) => { for (const k of ["shared", game]) for (const n of MINI_ART[k] ?? []) load(miniUrl(`${k}/${n}`)); };
// A sprite centred on (x, y), h high; nothing until it has loaded (or if the file is missing).
export function sprite(g: G, url: string, x: number, y: number, h: number, angle = 0, alpha = 1, flip = false, dyeing?: string): boolean {
  const img = load(url);
  if (!img) return false;
  const w = (h * img.naturalWidth) / img.naturalHeight;
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  if (flip) g.scale(-1, 1);
  g.globalAlpha *= alpha;
  g.drawImage(dyeing ? dye(url, img, dyeing) : img, -w / 2, -h / 2, w, h);
  g.restore();
  return true;
}
// A painted piece (art.ts) centred on (x, y), its whole canvas h high.
export const art = (g: G, name: string, x: number, y: number, h: number, angle = 0, alpha = 1, flip = false, dyeing?: string) => sprite(g, miniUrl(name), x, y, h, angle, alpha, flip, dyeing);
// The drawn part of a picture, without its clear edge: x, y, w, h.
const drawn = new Map<string, [number, number, number, number]>();
function boundsOf(name: string, img: HTMLImageElement) {
  let b = drawn.get(name);
  if (b) return b;
  const c = document.createElement("canvas"), w = (c.width = img.naturalWidth), h = (c.height = img.naturalHeight), q = c.getContext("2d", { willReadFrequently: true })!;
  q.drawImage(img, 0, 0);
  const d = q.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 7) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  drawn.set(name, (b = x1 > x0 ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, w, h]));
  return b;
}
const dyed = new Map<string, HTMLCanvasElement>();
function dye(name: string, img: HTMLImageElement, color: string) {
  const key = name + color;
  let c = dyed.get(key);
  if (!c) {
    dyed.set(key, (c = document.createElement("canvas")));
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const q = c.getContext("2d")!;
    q.drawImage(img, 0, 0);
    q.globalCompositeOperation = "multiply";
    q.fillStyle = color;
    q.fillRect(0, 0, c.width, c.height);
    q.globalCompositeOperation = "destination-in";
    q.drawImage(img, 0, 0);
  }
  return c;
}
// A painted piece whose drawn part fills the box from (x, y), w by h. `part` takes only a share of it (left, top, right,
// bottom, 0-1); `dye` colours it. False while it has not loaded.
export function fit(g: G, name: string, x: number, y: number, w: number, h: number, o: { alpha?: number; angle?: number; flip?: boolean; part?: [number, number, number, number]; dye?: string } = {}): boolean {
  const img = load(miniUrl(name));
  if (!img) return false;
  const [bx, by, bw, bh] = boundsOf(name, img), [l, t, r, b] = o.part ?? [0, 0, 1, 1];
  g.save();
  g.translate(x + w / 2, y + h / 2);
  if (o.angle) g.rotate(o.angle);
  if (o.flip) g.scale(-1, 1);
  g.globalAlpha *= Math.max(0, Math.min(1, o.alpha ?? 1));
  g.drawImage(o.dye ? dye(name, img, o.dye) : img, bx + l * bw, by + t * bh, (r - l) * bw, (b - t) * bh, -w / 2, -h / 2, w, h);
  g.restore();
  return true;
}
// A small fire standing on (x, base), h high; `i` sets fires side by side out of step.
export const flame = (g: G, x: number, base: number, h: number, t: number, i = 0) => fit(g, `shared/flame${Math.floor(t * 9 + i * 1.7) % 4}`, x - h * 0.42, base - h, h * 0.84, h);
// A puff of smoke or steam at k of its life (0-1).
export const puff = (g: G, x: number, y: number, k: number, size: number, alpha = 1) => art(g, `shared/smoke_puff${Math.max(0, Math.min(3, Math.floor(k * 4)))}`, x, y, size, 0, alpha);
// The wind's pennant: its pole foot at (x, base), h high, `force` 0-1, blowing right (dir 1) or left.
export const windFlag = (g: G, x: number, base: number, h: number, force: number, dir: number) =>
  art(g, `shared/wind_flag${Math.max(0, Math.min(3, Math.round(force * 3)))}`, x + dir * h * 0.41, base - h * 0.45, h, 0, 1, dir < 0);
export const icon = (name: string) => `/sprites/icons/${name}.png`;
export const station = (name: string) => `/sprites/workstations/${name}.png`;

export function text(g: G, s: string, x: number, y: number, size = 15, color = INK, align: CanvasTextAlign = "center", bold = false) {
  g.font = `${bold ? "bold " : ""}${size}px Georgia, serif`;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.fillText(s, x, y);
}
export function box(g: G, x: number, y: number, w: number, h: number, fill: string, stroke?: string, r = 5, lw = 2) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
export function disc(g: G, x: number, y: number, r: number, fill: string, stroke?: string, lw = 2) {
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
export function line(g: G, pts: readonly Pt[], color: string, lw: number, dash: number[] = [], closed = false) {
  if (pts.length < 2) return;
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  if (closed) g.closePath();
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.lineCap = g.lineJoin = "round";
  g.setLineDash(dash);
  g.stroke();
  g.setLineDash([]);
}
export function poly(g: G, pts: readonly Pt[], fill: string, stroke?: string, lw = 2) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}

// A still, seeded scatter of marks for the grounds below.
const speck = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
export type Ground = "bench" | "stone" | "grass" | "dirt" | "wood" | "dark" | "water" | "sky" | "cloth";
const GROUND: Record<Ground, [string, string]> = {
  bench: ["#b98d58", "#8d6536"], stone: ["#8f8a80", "#6d685f"], grass: ["#7f9a52", "#64803d"], dirt: ["#93734c", "#745736"], wood: ["#a67c4b", "#7a5730"],
  dark: ["#3a2d25", "#251c17"], water: ["#4f86a0", "#3a6b85"], sky: ["#b9cfd2", "#8fb0b8"], cloth: ["#d9c9a4", "#bfa97c"],
};
const grounds = new Map<Ground, HTMLCanvasElement>();
// True once it is the painted one.
export function ground(g: G, kind: Ground): boolean {
  const painted = load(miniUrl(`shared/bg_${kind}`));
  if (painted) { g.drawImage(painted, 0, 0, MINI_W, MINI_H); return true; }
  let c = grounds.get(kind);
  if (!c) {
    c = document.createElement("canvas");
    c.width = MINI_W;
    c.height = MINI_H;
    const q = c.getContext("2d")!, [a, b] = GROUND[kind];
    const grad = q.createLinearGradient(0, 0, 0, MINI_H);
    grad.addColorStop(0, a);
    grad.addColorStop(1, b);
    q.fillStyle = grad;
    q.fillRect(0, 0, MINI_W, MINI_H);
    if (kind === "bench" || kind === "wood") {
      for (let y = 0, i = 0; y < MINI_H; y += 48, i++) {
        q.fillStyle = "#0000002a";
        q.fillRect(0, y, MINI_W, 2);
        for (let k = 0; k < 7; k++) line(q, [{ x: speck(i, k) * MINI_W, y: y + 6 + speck(k, i) * 38 }, { x: speck(i, k) * MINI_W + 60 + speck(k, i + 9) * 120, y: y + 6 + speck(k, i) * 38 }], "#00000014", 1.5);
      }
    } else if (kind === "stone") {
      for (let y = 0, i = 0; y < MINI_H; y += 42, i++) for (let x = i % 2 ? -40 : 0; x < MINI_W; x += 80) box(q, x + 2, y + 2, 76, 38, `rgba(255,255,255,${0.03 + speck(x, i) * 0.07})`, "#0000001c", 6, 1);
    } else if (kind === "water" || kind === "sky") {
      for (let i = 0; i < 26; i++) { const x = speck(i, 1) * MINI_W, y = speck(i, 2) * MINI_H; line(q, [{ x, y }, { x: x + 30 + speck(i, 3) * 60, y }], "#ffffff22", 2); }
    } else {
      for (let i = 0; i < 420; i++) {
        const x = speck(i, 1) * MINI_W, y = speck(i, 2) * MINI_H;
        if (kind === "grass") line(q, [{ x, y }, { x: x + 2, y: y - 6 }], i % 2 ? "#ffffff1e" : "#0000001e", 1.5);
        else disc(q, x, y, 0.8 + speck(i, 3) * 1.8, i % 2 ? "#ffffff14" : "#0000001a");
      }
    }
    const v = q.createRadialGradient(MINI_W / 2, MINI_H / 2, 160, MINI_W / 2, MINI_H / 2, 400);
    v.addColorStop(0, "#00000000");
    v.addColorStop(1, "#00000055");
    q.fillStyle = v;
    q.fillRect(0, 0, MINI_W, MINI_H);
    grounds.set(kind, c);
  }
  g.drawImage(c, 0, 0);
  return false;
}

// ---- the parts ----
export function drawRhythm(g: G, r: Rhythm, y: number, labels: string[] = ["Space"], colors = ["#c98a2b", "#5b7f9c", "#7a9a45", "#a05a86"]) {
  const x0 = 110, w = 480, lane = 34, speed = 190, h = lane * labels.length;
  box(g, x0 - 70, y - 4, w + 70, h + 8, "#fff4d8dd", BROWN);
  const wide = Math.max(8, r.window * speed);
  g.fillStyle = "#6e543633";
  g.fillRect(x0 - wide, y, wide * 2, h);
  g.fillStyle = BROWN;
  g.fillRect(x0 - 1.5, y, 3, h);
  labels.forEach((l, i) => text(g, l, x0 - 48, y + lane * (i + 0.5), 13, INK, "center", true));
  g.save();
  g.beginPath();
  g.rect(x0 - 40, y, w + 30, h);
  g.clip();
  for (const b of r.beats) {
    const x = x0 + (b.at - r.time) * speed;
    if (x < x0 - 40 || x > x0 + w) continue;
    disc(g, x, y + lane * (b.lane + 0.5), 11, b.hit === undefined ? colors[b.lane % colors.length] : b.hit > 0 ? GOOD : "#a02a1c55", INK);
  }
  g.restore();
  if (r.last && r.time - r.last.time < 0.4) text(g, r.last.q > 0.85 ? "Perfect" : r.last.q > 0 ? "Good" : "Off the beat", x0, y - 16, 15, r.last.q > 0 ? "#efffc4" : "#ffc9b8", "center", true);
}
export function drawNeedle(g: G, n: Needle, x: number, y: number, w: number, h = 22) {
  box(g, x, y, w, h, "#fff4d8dd", BROWN);
  g.fillStyle = "#7aa24a";
  g.fillRect(x + n.from * w, y + 2, (n.to - n.from) * w, h - 4);
  g.fillStyle = "#c9e08c";
  g.fillRect(x + ((n.from + n.to) / 2) * w - 2, y + 2, 4, h - 4);
  g.fillStyle = BAD;
  g.fillRect(x + n.pos * w - 2, y - 5, 4, h + 10);
}
// An upright gauge: heat, pressure. The band to hold is green.
export function drawHeat(g: G, h: Heat, x: number, y: number, tall: number, label = "Heat") {
  const w = 26, yy = (v: number) => y + tall * (1 - v);
  const grad = g.createLinearGradient(0, y + tall, 0, y);
  grad.addColorStop(0, "#5a2a1a");
  grad.addColorStop(0.45, "#d0501c");
  grad.addColorStop(0.75, "#f3b13a");
  grad.addColorStop(1, "#fff7d8");
  box(g, x, y, w, tall, "#241a14", INK);
  g.fillStyle = grad;
  g.fillRect(x + 3, yy(h.v), w - 6, tall * h.v);
  g.strokeStyle = "#8ed04a";
  g.lineWidth = 3;
  g.strokeRect(x - 4, yy(h.hi), w + 8, tall * (h.hi - h.lo));
  text(g, label, x + w / 2, y + tall + 14, 13, CREAM, "center", true);
}
export function drawTrace(g: G, tr: Trace, color = "#392b1d99", done = GOOD) {
  line(g, tr.pts.slice(Math.max(0, tr.at - 1)), "#fff4d855", tr.tol * 2);
  line(g, tr.pts.slice(Math.max(0, tr.at - 1)), color, 3, [8, 7]);
  line(g, tr.pts.slice(0, tr.at), done, 5);
  const p = tr.pts[Math.min(tr.at, tr.pts.length - 1)];
  if (tr.at < tr.pts.length) disc(g, p.x, p.y, 8, GOLD, INK);
}
export function meter(g: G, x: number, y: number, w: number, v: number, label: string, color = GOOD) {
  box(g, x, y, w, 14, "#fff4d8cc", BROWN, 4, 1.5);
  g.fillStyle = color;
  g.fillRect(x + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, v)), 10);
  text(g, label, x + w / 2, y - 9, 12, CREAM, "center", true);
}
export function note(g: G, s: string, y = 24, color = INK) {
  g.font = "bold 16px Georgia, serif";
  const w = g.measureText(s).width + 26;
  box(g, MINI_W / 2 - w / 2, y - 14, w, 28, "#fff4d8e8", BROWN);
  text(g, s, MINI_W / 2, y, 16, color, "center", true);
}
export function pointer(g: G, io: MiniIo, r = 7, color = "#fff1cfcc") { disc(g, io.x, io.y, r, "#00000000", color); }
// Marks to strike: a ring closes on each as its moment comes.
export function drawMarks(g: G, m: Marks, color = "#ffe08a") {
  for (const k of m.list) {
    const left = k.at - m.time;
    if (k.hit !== undefined) { if (left > -0.6) disc(g, k.x, k.y, 10, k.hit > 0 ? `rgba(255,240,190,${Math.max(0, 0.9 + left)})` : `rgba(60,20,12,${Math.max(0, 0.9 + left)})`); continue; }
    if (left > 1.3) continue;
    disc(g, k.x, k.y, m.reach * 0.5, color, INK);
    disc(g, k.x, k.y, m.reach * 0.5 + Math.max(0, left) * 42, "#00000000", Math.abs(left) <= m.window ? "#b8f27a" : CREAM, 3);
  }
  if (m.last && m.time - m.last.time < 0.4) text(g, m.last.q > 0.8 ? "Perfect" : m.last.q > 0 ? "Good" : "Miss", m.last.x, m.last.y - 34 - (m.time - m.last.time) * 30, 15, m.last.q > 0 ? "#d8f7a4" : "#ffb09a", "center", true);
}
// Hand tools drawn flat, the working end at (x, y).
export function tool(g: G, kind: "hammer" | "chisel" | "needle", x: number, y: number, angle = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  if (kind === "hammer" ? art(g, "shared/hammer", 8, -20, 86) : kind === "chisel" ? art(g, "shared/chisel", 0, -30, 68) : art(g, "shared/needle", 16, -25, 56)) { g.restore(); return; }
  if (kind === "hammer") {
    box(g, 4, -44, 10, 62, "#8a5a30", INK, 4);
    box(g, -14, -54, 44, 22, "#7b7d82", INK, 4);
  } else if (kind === "chisel") {
    poly(g, [{ x: 0, y: 0 }, { x: 8, y: -34 }, { x: 18, y: -30 }], "#b9bcc0", INK);
    box(g, 7, -58, 13, 28, "#8a5a30", INK, 4);
  } else {
    line(g, [{ x: 0, y: 0 }, { x: 14, y: -40 }], INK, 5);
    line(g, [{ x: 0, y: 0 }, { x: 14, y: -40 }], "#e6e8ea", 3);
    disc(g, 13, -36, 1.5, INK);
  }
  g.restore();
}
