// Layers tab, Node side: the sworn-layers/1 validator (good / bad), unknown fields kept, pin maths (waist on hip, neck on
// neck, nudges, bob, crouch lowering, horse saddle on the seat), phase sync, the pure compositor + diff, the save API
// (atlas round trip byte-identical, 409 on a stale hash) and the allow-list / traversal / size refusals.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { startLab, type Lab } from "../server/lab.ts";
import { isWritable, isWritableDir } from "../server/paths.ts";
import { decodePNG, encodePNG } from "../server/png.ts";
import {
  atlasSize, bobOf, cellAt, cellImage, composite, DEFAULT_CLIPS, DEFAULT_STACK, diffImages, drawOver, emptyLayers, formatLayers,
  lookId, placeLayers, stagePin, STARTER_LOOKS, syncFrame, validateLayers, type Img, type LayerAtlas, type LayersFile, type Look, type LookVisual,
} from "../shared/layers.ts";
import { request, scratchRoot, write } from "./helpers.ts";

let lab: Lab, root: string, base: string;
before(async () => { root = await scratchRoot(); lab = await startLab({ root, port: 31815, vite: false }); base = lab.url; });
after(async () => { await lab.close(); await rm(root, { recursive: true, force: true }); });

const V: LookVisual = STARTER_LOOKS[0];
const atlas = (look: string, layer: string, clip: string, planes: string[], frames: Record<string, [number, number]>[], o: [number, number], w = 8, h = 8): LayerAtlas =>
  ({ file: `${look}/${layer}-${clip}.png`, w, h, cols: frames.length, origin: o, planes, frames: frames.map((pins) => ({ pins })) });
/** A tiny hand-made set: clips idle / crouch / mounted (2 frames), one look with pins at known places. */
function tiny(set = "tiny"): LayersFile {
  const f = emptyLayers(set), id = "look-a";
  f.clips = {
    idle: { frames: 2, fps: 4, loop: true, source: { state: "idle", mounted: false, crouch: 0 } },
    crouch: { frames: 2, fps: 4, loop: true, source: { state: "idle", mounted: false, crouch: 9 } },
    mounted: { frames: 2, fps: 4, loop: true, source: { state: "idle", mounted: true, crouch: 0 } },
  };
  const torso = (c: string) => atlas(id, "torso", c, ["back", "body", "front"], [{ waist: [4, 7], neck: [4, 1], handN: [6, 5], handF: [2, 5] }, { waist: [4, 7], neck: [5, 1], handN: [6, 5], handF: [2, 5] }], [96, 70]);
  const head = (c: string) => atlas(id, "head", c, ["main"], [{ neck: [4, 7] }, { neck: [4, 7] }], [96, 64]);
  f.looks[id] = {
    visual: structuredClone(V), atlases: {
      // idle legs: hip at bake (100, 77), ground 163
      "legs/idle": atlas(id, "legs", "idle", ["main"], [{ hip: [4, 0], ground: [4, 86] }, { hip: [4, 1], ground: [4, 86] }], [96, 77], 8, 88),
      // crouch legs: hip 9 px lower over the same ground
      "legs/crouch": atlas(id, "legs", "crouch", ["main"], [{ hip: [4, 0], ground: [4, 77] }, { hip: [4, 0], ground: [4, 77] }], [96, 86], 8, 79),
      "legs/mounted": atlas(id, "legs", "mounted", ["main"], [{ hip: [4, 0], ground: [4, 30], seat: [4, 2] }, { hip: [4, 0], ground: [4, 30], seat: [4, 2] }], [96, 120], 8, 32),
      "horse/mounted": atlas(id, "horse", "mounted", ["main"], [{ saddle: [20, 10] }, { saddle: [20, 11] }], [80, 112], 40, 40),
      "torso/idle": torso("idle"), "torso/crouch": torso("crouch"), "torso/mounted": torso("mounted"),
      "head/idle": head("idle"), "head/crouch": head("crouch"), "head/mounted": head("mounted"),
    },
  };
  f.combos = [{ name: "crouched", legs: "crouch", torso: "idle", head: "idle", sync: "legs" }];
  return f;
}

test("validator: a good file passes, the committed player-v1 passes, formatLayers is stable", async () => {
  assert.deepEqual(validateLayers(tiny(), "tiny"), []);
  const real = JSON.parse(await readFile(path.join(root, "client/public/rig/layers/player-v1/layers.json"), "utf8"));
  assert.deepEqual(validateLayers(real, "player-v1"), []);
  const text = formatLayers(real);
  assert.equal(text, await readFile(path.join(root, "client/public/rig/layers/player-v1/layers.json"), "utf8"), "the committed file is in the stable text format");
  assert.equal(formatLayers(JSON.parse(text)), text);
  assert.ok(Object.keys(real.looks).length >= 6, "starter looks baked");
  for (const id of Object.keys(real.looks)) for (const c of Object.keys(DEFAULT_CLIPS)) for (const l of ["legs", "torso", "head"]) assert.ok(real.looks[id].atlases[`${l}/${c}`], `${id} ${l}/${c}`);
});

test("validator: bad files are refused with a reason", () => {
  const cases: [string, (f: any) => void, RegExp][] = [
    ["format", (f) => { f.format = "sworn-layers/2"; }, /format/],
    ["set name", (f) => { f.set = "other"; }, /does not match/],
    ["stack plane", (f) => { f.stack[0] = ["legs", "front"]; }, /unknown layer \/ plane/],
    ["stack missing", (f) => { f.stack.pop(); }, /missing/],
    ["clip frames", (f) => { f.clips.idle.frames = 0; }, /frames must be/],
    ["clip state", (f) => { f.clips.idle.source.state = "dance"; }, /source.state/],
    ["mounted crouch", (f) => { f.clips.mounted.source.crouch = 3; }, /cannot crouch/],
    ["frame count", (f) => { f.looks["look-a"].atlases["legs/idle"].frames.pop(); }, /1 frames, clip idle has 2/],
    ["pin missing", (f) => { delete f.looks["look-a"].atlases["torso/idle"].frames[1].pins.neck; }, /pin neck missing/],
    ["seat missing", (f) => { delete f.looks["look-a"].atlases["legs/mounted"].frames[0].pins.seat; }, /pin seat missing/],
    ["pin not a vec", (f) => { f.looks["look-a"].atlases["head/idle"].frames[0].pins.neck = [1, "2"]; }, /neck/],
    ["file name", (f) => { f.looks["look-a"].atlases["head/idle"].file = "look-a/../x.png"; }, /file must be/],
    ["plane", (f) => { f.looks["look-a"].atlases["head/idle"].planes = ["front"]; }, /planes must be/],
    ["atlas key", (f) => { f.looks["look-a"].atlases["feet/idle"] = f.looks["look-a"].atlases["head/idle"]; }, /key must be|unknown/],
    ["unknown clip", (f) => { f.looks["look-a"].atlases["head/run"] = { ...f.looks["look-a"].atlases["head/idle"], file: "look-a/head-run.png" }; }, /unknown clip run/],
    ["too wide", (f) => { f.looks["look-a"].atlases["legs/idle"].w = 1500; }, /larger than 2048/],
    ["visual", (f) => { f.looks["look-a"].visual.weapon = "mace"; }, /weapon must be/],
    ["nudge key", (f) => { f.looks["look-a"].nudges = { "torso/idle": [1, 1] }; }, /bad key/],
    ["nudge range", (f) => { f.looks["look-a"].nudges = { "torso/idle/5": [1, 1] }; }, /frame out of range/],
    ["nudge size", (f) => { f.looks["look-a"].nudges = { "torso/idle/1": [100, 1] }; }, /64 px/],
    ["combo clip", (f) => { f.combos[0].legs = "run"; }, /legs must name a clip/],
    ["combo dup", (f) => { f.combos.push({ ...f.combos[0] }); }, /duplicate name/],
    ["combo sync", (f) => { f.combos[0].sync = "torso"; }, /sync must be/],
    ["look id", (f) => { f.looks["Bad Id"] = f.looks["look-a"]; }, /bad look id/],
  ];
  for (const [name, mutate, re] of cases) {
    const f = tiny();
    mutate(f);
    const errs = validateLayers(f, "tiny");
    assert.ok(errs.some((e) => re.test(e)), `${name}: ${JSON.stringify(errs)}`);
  }
  assert.deepEqual(validateLayers(null), ["layers.json must be a JSON object"]);
});

test("unknown fields are kept by the text format (and accepted by the validator)", () => {
  const f = tiny() as any;
  f.notes = "keep me"; f.clips.idle.comment = { a: 1 }; f.looks["look-a"].atlases["legs/idle"].frames[0].extra = [1, 2];
  assert.deepEqual(validateLayers(f, "tiny"), []);
  const back = JSON.parse(formatLayers(f));
  assert.equal(back.notes, "keep me");
  assert.deepEqual(back.clips.idle.comment, { a: 1 });
  assert.deepEqual(back.looks["look-a"].atlases["legs/idle"].frames[0].extra, [1, 2]);
});

test("pin maths: matched frames sit at their bake origins, waist on hip, neck on neck", () => {
  const f = tiny(), lk = f.looks["look-a"];
  const p = placeLayers(lk, { legs: { clip: "idle", frame: 0 }, torso: { clip: "idle", frame: 0 }, head: { clip: "idle", frame: 0 } })!;
  const by = (l: string) => p.find((q) => q.layer === l)!;
  // legs hip (100,77), torso waist (100,77): torso frame at its own origin; neck (100,71) = head neck (100,71)
  assert.deepEqual([by("legs").x, by("legs").y, by("torso").x, by("torso").y, by("head").x, by("head").y], [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(stagePin(by("legs"), "hip"), stagePin(by("torso"), "waist"));
  assert.deepEqual(stagePin(by("torso"), "neck"), stagePin(by("head"), "neck"));
  // legs frame 1: the hip bobs 1 px down, torso and head follow it
  const p1 = placeLayers(lk, { legs: { clip: "idle", frame: 1 }, torso: { clip: "idle", frame: 0 }, head: { clip: "idle", frame: 0 } })!;
  assert.deepEqual([p1[1].y, p1[2].y], [1, 1]);
  assert.equal(bobOf(lk.atlases["legs/idle"], 1, lk.atlases["legs/idle"]), 1);
  // torso frame 1: its neck is 1 px right, the head follows
  const p2 = placeLayers(lk, { legs: { clip: "idle", frame: 0 }, torso: { clip: "idle", frame: 1 }, head: { clip: "idle", frame: 0 } })!;
  assert.deepEqual(stagePin(p2[1], "neck"), stagePin(p2[2], "neck"));
  assert.equal(p2[2].x, 1);
});

test("pin maths: crouch lowers the torso by the legs' hip drop; nudges move one layer; the horse saddle meets the seat", () => {
  const f = tiny(), lk = f.looks["look-a"];
  const idle = placeLayers(lk, { legs: { clip: "idle", frame: 0 }, torso: { clip: "idle", frame: 0 }, head: { clip: "idle", frame: 0 } })!;
  const crouched = placeLayers(lk, { legs: { clip: "crouch", frame: 0 }, torso: { clip: "idle", frame: 0 }, head: { clip: "idle", frame: 0 } })!;
  assert.equal(stagePin(crouched[1], "waist")![1] - stagePin(idle[1], "waist")![1], 9, "torso 9 px lower");
  assert.equal(stagePin(crouched[2], "neck")![1] - stagePin(idle[2], "neck")![1], 9, "head 9 px lower");
  assert.equal(stagePin(crouched[0], "ground")![1], stagePin(idle[0], "ground")![1], "same ground line");
  assert.equal(bobOf(lk.atlases["legs/crouch"], 0, lk.atlases["legs/idle"]), 9);
  lk.nudges = { "torso/idle/0": [2, -1], "head/idle/0": [0, 3] };
  const n = placeLayers(lk, { legs: { clip: "idle", frame: 0 }, torso: { clip: "idle", frame: 0 }, head: { clip: "idle", frame: 0 } })!;
  assert.deepEqual([n[1].x, n[1].y], [2, -1]);
  assert.deepEqual([n[2].x, n[2].y], [2, 2], "the head rides the nudged torso and adds its own nudge");
  const m = placeLayers(lk, { legs: { clip: "mounted", frame: 1 }, torso: { clip: "mounted", frame: 1 }, head: { clip: "mounted", frame: 1 } })!;
  assert.equal(m[0].layer, "horse", "the horse is first (drawn behind)");
  assert.deepEqual(stagePin(m[0], "saddle"), stagePin(m[1], "seat"));
});

test("phase sync: the torso follows the legs' phase or its own clock", () => {
  assert.equal(syncFrame(12, "legs", 0, 16, 9, 14), 0);
  assert.equal(syncFrame(12, "legs", 8, 16, 9, 14), 6, "half of the walk = half of the attack");
  assert.equal(syncFrame(12, "legs", 15, 16, 9, 14), 11);
  assert.equal(syncFrame(16, "legs", 3, 16, 0, 1), 3, "same frame count = same frame");
  assert.equal(syncFrame(12, "own", 5, 16, 0.5, 14), 7, "own clock: floor(0.5 s x 14 fps)");
  assert.equal(syncFrame(12, "own", 5, 16, 1, 14), 2, "wraps");
});

test("compositor: cells, straight-alpha source-over, stack order and diff", () => {
  const img = (w: number, h: number, rgba: number[]): Img => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) d.set(rgba, i * 4); return { w, h, data: d }; };
  // drawOver: opaque replaces, half alpha mixes, transparent leaves
  const dst = img(2, 1, [0, 0, 255, 255]);
  drawOver(dst, img(1, 1, [255, 0, 0, 128]), 0, 0);
  assert.deepEqual([...dst.data.slice(0, 4)], [128, 0, 127, 255]);
  drawOver(dst, img(1, 1, [9, 9, 9, 0]), 1, 0);
  assert.deepEqual([...dst.data.slice(4, 8)], [0, 0, 255, 255]);
  const empty = img(1, 1, [0, 0, 0, 0]); drawOver(empty, img(1, 1, [10, 20, 30, 100]), 0, 0);
  assert.deepEqual([...empty.data], [10, 20, 30, 100]);
  // cells: plane-major, wrapped by cols
  const at: LayerAtlas = { file: "a/torso-x.png", w: 2, h: 1, cols: 2, origin: [0, 0], planes: ["back", "body", "front"], frames: [{ pins: {} }, { pins: {} }] };
  assert.deepEqual(atlasSize(at), { w: 4, h: 3 });
  assert.deepEqual(cellAt(at, "body", 1), { x: 2, y: 1 });
  assert.equal(cellAt(at, "main", 0), null);
  const sheet = img(4, 3, [0, 0, 0, 0]);
  sheet.data.set([1, 2, 3, 255], ((1 * 4) + 2) * 4);
  assert.deepEqual([...cellImage(sheet, at, "body", 1)!.data.slice(0, 4)], [1, 2, 3, 255]);
  // stack order: torso.front is drawn over head.main over torso.body over legs, back plane behind the legs
  const colours: Record<string, number[]> = { back: [1, 0, 0, 255], body: [2, 0, 0, 255], front: [3, 0, 0, 255], main: [4, 0, 0, 255] };
  const one = (layer: string, planes: string[]): LayerAtlas => ({ file: `l/${layer}-c.png`, w: 1, h: 1, cols: planes.length, origin: [0, 0], planes, frames: [{ pins: {} }] });
  const sheetOf = (planes: string[], tag: number) => { const s = img(planes.length, 1, [0, 0, 0, 0]); planes.forEach((p, i) => s.data.set([colours[p][0], tag, 0, 255], i * 4)); return s; };
  const placed = [
    { layer: "legs" as const, clip: "c", frame: 0, atlas: one("legs", ["main"]), x: 0, y: 0 },
    { layer: "torso" as const, clip: "c", frame: 0, atlas: one("torso", ["back", "body"]), x: 0, y: 0 },
    { layer: "head" as const, clip: "c", frame: 0, atlas: one("head", ["main"]), x: 0, y: 0 },
  ];
  const sheets: Record<string, Img> = { legs: sheetOf(["main"], 10), torso: sheetOf(["back", "body"], 20), head: sheetOf(["main"], 30) };
  const out = composite(DEFAULT_STACK, placed, (p) => sheets[p.layer], 1, 1);
  assert.deepEqual([...out.data], [4, 30, 0, 255], "head.main over torso.body over legs over torso.back");
  const noHead = composite(DEFAULT_STACK, placed.slice(0, 2), (p) => sheets[p.layer], 1, 1);
  assert.deepEqual([...noHead.data], [2, 20, 0, 255], "torso.body over legs");
  // diff: union of alpha, premultiplied tolerance
  const a = img(2, 2, [100, 100, 100, 255]), b = img(2, 2, [100, 100, 100, 255]);
  b.data.set([105, 100, 100, 255], 0); b.data.set([0, 0, 0, 0], 12);
  const d0 = diffImages(a, b, 0), d8 = diffImages(a, b, 8);
  assert.deepEqual([d0.total, d0.differ, d8.differ], [4, 2, 1]);
  assert.equal(d8.pct, 25);
});

test("look ids are stable and readable", () => {
  assert.equal(lookId(STARTER_LOOKS[0]), "m1-sword1-sh1-hm1-a0-f0h1c1s1-bay");
  assert.equal(lookId(STARTER_LOOKS[1]), "m1-unarmed-a0-f0h1c1s1-bay");
});

// ---------------------------------------------------------------- save API
const pngOf = (w: number, h: number, seed: number) => { const data = new Uint8Array(w * h * 4); for (let i = 0; i < data.length; i++) data[i] = (i * 37 + seed) & 255; return encodePNG({ w, h, data }); };
function tinyWithPngs(set: string) {
  const f = tiny(set), files: Record<string, string> = {}, bufs: Record<string, Buffer> = {};
  let k = 0;
  for (const at of Object.values(f.looks["look-a"].atlases)) { const s = atlasSize(at), b = pngOf(s.w, s.h, k++); bufs[at.file] = b; files[at.file] = b.toString("base64"); }
  return { f, files, bufs };
}

test("save API: atlases + layers.json round trip byte-identical; re-read equals; stale hash is 409", async () => {
  const { f, files, bufs } = tinyWithPngs("t1");
  const r = await write(base, "api/layers/t1/save", { baseHash: "none", file: f, files });
  assert.equal(r.status, 200, r.body.toString());
  const j = r.json();
  assert.equal(j.written.length, Object.keys(files).length + 1);
  for (const [name, buf] of Object.entries(bufs)) {
    const disk = await readFile(path.join(root, "client/public/rig/layers/t1", name));
    assert.ok(Buffer.compare(disk, buf) === 0, name + " byte-identical");
    assert.deepEqual(decodePNG(disk).data, decodePNG(buf).data);
  }
  const back = (await request(base + "api/layers/t1")).json();
  assert.deepEqual(back.errors, []);
  assert.deepEqual(back.file, f);
  assert.equal(back.hash, j.hash);
  assert.equal(back.text, formatLayers(f));
  // a nudge-only save (no PNGs) with the new hash works; the old hash is refused
  f.looks["look-a"].nudges = { "torso/idle/1": [1, -2] };
  const again = await write(base, "api/layers/t1/save", { baseHash: j.hash, file: f, files: {} });
  assert.equal(again.status, 200, again.body.toString());
  assert.deepEqual(again.json().written, ["layers.json"]);
  assert.ok(again.json().backup, "the old layers.json was backed up");
  const stale = await write(base, "api/layers/t1/save", { baseHash: j.hash, file: f, files: {} });
  assert.equal(stale.status, 409);
  const list = (await request(base + "api/layers")).json();
  assert.ok(list.some((s: { set: string; looks: number }) => s.set === "t1" && s.looks === 1));
  assert.ok(list.some((s: { set: string; errors: number }) => s.set === "player-v1" && s.errors === 0));
});

test("save API: refuses invalid files, foreign / traversal / unreferenced / wrong-size / oversize PNGs, writes without X-Lab", async () => {
  const fresh = async (set: string) => (await request(base + "api/layers/" + set)).json().hash;
  const { f, files } = tinyWithPngs("t2");
  const send = (body: unknown, set = "t2", extra: Record<string, string> = {}) => write(base, `api/layers/${set}/save`, body, "POST", extra);
  const bad = structuredClone(f); bad.clips.idle.frames = 3;
  let r = await send({ baseHash: "none", file: bad, files });
  assert.equal(r.status, 400); assert.match(r.json().error, /invalid layers.json/);
  r = await send({ baseHash: "none", file: f, files: { ...files, "look-a/../x.png": files["look-a/legs-idle.png"] } });
  assert.equal(r.status, 400); assert.match(r.json().error, /bad atlas name/);
  r = await send({ baseHash: "none", file: f, files: { ...files, "look-a/legs-run.png": files["look-a/legs-idle.png"] } });
  assert.equal(r.status, 400); assert.match(r.json().error, /not an atlas of any look/);
  r = await send({ baseHash: "none", file: f, files: { ...files, "look-a/legs-idle.png": pngOf(3, 3, 1).toString("base64") } });
  assert.equal(r.status, 400); assert.match(r.json().error, /the atlas entry says/);
  r = await send({ baseHash: "none", file: f, files: { ...files, "look-a/legs-idle.png": Buffer.from("not a png at all").toString("base64") } });
  assert.equal(r.status, 400); assert.match(r.json().error, /not a PNG/);
  const big = Buffer.alloc((4 << 20) + 10, 1); big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  r = await send({ baseHash: "none", file: f, files: { ...files, "look-a/legs-idle.png": big.toString("base64") } });
  assert.equal(r.status, 413);
  const { ["look-a/head-idle.png"]: _, ...missing } = files;
  r = await send({ baseHash: "none", file: f, files: missing });
  assert.equal(r.status, 400); assert.match(r.json().error, /not on disk and not sent/);
  r = await send({ baseHash: "none", file: f, files }, "t2", { "X-Lab": "0" });
  assert.equal(r.status, 403);
  r = await write(base, "api/layers/..%2Fparts/save", { baseHash: "none", file: f, files });
  assert.equal(r.status, 400);
  r = await write(base, "api/layers/Bad%20Set/save", { baseHash: "none", file: f, files });
  assert.equal(r.status, 400);
  assert.equal(await fresh("t2"), "none", "nothing was written for t2");
  await assert.rejects(stat(path.join(root, "client/public/rig/layers/t2")), "no folder created by refused saves");
});

test("allow-list: only layers.json and <look>/<layer>-<clip>.png below a layer set", () => {
  const L = "client/public/rig/layers";
  const ok = [`${L}/player-v1/layers.json`, `${L}/player-v1/m1-sword1-a0/legs-idle.png`, `${L}/s/look/horse-mounted-walk.png`];
  const no = [`${L}/player-v1/other.json`, `${L}/player-v1/look/feet-idle.png`, `${L}/player-v1/look/legs-Idle.png`, `${L}/player-v1/look/sub/legs-idle.png`,
    `${L}/layers.json`, `${L}/Bad/layers.json`, `${L}/player-v1/look/legs-idle.json`, `${L}/player-v1/Look/legs-idle.png`];
  for (const p of ok) assert.ok(isWritable(p.split("/")), p);
  for (const p of no) assert.ok(!isWritable(p.split("/")), p);
  assert.ok(isWritableDir(L.split("/")) && isWritableDir(`${L}/player-v1`.split("/")) && isWritableDir(`${L}/player-v1/look-a`.split("/")));
  assert.ok(!isWritableDir(`${L}/player-v1/look-a/deeper`.split("/")) && !isWritableDir(`${L}/Bad`.split("/")));
});
