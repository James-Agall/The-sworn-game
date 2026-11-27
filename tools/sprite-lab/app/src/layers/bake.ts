// Layers tab bake: renders the GAME's player rig (client/src/heroRig.ts, imported read-only through Vite like the Area
// tab's tile tables; pixi.js is the Lab stub and is never touched on this path) with its Lab-only layer split
// (heroLayerFrame: planes + pins, uncached), then crops each layer of each clip to one atlas with per-frame pins.
// The full-rig frame of every pose comes back too, so the tab can show it as a ghost and measure the difference.
import { heroLayerFrame, loadHeroRig, heroRigReady } from "../../../../../client/src/heroRig.ts";
import {
  atlasFile, atlasKey, LAYER_LIMITS, LAYER_NAMES, LAYER_PLANES, roundPin, blankImg,
  type Img, type LayerAtlas, type LayerClip, type LayerName, type LookVisual, type Vec,
} from "../../../shared/layers.ts";

type HeroVisualArg = Parameters<typeof heroLayerFrame>[0];
export const toHeroVisual = (v: LookVisual): HeroVisualArg => ({
  appearance: { name: "", look: "wanderer", ...v.appearance } as HeroVisualArg["appearance"],
  armour: v.armour, weapon: v.weapon as HeroVisualArg["weapon"], weaponTier: v.weaponTier, helmTier: v.helmTier, shieldTier: v.shieldTier, helmet: v.helmet, shield: v.shield && v.weapon !== "bow",
});

let loaded: Promise<void> | null = null;
/** Load the rig's parts (the game's own loader: /rig/parts/grounded-v2/ + the hero-npc sheets it also preloads). */
export async function ensureRig(): Promise<void> {
  await (loaded ??= loadHeroRig());
  if (!heroRigReady()) throw new Error("the game rig did not load (client/public/rig/parts/grounded-v2)");
}

const imgOf = (c: HTMLCanvasElement): Img => { const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height); return { w: c.width, h: c.height, data: d.data }; };
export type Pose = { planes: Map<string, Img>; pins: Record<string, Vec>; full: Img };

/** One pose of a clip, straight from the rig. */
export function bakePose(v: LookVisual, clip: LayerClip, frame: number): Pose {
  const phase = frame / clip.frames;
  const out = heroLayerFrame(toHeroVisual(v), { state: clip.source.state, phase, facing: 1 }, clip.source.mounted, clip.source.crouch);
  if (!out) throw new Error(`the rig has no parts for this look (${v.weapon}, armour ${v.armour})`);
  const planes = new Map<string, Img>();
  for (const p of out.planes) {
    const k = `${p.layer}.${p.plane}`;
    if (planes.has(k)) throw new Error(`plane ${k} appears twice in the draw order (${p.parts.join(", ")})`);
    planes.set(k, imgOf(p.canvas));
  }
  return { planes, pins: out.pins, full: imgOf(out.canvas) };
}

const LAYER_PINS = (layer: LayerName, pins: Record<string, Vec>): Record<string, Vec> => {
  const pick = (to: string, from: string, o: Record<string, Vec>) => { if (pins[from]) o[to] = pins[from]; return o; };
  if (layer === "legs") return pick("seat", "seat", pick("ground", "ground", pick("hip", "waist", {})));
  if (layer === "torso") return pick("handF", "handF", pick("handN", "handN", pick("neck", "neck", pick("waist", "waist", {}))));
  if (layer === "head") return pick("neck", "neck", {});
  return pick("saddle", "seat", {});
};

export type ClipBake = { atlases: Record<string, LayerAtlas>; images: Record<string, Img>; refs: Img[] };

/** Every frame of a clip: one cropped atlas per layer present (horse only for mounted clips) + the full-rig frames. */
export function bakeClip(lookId: string, v: LookVisual, clipName: string, clip: LayerClip): ClipBake {
  const poses: Pose[] = [];
  for (let f = 0; f < clip.frames; f++) poses.push(bakePose(v, clip, f));
  const W = poses[0].full.w, H = poses[0].full.h, out: ClipBake = { atlases: {}, images: {}, refs: poses.map((p) => p.full) };
  for (const layer of LAYER_NAMES) {
    const planes = LAYER_PLANES[layer].filter((pl) => poses.some((p) => p.planes.has(`${layer}.${pl}`)));
    if (!planes.length) continue;
    // union bounding box of every frame and plane of this layer, 1 px margin
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (const p of poses) for (const pl of planes) {
      const im = p.planes.get(`${layer}.${pl}`);
      if (!im) continue;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (im.data[(y * W + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) { x0 = y0 = 0; x1 = y1 = 0; }
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, cells = planes.length * clip.frames;
    const cols = Math.max(1, Math.min(clip.frames, Math.floor(LAYER_LIMITS.atlasSide / w)));
    const img = blankImg(w * Math.min(cols, cells), h * Math.ceil(cells / cols));
    planes.forEach((pl, pi) => poses.forEach((p, f) => {
      const im = p.planes.get(`${layer}.${pl}`);
      if (!im) return;
      const i = pi * clip.frames + f, cx = (i % cols) * w, cy = Math.floor(i / cols) * h;
      for (let y = 0; y < h; y++) img.data.set(im.data.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x0 + w) * 4), ((cy + y) * img.w + cx) * 4);
    }));
    const file = atlasFile(lookId, layer, clipName);
    out.atlases[atlasKey(layer, clipName)] = {
      file, w, h, cols, origin: [x0, y0], planes,
      frames: poses.map((p) => ({ pins: Object.fromEntries(Object.entries(LAYER_PINS(layer, p.pins)).map(([k, [x, y]]) => [k, [roundPin(x - x0), roundPin(y - y0)] as Vec])) })),
    };
    out.images[file] = img;
  }
  return out;
}
