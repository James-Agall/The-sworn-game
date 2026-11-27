// Layers tab: the baked player layers format (`sworn-layers/1`), its strict validator, a stable text format, the pin
// maths that stack legs / torso / head (+ the horse) and a pure straight-alpha compositor + pixel diff (Node and browser).
//
// File: client/public/rig/layers/<set>/layers.json; atlases client/public/rig/layers/<set>/<look>/<layer>-<clip>.png.
// One atlas holds every frame x plane of one layer of one clip: cell i = planeIndex * frames + frame, at
// ((i % cols) * w, floor(i / cols) * h). Pins are in the cell's pixel space. Unknown fields are kept (validator ignores
// them, the editor edits the parsed object in place). See README.md "Layers tab" for the full description.

export const LAYERS_FORMAT = "sworn-layers/1";
export const LAYERS_FILE = "layers.json";
export const LAYER_NAMES = ["legs", "torso", "head", "horse"] as const;
export type LayerName = (typeof LAYER_NAMES)[number];
/** The three player layers the tab pairs freely (the horse follows the legs clip). */
export const BODY_LAYERS = ["legs", "torso", "head"] as const;
export type BodyLayer = (typeof BODY_LAYERS)[number];
/** Planes per layer: contiguous runs of the rig's draw order (torso: arm behind the legs, body, arm in front). */
export const LAYER_PLANES: Record<LayerName, readonly string[]> = { legs: ["main"], torso: ["back", "body", "front"], head: ["back", "main"], horse: ["main"] };
/** Pins every frame of a layer must have. Legs of a mounted clip also need `seat` (where the horse's saddle goes). */
export const REQUIRED_PINS: Record<LayerName, readonly string[]> = { legs: ["hip", "ground"], torso: ["waist", "neck", "handN", "handF"], head: ["neck"], horse: ["saddle"] };
/** Back to front: the rig's own draw order, so stacking matched planes reproduces the full frame. */
export const DEFAULT_STACK: [LayerName, string][] = [["horse", "main"], ["torso", "back"], ["legs", "main"], ["head", "back"], ["torso", "body"], ["head", "main"], ["torso", "front"]];
export const POSE_STATES = ["idle", "walk", "attack", "hurt"] as const;
export const LOOK_WEAPONS = ["unarmed", "sword", "axe", "spear", "bow"] as const;
export const HORSE_COATS = ["bay", "chestnut", "black", "grey", "palomino"] as const;

export type Vec = [number, number];
export type ClipSource = { state: (typeof POSE_STATES)[number]; mounted: boolean; crouch: number };
export type LayerClip = { frames: number; fps: number; loop: boolean; source: ClipSource; label?: string; [k: string]: unknown };
export type LayerFrame = { pins: Record<string, Vec>; [k: string]: unknown };
export type LayerAtlas = { file: string; w: number; h: number; cols: number; origin: Vec; planes: string[]; frames: LayerFrame[]; [k: string]: unknown };
export type LookAppearance = { gender: "m" | "f"; build: 0 | 1 | 2; face: number; hair: number; hairColor: number; skin: number; horse: string };
export type LookVisual = { weapon: (typeof LOOK_WEAPONS)[number]; weaponTier: number; shield: boolean; shieldTier: number; helmet: boolean; helmTier: number; armour: number; appearance: LookAppearance };
export type Look = { label?: string; visual: LookVisual; atlases: Record<string, LayerAtlas>; nudges?: Record<string, Vec>; baked?: string; [k: string]: unknown };
export type Combo = { name: string; legs: string; torso: string; head: string; sync: "legs" | "own"; look?: string; [k: string]: unknown };
export type LayersFile = {
  format: string; set: string; source: { rig: string; parts: string; [k: string]: unknown }; gameScale: number;
  stack: [LayerName, string][]; clips: Record<string, LayerClip>; looks: Record<string, Look>; combos: Combo[]; [k: string]: unknown;
};

export const LAYER_SET_RE = /^[a-z0-9][a-z0-9_-]{0,40}$/;
export const LOOK_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const LAYER_CLIP_RE = /^[a-z][a-z0-9-]{0,40}$/;
export const atlasKey = (layer: LayerName, clip: string) => `${layer}/${clip}`;
export const atlasFile = (look: string, layer: LayerName, clip: string) => `${look}/${layer}-${clip}.png`;
/** `<look>/<layer>-<clip>.png`, the only PNG names the save server accepts below a layer set. */
export const ATLAS_PATH_RE = /^([a-z0-9][a-z0-9_-]{0,63})\/(legs|torso|head|horse)-([a-z][a-z0-9-]{0,40})\.png$/;
export const nudgeKey = (layer: LayerName, clip: string, frame: number) => `${layer}/${clip}/${frame}`;
const NUDGE_RE = /^(legs|torso|head|horse)\/([a-z][a-z0-9-]{0,40})\/(\d{1,3})$/;
export const LAYER_LIMITS = { atlasSide: 2048, atlasBytes: 4 << 20, fileBytes: 4 << 20, frames: 64, looks: 400, clips: 64, combos: 200 };

export const DEFAULT_APPEARANCE: LookAppearance = { gender: "m", build: 1, face: 0, hair: 1, hairColor: 1, skin: 1, horse: "bay" };
/** A stable, readable id for a look (the folder name of its atlases). */
export function lookId(v: LookVisual): string {
  const a = v.appearance;
  return [`${a.gender}${a.build}`, `${v.weapon}${v.weapon === "unarmed" ? "" : v.weaponTier}`, v.shield && v.weapon !== "bow" ? `sh${v.shieldTier}` : "", v.helmet ? `hm${v.helmTier}` : "",
    `a${v.armour}`, `f${a.face}h${a.hair}c${a.hairColor}s${a.skin}`, a.horse].filter(Boolean).join("-");
}
export function lookLabel(v: LookVisual): string {
  const a = v.appearance;
  return [a.gender === "f" ? "female" : "male", ["slim", "average", "broad"][a.build], v.weapon === "unarmed" ? "unarmed" : `${v.weapon} t${v.weaponTier}`,
    v.shield && v.weapon !== "bow" ? `shield t${v.shieldTier}` : "", v.helmet ? `helm t${v.helmTier}` : "", `armour ${v.armour}`].filter(Boolean).join(", ");
}

// ------------------------------------------------------------------ validation
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isVec = (v: unknown): v is Vec => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e5);
const isInt = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

export function validateVisual(v: unknown, where: string, errs: string[]): void {
  if (!isObj(v)) { errs.push(`${where}: visual must be an object`); return; }
  if (!(LOOK_WEAPONS as readonly unknown[]).includes(v.weapon)) errs.push(`${where}: weapon must be one of ${LOOK_WEAPONS.join(", ")}`);
  for (const k of ["weaponTier", "shieldTier", "helmTier"]) if (!isInt(v[k], 0, 3)) errs.push(`${where}: ${k} must be 0-3`);
  if (!isInt(v.armour, 0, 3)) errs.push(`${where}: armour must be 0-3`);
  for (const k of ["shield", "helmet"]) if (typeof v[k] !== "boolean") errs.push(`${where}: ${k} must be true or false`);
  const a = v.appearance;
  if (!isObj(a)) { errs.push(`${where}: appearance must be an object`); return; }
  if (a.gender !== "m" && a.gender !== "f") errs.push(`${where}: appearance.gender must be m or f`);
  if (!isInt(a.build, 0, 2)) errs.push(`${where}: appearance.build must be 0-2`);
  if (!isInt(a.face, 0, 2)) errs.push(`${where}: appearance.face must be 0-2`);
  if (!isInt(a.hair, 0, 3)) errs.push(`${where}: appearance.hair must be 0-3`);
  if (!isInt(a.hairColor, 0, 5)) errs.push(`${where}: appearance.hairColor must be 0-5`);
  if (!isInt(a.skin, 0, 4)) errs.push(`${where}: appearance.skin must be 0-4`);
  if (!(HORSE_COATS as readonly unknown[]).includes(a.horse)) errs.push(`${where}: appearance.horse must be one of ${HORSE_COATS.join(", ")}`);
}

/** Every problem with a parsed layers.json (empty list = valid). `set` = the folder name it lives in. */
export function validateLayers(f: unknown, set?: string): string[] {
  const errs: string[] = [];
  if (!isObj(f)) return ["layers.json must be a JSON object"];
  if (f.format !== LAYERS_FORMAT) errs.push(`format must be "${LAYERS_FORMAT}"`);
  if (typeof f.set !== "string" || !LAYER_SET_RE.test(f.set)) errs.push("set: bad name");
  else if (set !== undefined && f.set !== set) errs.push(`set "${f.set}" does not match its folder "${set}"`);
  if (!isObj(f.source) || typeof f.source.rig !== "string" || typeof f.source.parts !== "string") errs.push("source must be { rig, parts } strings");
  if (typeof f.gameScale !== "number" || !(f.gameScale > 0 && f.gameScale <= 1)) errs.push("gameScale must be a number in (0, 1]");
  // stack
  if (!Array.isArray(f.stack) || !f.stack.length) errs.push("stack must be a non-empty list of [layer, plane]");
  else {
    const seen = new Set<string>();
    f.stack.forEach((s, i) => {
      if (!Array.isArray(s) || s.length !== 2 || !(LAYER_NAMES as readonly unknown[]).includes(s[0]) || !LAYER_PLANES[s[0] as LayerName].includes(s[1])) { errs.push(`stack[${i}]: unknown layer / plane ${JSON.stringify(s)}`); return; }
      const k = s.join("."); if (seen.has(k)) errs.push(`stack[${i}]: ${k} listed twice`); seen.add(k);
    });
    for (const l of LAYER_NAMES) for (const p of LAYER_PLANES[l]) if (!seen.has(`${l}.${p}`) && Array.isArray(f.stack)) errs.push(`stack: ${l}.${p} missing`);
  }
  // clips
  const clips = isObj(f.clips) ? f.clips : null;
  if (!clips) errs.push("clips must be an object");
  else {
    if (Object.keys(clips).length > LAYER_LIMITS.clips) errs.push(`too many clips (max ${LAYER_LIMITS.clips})`);
    for (const [name, c] of Object.entries(clips)) {
      const w = `clips.${name}`;
      if (!LAYER_CLIP_RE.test(name)) errs.push(`${w}: bad clip name (a-z 0-9 -)`);
      if (!isObj(c)) { errs.push(`${w}: must be an object`); continue; }
      if (!isInt(c.frames, 1, LAYER_LIMITS.frames)) errs.push(`${w}: frames must be 1-${LAYER_LIMITS.frames}`);
      if (typeof c.fps !== "number" || !(c.fps >= 1 && c.fps <= 60)) errs.push(`${w}: fps must be 1-60`);
      if (typeof c.loop !== "boolean") errs.push(`${w}: loop must be true or false`);
      if (c.label !== undefined && typeof c.label !== "string") errs.push(`${w}: label must be a string`);
      const s = c.source;
      if (!isObj(s)) errs.push(`${w}: source must be { state, mounted, crouch }`);
      else {
        if (!(POSE_STATES as readonly unknown[]).includes(s.state)) errs.push(`${w}: source.state must be one of ${POSE_STATES.join(", ")}`);
        if (typeof s.mounted !== "boolean") errs.push(`${w}: source.mounted must be true or false`);
        if (typeof s.crouch !== "number" || !(s.crouch >= 0 && s.crouch <= 20)) errs.push(`${w}: source.crouch must be 0-20 px`);
        if (s.mounted === true && typeof s.crouch === "number" && s.crouch > 0) errs.push(`${w}: a mounted clip cannot crouch`);
      }
    }
  }
  // looks
  if (!isObj(f.looks)) errs.push("looks must be an object");
  else {
    if (Object.keys(f.looks).length > LAYER_LIMITS.looks) errs.push(`too many looks (max ${LAYER_LIMITS.looks})`);
    for (const [id, lk] of Object.entries(f.looks)) {
      const w = `looks.${id}`;
      if (!LOOK_ID_RE.test(id)) errs.push(`${w}: bad look id`);
      if (!isObj(lk)) { errs.push(`${w}: must be an object`); continue; }
      validateVisual(lk.visual, w, errs);
      if (lk.label !== undefined && typeof lk.label !== "string") errs.push(`${w}: label must be a string`);
      if (lk.baked !== undefined && typeof lk.baked !== "string") errs.push(`${w}: baked must be a string (ISO date)`);
      if (!isObj(lk.atlases)) { errs.push(`${w}: atlases must be an object (may be empty)`); continue; }
      for (const [key, at] of Object.entries(lk.atlases)) validateAtlas(errs, `${w}.atlases["${key}"]`, id, key, at, clips);
      if (lk.nudges !== undefined) {
        if (!isObj(lk.nudges)) errs.push(`${w}: nudges must be an object`);
        else for (const [k, v] of Object.entries(lk.nudges)) {
          const m = NUDGE_RE.exec(k);
          if (!m) { errs.push(`${w}.nudges: bad key "${k}" (layer/clip/frame)`); continue; }
          if (!isVec(v)) errs.push(`${w}.nudges["${k}"]: must be [dx, dy]`);
          else if (Math.abs(v[0]) > 64 || Math.abs(v[1]) > 64) errs.push(`${w}.nudges["${k}"]: more than 64 px`);
          const c = clips?.[m[2]] as LayerClip | undefined;
          if (!c) errs.push(`${w}.nudges["${k}"]: unknown clip ${m[2]}`);
          else if (Number(m[3]) >= c.frames) errs.push(`${w}.nudges["${k}"]: frame out of range`);
        }
      }
    }
  }
  // combos
  if (!Array.isArray(f.combos)) errs.push("combos must be a list");
  else {
    if (f.combos.length > LAYER_LIMITS.combos) errs.push(`too many combos (max ${LAYER_LIMITS.combos})`);
    const names = new Set<string>();
    f.combos.forEach((c, i) => {
      const w = `combos[${i}]`;
      if (!isObj(c)) { errs.push(`${w}: must be an object`); return; }
      if (typeof c.name !== "string" || !c.name.trim() || c.name.length > 60) errs.push(`${w}: name must be 1-60 characters`);
      else if (names.has(c.name)) errs.push(`${w}: duplicate name "${c.name}"`); else names.add(c.name);
      for (const l of BODY_LAYERS) if (typeof c[l] !== "string" || (clips && !(c[l] as string in clips))) errs.push(`${w}: ${l} must name a clip`);
      if (c.sync !== "legs" && c.sync !== "own") errs.push(`${w}: sync must be "legs" or "own"`);
      if (c.look !== undefined && (typeof c.look !== "string" || !isObj(f.looks) || !(c.look in f.looks))) errs.push(`${w}: look must name a look`);
    });
  }
  return errs;
}

function validateAtlas(errs: string[], w: string, look: string, key: string, at: unknown, clips: Record<string, unknown> | null) {
  const [layer, clip] = key.split("/") as [LayerName, string];
  if (!(LAYER_NAMES as readonly string[]).includes(layer) || !clip || key.split("/").length !== 2) { errs.push(`${w}: key must be <layer>/<clip>`); return; }
  const c = clips?.[clip] as LayerClip | undefined;
  if (!c) errs.push(`${w}: unknown clip ${clip}`);
  if (!isObj(at)) { errs.push(`${w}: must be an object`); return; }
  if (at.file !== atlasFile(look, layer, clip)) errs.push(`${w}: file must be "${atlasFile(look, layer, clip)}"`);
  if (!isInt(at.w, 1, LAYER_LIMITS.atlasSide) || !isInt(at.h, 1, LAYER_LIMITS.atlasSide)) errs.push(`${w}: w / h must be 1-${LAYER_LIMITS.atlasSide}`);
  if (!isInt(at.cols, 1, 64)) errs.push(`${w}: cols must be 1-64`);
  if (!isVec(at.origin)) errs.push(`${w}: origin must be [x, y]`);
  if (!Array.isArray(at.planes) || !at.planes.length || at.planes.some((p) => !LAYER_PLANES[layer].includes(p as string)) || new Set(at.planes).size !== at.planes.length) errs.push(`${w}: planes must be distinct names from ${LAYER_PLANES[layer].join(", ")}`);
  if (!Array.isArray(at.frames)) { errs.push(`${w}: frames must be a list`); return; }
  if (c && at.frames.length !== c.frames) errs.push(`${w}: ${at.frames.length} frames, clip ${clip} has ${c.frames}`);
  const need = [...REQUIRED_PINS[layer], ...(layer === "legs" && c?.source?.mounted ? ["seat"] : [])];
  at.frames.forEach((fr, i) => {
    if (!isObj(fr) || !isObj(fr.pins)) { errs.push(`${w}.frames[${i}]: needs pins`); return; }
    for (const p of need) if (!isVec(fr.pins[p])) errs.push(`${w}.frames[${i}]: pin ${p} missing or not [x, y]`);
    for (const [p, v] of Object.entries(fr.pins)) if (!isVec(v)) errs.push(`${w}.frames[${i}]: pin ${p} must be [x, y]`);
  });
  if (isInt(at.w, 1, 4096) && isInt(at.h, 1, 4096) && isInt(at.cols, 1, 64) && Array.isArray(at.planes)) {
    const cells = at.planes.length * at.frames.length, size = atlasSize(at as LayerAtlas);
    if ((at.cols as number) > cells) errs.push(`${w}: cols (${at.cols}) more than the ${cells} cells`);
    if (size.w > LAYER_LIMITS.atlasSide || size.h > LAYER_LIMITS.atlasSide) errs.push(`${w}: atlas ${size.w}x${size.h} larger than ${LAYER_LIMITS.atlasSide}`);
  }
}

/** Pixel size of an atlas PNG. */
export function atlasSize(at: Pick<LayerAtlas, "w" | "h" | "cols" | "planes" | "frames">): { w: number; h: number } {
  const cells = at.planes.length * at.frames.length;
  return { w: at.w * Math.min(at.cols, cells), h: at.h * Math.ceil(cells / at.cols) };
}
/** Top-left of the cell holding `plane` of `frame`. */
export function cellAt(at: Pick<LayerAtlas, "w" | "h" | "cols" | "planes" | "frames">, plane: string, frame: number): { x: number; y: number } | null {
  const p = at.planes.indexOf(plane);
  if (p < 0 || frame < 0 || frame >= at.frames.length) return null;
  const i = p * at.frames.length + frame;
  return { x: (i % at.cols) * at.w, y: Math.floor(i / at.cols) * at.h };
}

// ------------------------------------------------------------------ text format
/** Stable text: 1-space indent, anything that fits in 100 characters on one line (pins, frames, visuals). */
export function formatLayers(f: unknown): string {
  const out = (v: unknown, ind: string): string => {
    const flat = JSON.stringify(v);
    if (flat === undefined) return "null";
    if (flat.length + ind.length <= 100 || v === null || typeof v !== "object") return flat;
    const next = ind + " ";
    if (Array.isArray(v)) return "[\n" + v.map((x) => next + out(x, next)).join(",\n") + "\n" + ind + "]";
    const ents = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
    return "{\n" + ents.map(([k, x]) => next + JSON.stringify(k) + ": " + out(x, next)).join(",\n") + "\n" + ind + "}";
  };
  return out(f, "") + "\n";
}

export function emptyLayers(set: string): LayersFile {
  return { format: LAYERS_FORMAT, set, source: { rig: "client/src/heroRig.ts", parts: "grounded-v2" }, gameScale: 0.255, stack: DEFAULT_STACK.map((s) => [...s] as [LayerName, string]), clips: {}, looks: {}, combos: [] };
}

// ------------------------------------------------------------------ pin maths
export type Pick3 = Record<BodyLayer, { clip: string; frame: number }>;
export type Placed = { layer: LayerName; clip: string; frame: number; atlas: LayerAtlas; x: number; y: number };

export const roundPin = (v: number) => Math.round(v * 100) / 100;
export function nudgeOf(look: Look, layer: LayerName, clip: string, frame: number): Vec { return look.nudges?.[nudgeKey(layer, clip, frame)] ?? [0, 0]; }
export function pinOf(look: Look, layer: LayerName, clip: string, frame: number, pin: string): Vec | null {
  return look.atlases[atlasKey(layer, clip)]?.frames[frame]?.pins[pin] ?? null;
}

/**
 * Where each layer's frame (its cell's top-left) goes, legs at (0, 0): torso so torso.waist == legs.hip, head so
 * head.neck == torso.neck, the horse (legs clip mounted) so horse.saddle == legs.seat. A nudge (look.nudges
 * "<layer>/<clip>/<frame>") moves that layer by [dx, dy] from where its pin puts it. Offsets are rounded to whole
 * pixels (sprites are not resampled); a matched pair (same clip and frame) has offsets of exactly 0 + nudge.
 */
export function placeLayers(look: Look, pick: Pick3): Placed[] | null {
  const at = (l: LayerName, c: string) => look.atlases[atlasKey(l, c)];
  const legs = at("legs", pick.legs.clip), torso = at("torso", pick.torso.clip), head = at("head", pick.head.clip);
  if (!legs || !torso || !head) return null;
  const pin = (a: LayerAtlas, f: number, p: string): Vec => a.frames[f]?.pins[p] ?? [0, 0];
  const lf = pick.legs.frame, tf = pick.torso.frame, hf = pick.head.frame;
  const off = (parentAt: LayerAtlas, parentXY: Vec, parentFrame: number, parentPin: string, child: LayerAtlas, childFrame: number, childPin: string, nudge: Vec): Vec => {
    const pp = pin(parentAt, parentFrame, parentPin), cp = pin(child, childFrame, childPin);
    // in bake-canvas space each frame sits at its atlas origin; matched frames give child.origin exactly
    return [Math.round(parentXY[0] + parentAt.origin[0] + pp[0] - cp[0] - child.origin[0] + nudge[0]), Math.round(parentXY[1] + parentAt.origin[1] + pp[1] - cp[1] - child.origin[1] + nudge[1])];
  };
  const ln = nudgeOf(look, "legs", pick.legs.clip, lf), legsXY: Vec = [Math.round(ln[0]), Math.round(ln[1])];
  const torsoXY = off(legs, legsXY, lf, "hip", torso, tf, "waist", nudgeOf(look, "torso", pick.torso.clip, tf));
  const headXY = off(torso, torsoXY, tf, "neck", head, hf, "neck", nudgeOf(look, "head", pick.head.clip, hf));
  const out: Placed[] = [
    { layer: "legs", clip: pick.legs.clip, frame: lf, atlas: legs, x: legsXY[0], y: legsXY[1] },
    { layer: "torso", clip: pick.torso.clip, frame: tf, atlas: torso, x: torsoXY[0], y: torsoXY[1] },
    { layer: "head", clip: pick.head.clip, frame: hf, atlas: head, x: headXY[0], y: headXY[1] },
  ];
  const horse = at("horse", pick.legs.clip);
  if (horse && legs.frames[lf]?.pins.seat) {
    const hxy = off(legs, legsXY, lf, "seat", horse, lf, "saddle", nudgeOf(look, "horse", pick.legs.clip, lf));
    out.unshift({ layer: "horse", clip: pick.legs.clip, frame: lf, atlas: horse, x: hxy[0], y: hxy[1] });
  }
  return out;
}
/** Stage-space position of a pin of a placed layer (x / y are relative to the legs frame's bake-canvas origin). */
export function stagePin(p: Placed, pin: string): Vec | null {
  const v = p.atlas.frames[p.frame]?.pins[pin];
  return v ? [p.x + p.atlas.origin[0] + v[0], p.y + p.atlas.origin[1] + v[1]] : null;
}

/** The frame of a layer that follows another's phase ("legs" sync), or its own clock ("own" sync). */
export function syncFrame(frames: number, sync: "legs" | "own", legsFrame: number, legsFrames: number, ownTime: number, fps: number): number {
  if (sync === "legs") return Math.min(frames - 1, Math.floor(((legsFrame / legsFrames) * frames) + 1e-9)) % frames;
  return Math.floor(ownTime * fps + 1e-9) % frames;
}
/** Vertical bob of a legs frame: how much lower the hip sits above the ground than in the reference frame (+ = lower). */
export function bobOf(legs: LayerAtlas, frame: number, ref: LayerAtlas, refFrame = 0): number {
  const h = (a: LayerAtlas, f: number) => (a.frames[f].pins.ground[1] + a.origin[1]) - (a.frames[f].pins.hip[1] + a.origin[1]);
  return roundPin(h(ref, refFrame) - h(legs, frame));
}

// ------------------------------------------------------------------ pure compositor + diff (straight alpha RGBA)
export type Img = { w: number; h: number; data: Uint8ClampedArray };
export const blankImg = (w: number, h: number): Img => ({ w, h, data: new Uint8ClampedArray(w * h * 4) });
/** A cell of an atlas image as its own image. */
export function cellImage(atlasImg: Img, at: LayerAtlas, plane: string, frame: number): Img | null {
  const c = cellAt(at, plane, frame);
  if (!c) return null;
  const out = blankImg(at.w, at.h);
  for (let y = 0; y < at.h; y++) {
    const sy = c.y + y;
    if (sy >= atlasImg.h) break;
    const s = (sy * atlasImg.w + c.x) * 4;
    out.data.set(atlasImg.data.subarray(s, s + Math.min(at.w, atlasImg.w - c.x) * 4), y * at.w * 4);
  }
  return out;
}
/** Source-over of `src` onto `dst` at integer (x, y), straight alpha, in place. */
export function drawOver(dst: Img, src: Img, x: number, y: number): void {
  const d = dst.data, s = src.data;
  for (let yy = 0; yy < src.h; yy++) {
    const ty = y + yy;
    if (ty < 0 || ty >= dst.h) continue;
    for (let xx = 0; xx < src.w; xx++) {
      const tx = x + xx;
      if (tx < 0 || tx >= dst.w) continue;
      const si = (yy * src.w + xx) * 4, sa = s[si + 3];
      if (!sa) continue;
      const di = (ty * dst.w + tx) * 4, da = d[di + 3];
      if (sa === 255 || !da) { d[di] = s[si]; d[di + 1] = s[si + 1]; d[di + 2] = s[si + 2]; d[di + 3] = sa; continue; }
      const a = sa / 255, b = (da / 255) * (1 - a), oa = a + b;
      for (let k = 0; k < 3; k++) d[di + k] = Math.round((s[si + k] * a + d[di + k] * b) / oa);
      d[di + 3] = Math.round(oa * 255);
    }
  }
}
/** Stack placed layers by `stack` (back to front) onto an image of w x h whose (0, 0) is stage (ox, oy). */
export function composite(stack: [LayerName, string][], placed: Placed[], atlasImg: (p: Placed) => Img | null, w: number, h: number, ox = 0, oy = 0): Img {
  const out = blankImg(w, h);
  for (const [layer, plane] of stack) {
    const p = placed.find((q) => q.layer === layer);
    if (!p || !p.atlas.planes.includes(plane)) continue;
    const img = atlasImg(p);
    const cell = img && cellImage(img, p.atlas, plane, p.frame);
    if (cell) drawOver(out, cell, p.x + p.atlas.origin[0] - ox, p.y + p.atlas.origin[1] - oy);
  }
  return out;
}
export type DiffResult = { total: number; differ: number; pct: number; max: number; mask: Uint8Array };
/**
 * Pixel difference over the union of both figures (alpha > 0 in either). A pixel differs when a premultiplied channel
 * or alpha differs by more than `tol` (0-255). `pct` = differ / total x 100.
 */
export function diffImages(a: Img, b: Img, tol = 0): DiffResult {
  if (a.w !== b.w || a.h !== b.h) throw new Error(`diff: sizes differ (${a.w}x${a.h} vs ${b.w}x${b.h})`);
  const n = a.w * a.h, mask = new Uint8Array(n);
  let total = 0, differ = 0, max = 0;
  for (let i = 0; i < n; i++) {
    const j = i * 4, aa = a.data[j + 3], ba = b.data[j + 3];
    if (!aa && !ba) continue;
    total++;
    let m = Math.abs(aa - ba);
    for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(a.data[j + k] * aa - b.data[j + k] * ba) / 255);
    if (m > max) max = m;
    if (m > tol) { differ++; mask[i] = 1; }
  }
  return { total, differ, pct: total ? Math.round((differ / total) * 10000) / 100 : 0, max: Math.round(max), mask };
}

// ------------------------------------------------------------------ defaults (seed a new layers.json)
const clip = (frames: number, fps: number, state: ClipSource["state"], mounted = false, crouch = 0, label = ""): LayerClip => ({ frames, fps, loop: true, source: { state, mounted, crouch }, ...(label ? { label } : {}) });
/** Crouch depth (px the hips drop) of the crouch clips. */
export const CROUCH_PX = 9;
/**
 * The clips baked for every look. Frame counts divide the game's own phase steps (walk 32, attack 36, idle / hurt 12),
 * so every baked frame is exactly a pose the game draws. Every clip is baked for all three layers.
 */
export const DEFAULT_CLIPS: Record<string, LayerClip> = {
  idle: clip(12, 6, "idle", false, 0, "idle (breathing)"),
  walk: clip(16, 12, "walk", false, 0, "walk (planted feet, arm swing)"),
  attack: clip(12, 14, "attack", false, 0, "attack with the look's weapon"),
  hurt: clip(12, 12, "hurt", false, 0, "hurt recoil"),
  crouch: clip(12, 6, "idle", false, CROUCH_PX, "crouch idle (hips -9 px, lean 6 deg)"),
  "crouch-walk": clip(16, 10, "walk", false, CROUCH_PX, "crouch walk (strides 0.6x)"),
  mounted: clip(12, 6, "idle", true, 0, "seated on the horse, idle"),
  "mounted-walk": clip(16, 12, "walk", true, 0, "seated, horse walking"),
  "mounted-attack": clip(12, 14, "attack", true, 0, "mounted attack"),
};
const vis = (weapon: LookVisual["weapon"], armour: number, gender: "m" | "f", extra: Partial<LookVisual> = {}): LookVisual => ({
  weapon, weaponTier: weapon === "unarmed" ? 0 : 1, shield: false, shieldTier: 0, helmet: false, helmTier: 0, armour, appearance: { ...DEFAULT_APPEARANCE, gender }, ...extra,
});
/** The default look set (README "Layers tab"): five weapon loadouts at armour 0 and 3, male and female, average build. */
export const DEFAULT_LOOKS: LookVisual[] = (["m", "f"] as const).flatMap((g) => [0, 3].flatMap((a) => [
  vis("unarmed", a, g), vis("sword", a, g, { shield: true, shieldTier: 1, helmet: true, helmTier: 1 }), vis("spear", a, g), vis("bow", a, g), vis("axe", a, g),
]));
/**
 * The looks baked into the repo (~1.4 MB each; the full default set of 20 is ~28 MB, so it is one command away instead):
 * every weapon at armour 0 (male), and sword + shield + helm at armour 3 (female).
 */
export const STARTER_LOOKS: LookVisual[] = [DEFAULT_LOOKS[1], DEFAULT_LOOKS[0], DEFAULT_LOOKS[2], DEFAULT_LOOKS[3], DEFAULT_LOOKS[4], DEFAULT_LOOKS[16]];
/** Pairings a new layers.json starts with (the combos strip). */
export const DEFAULT_COMBOS: Combo[] = [
  { name: "walking attack", legs: "walk", torso: "attack", head: "attack", sync: "own" },
  { name: "walk", legs: "walk", torso: "walk", head: "walk", sync: "legs" },
  { name: "crouch walk", legs: "crouch-walk", torso: "crouch-walk", head: "crouch-walk", sync: "legs" },
  { name: "crouched attack", legs: "crouch", torso: "attack", head: "attack", sync: "own" },
  { name: "mounted walk", legs: "mounted-walk", torso: "mounted-walk", head: "mounted-walk", sync: "legs" },
  { name: "mounted attack", legs: "mounted-walk", torso: "mounted-attack", head: "mounted-attack", sync: "own" },
];
