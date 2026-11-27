// Layers tab: the player as THREE flip-book layers (legs, torso + arms, head; the horse under mounted legs) baked from
// the game's rig (bake.ts), stacked at pins and paired freely: any legs clip with any torso clip.
// Left: look + clip pickers, MOUNT / CROUCH. Centre: live composite (PixelView 1x-16x, pins as handles, drag = per-frame
// nudge), game-size inset, layer tints, the full-rig frame as ghost / side by side / pixel diff, combos strip.
// Edits (nudges, combos) are layers.json snapshots in the shared History; Bake layers writes atlases + layers.json.
import {
  atlasKey, BODY_LAYERS, composite, DEFAULT_CLIPS, DEFAULT_COMBOS, DEFAULT_LOOKS, STARTER_LOOKS, diffImages, emptyLayers, formatLayers, LOOK_WEAPONS, HORSE_COATS,
  lookId, lookLabel, nudgeKey, nudgeOf, placeLayers, stagePin, syncFrame, validateLayers, bobOf, cellAt,
  type BodyLayer, type Img, type LayerName, type LayersFile, type Look, type LookVisual, type Placed, type Vec,
} from "../../../shared/layers.ts";
import { api } from "../api.ts";
import { encodePNG, fetchPNG, toBase64, toCanvas } from "../png.ts";
import { PixelView, type Handle } from "../pixelview.ts";
import { History } from "../undo.ts";
import { ask, el, toast } from "../ui.ts";
import { showExport } from "../rig/export.ts";
import { bakeClip, bakePose, ensureRig } from "./bake.ts";

const SET = "player-v1";
const TINT: Record<LayerName, string> = { legs: "rgba(70,140,255,0.45)", torso: "rgba(255,150,40,0.45)", head: "rgba(60,220,120,0.45)", horse: "rgba(170,170,170,0.35)" };
const PIN_COLOR: Record<string, string> = { hip: "#4a8cff", ground: "#9aa", seat: "#c8c", waist: "#ff9a28", neck: "#3cdc78", handN: "#ffe14a", handF: "#c9b23a", saddle: "#c8c" };
const STAGE_W = 256, STAGE_H = 240;

export function mountLayers(root: HTMLElement, ctx: { isActive: () => boolean; onState: () => void }) {
  let file: LayersFile = seed(emptyLayers(SET)), hash = "none", savedText = "", loadErr = "";
  const hist = new History<string>();
  hist.onChange = () => ctx.onState();
  const atlasImg = new Map<string, Img>(), atlasCanvas = new Map<string, HTMLCanvasElement>(), refCache = new Map<string, Img>();
  let visual: LookVisual = structuredClone(DEFAULT_LOOKS[1]);
  let pick = { legs: "idle", torso: "idle", head: "" as string };    // head "" = follow the torso clip
  let sync: "legs" | "own" = "legs", t = 0, playing = false, last = 0, baking = false;
  let lastPlaced: Placed[] | null = null, lastFrames = { legs: 0, torso: 0, head: 0 }, lastDiff = "";
  let drag: { layer: LayerName; key: string; from: Vec; at: Vec | null } | null = null;

  // ------------------------------------------------------------ DOM
  const sel = (id: string, opts: [string, string][], value: string, onchange: () => void) => { const s = el("select", { id, onchange }); for (const [v, tx] of opts) s.append(el("option", { value: v, text: tx, selected: v === value })); return s; };
  const lbl = (text: string, input: HTMLElement) => el("label", { class: "field" }, el("span", { text }), input);
  const chk = (id: string, text: string, onchange: () => void, checked = false) => { const i = el("input", { type: "checkbox", id, checked, onchange }); return { i, label: el("label", { class: "check" }, i, el("span", { text })) }; };
  const tiers = (none: string): [string, string][] => [["0", none], ["1", "tier 1"], ["2", "tier 2"], ["3", "tier 3"]];
  const lookChanged = () => { readLook(); render(); };
  const weaponSel = sel("ly-weapon", LOOK_WEAPONS.map((w) => [w, w]), visual.weapon, lookChanged);
  const wtierSel = sel("ly-wtier", [["1", "tier 1"], ["2", "tier 2"], ["3", "tier 3"]], "1", lookChanged);
  const shieldSel = sel("ly-shield", tiers("no shield"), "1", lookChanged);
  const helmSel = sel("ly-helm", tiers("no helm"), "1", lookChanged);
  const armourSel = sel("ly-armour", tiers("cloth (0)"), "0", lookChanged);
  const genderSel = sel("ly-gender", [["m", "male"], ["f", "female"]], "m", lookChanged);
  const buildSel = sel("ly-build", [["0", "slim"], ["1", "average"], ["2", "broad"]], "1", lookChanged);
  const faceSel = sel("ly-face", [["0", "face 1"], ["1", "face 2"], ["2", "face 3"]], "0", lookChanged);
  const hairSel = sel("ly-hair", [["0", "bald"], ["1", "short"], ["2", "long"], ["3", "ponytail"]], "1", lookChanged);
  const hairColSel = sel("ly-haircolor", [0, 1, 2, 3, 4, 5].map((i) => [String(i), `colour ${i + 1}`]), "1", lookChanged);
  const skinSel = sel("ly-skin", [0, 1, 2, 3, 4].map((i) => [String(i), `skin ${i + 1}`]), "1", lookChanged);
  const horseSel = sel("ly-horse", HORSE_COATS.map((c) => [c, c]), "bay", lookChanged);
  const lookInfo = el("p", { class: "hint", id: "ly-look-id" });
  const lookList = el("ul", { class: "part-list", id: "ly-looks" });
  const legsSel = el("select", { id: "ly-legs", onchange: () => { pick.legs = legsSel.value; syncToggles(); render(); } });
  const torsoSel = el("select", { id: "ly-torso", onchange: () => { pick.torso = torsoSel.value; syncToggles(); render(); } });
  const headSel = el("select", { id: "ly-head", onchange: () => { pick.head = headSel.value; render(); } });
  const syncSel = sel("ly-sync", [["legs", "torso follows the legs' phase"], ["own", "each layer on its own clock"]], "legs", () => { sync = syncSel.value as "legs" | "own"; render(); });
  const mount = chk("ly-mount", "MOUNT (horse + seated legs)", () => toggleMount(mount.i.checked));
  const crouch = chk("ly-crouch", "CROUCH (crouched legs, lowered torso)", () => toggleCrouch(crouch.i.checked));
  const left = el("aside", { class: "panel left rig-left" },
    el("h4", { text: "Look" }),
    el("div", { class: "fields" }, lbl("Weapon", weaponSel), lbl("Weapon tier", wtierSel), lbl("Shield", shieldSel), lbl("Helm", helmSel), lbl("Armour", armourSel),
      lbl("Gender", genderSel), lbl("Build", buildSel), lbl("Face", faceSel), lbl("Hair", hairSel), lbl("Hair colour", hairColSel), lbl("Skin", skinSel), lbl("Horse", horseSel)),
    lookInfo,
    el("h4", { text: "Baked looks" }), lookList,
    el("h4", { text: "Clips" }),
    el("div", { class: "fields" }, lbl("Legs", legsSel), lbl("Torso + arms", torsoSel), lbl("Head", headSel), lbl("Sync", syncSel)),
    mount.label, crouch.label,
    el("p", { class: "hint", text: "Any legs clip pairs with any torso clip: the torso's waist pin sits on the legs' hip pin, the head's neck on the torso's neck. Same clip + same frame = exactly the full rig's pose." }));

  const playBtn = el("button", { id: "ly-play", text: "Play", title: "Play / pause (Space)", onclick: () => togglePlay() });
  const loopBtn = el("button", { id: "ly-loop", class: "on", text: "Loop", title: "Loop playback (off: stop at the clip's end)", onclick: () => loopBtn.classList.toggle("on") });
  const speedSel = sel("ly-speed", [["0.25", "0.25x"], ["0.5", "0.5x"], ["1", "1x"], ["2", "2x"]], "1", () => {});
  const frameOut = el("span", { class: "zoomlbl", id: "ly-frame" });
  const zoomSel = sel("ly-zoom", [["0", "fit"], ["1", "1x"], ["2", "2x"], ["4", "4x"], ["8", "8x"]], "4", () => applyZoom());
  const tint = chk("ly-tint", "tint layers", () => render());
  const pinsChk = chk("ly-pins", "pins", () => render(), true);
  const refSel = sel("ly-ref", [["none", "no reference"], ["ghost", "full rig: ghost"], ["side", "full rig: side by side"], ["diff", "pixel diff vs full rig"]], "none",
    () => { render(); if (refSel.value !== "none") ensureRig().then(render, (e) => toast((e as Error).message, "err")); });
  const dirtyDot = el("span", { class: "dirty", id: "ly-dirty", title: "Unsaved layers.json changes (nudges, combos)" });
  const saveBtn = el("button", { class: "primary", id: "ly-save", text: "Save", title: "Save layers.json (nudges, combos) (Ctrl+S)", onclick: () => save() });
  const toolbar = el("div", { class: "toolbar" },
    playBtn, loopBtn, speedSel,
    el("button", { id: "ly-prev", text: "<", title: "Previous legs frame (Left)", onclick: () => step(-1) }),
    el("button", { id: "ly-next", text: ">", title: "Next legs frame (Right)", onclick: () => step(1) }),
    frameOut, el("span", { class: "sep" }), zoomSel, tint.label, pinsChk.label, refSel,
    el("span", { class: "sep" }),
    el("button", { id: "ly-bake", text: "Bake layers", title: "Render the look(s) from the game rig and write the atlases + layers.json", onclick: () => bakeUI() }),
    el("button", { id: "ly-export", text: "Export contact sheet", onclick: () => exportUI() }),
    el("span", { class: "grow" }), dirtyDot, saveBtn);
  const viewWrap = el("div", { class: "view-wrap" });
  const combos = el("div", { class: "layers-combos", id: "ly-combos" });
  const status = el("div", { class: "statusbar", id: "ly-status" });
  const readout = el("pre", { class: "rig-readout", id: "ly-readout" });
  const right = el("aside", { class: "panel right narrow" },
    el("h4", { text: "This frame" }), readout,
    el("div", { class: "row wrap tight" },
      el("button", { id: "ly-nudge-reset", text: "Reset nudges (frame)", title: "Remove the torso / head / horse nudges of the frames shown", onclick: () => resetNudges() })),
    el("p", { class: "hint", text: "Drag the orange waist pin (moves the torso), the green neck pin (head) or the violet saddle pin (horse) to nudge that layer for THIS frame of its clip. Nudges live in layers.json per look; undo with Ctrl+Z." }));
  root.append(el("div", { class: "rig-tab" }, left, el("section", { class: "center" }, toolbar, viewWrap, combos, status), right));
  const view = new PixelView(viewWrap);
  view.grid = false; view.maxZoom = 16; view.zoom = 4;
  const stage = document.createElement("canvas");
  stage.width = STAGE_W; stage.height = STAGE_H;

  // ------------------------------------------------------------ state helpers
  const text = () => formatLayers(file);
  const dirty = () => text() !== savedText;
  const curId = () => lookId(visual);
  const look = (): Look | undefined => file.looks[curId()];
  const baked = (lk = look()) => !!lk && Object.keys(lk.atlases).length > 0;
  const headClip = () => pick.head || pick.torso;
  function seed(f: LayersFile): LayersFile {
    if (!Object.keys(f.clips).length) f.clips = structuredClone(DEFAULT_CLIPS);
    if (!Object.keys(f.looks).length && !f.combos.length) f.combos = structuredClone(DEFAULT_COMBOS);
    return f;
  }
  function snapshot() { hist.push(text()); }
  function edited() { refreshLists(); refreshCombos(); render(); ctx.onState(); }
  function restore(s: string) { file = JSON.parse(s); edited(); }

  function readLook() {
    const weapon = weaponSel.value as LookVisual["weapon"], tierOf = (s: HTMLSelectElement) => Number(s.value);
    visual = {
      weapon, weaponTier: weapon === "unarmed" ? 0 : tierOf(wtierSel), shield: tierOf(shieldSel) > 0 && weapon !== "bow", shieldTier: weapon === "bow" ? 0 : tierOf(shieldSel),
      helmet: tierOf(helmSel) > 0, helmTier: tierOf(helmSel), armour: tierOf(armourSel),
      appearance: { gender: genderSel.value as "m" | "f", build: tierOf(buildSel) as 0 | 1 | 2, face: tierOf(faceSel), hair: tierOf(hairSel), hairColor: tierOf(hairColSel), skin: tierOf(skinSel), horse: horseSel.value },
    };
    if (!visual.shield) visual.shieldTier = 0;
    refreshLists();
    if (ctx.isActive()) loadAtlases();
  }
  function showLook(v: LookVisual) {
    weaponSel.value = v.weapon; wtierSel.value = String(Math.max(1, v.weaponTier)); shieldSel.value = String(v.shield ? v.shieldTier : 0); helmSel.value = String(v.helmet ? v.helmTier : 0);
    armourSel.value = String(v.armour); genderSel.value = v.appearance.gender; buildSel.value = String(v.appearance.build); faceSel.value = String(v.appearance.face);
    hairSel.value = String(v.appearance.hair); hairColSel.value = String(v.appearance.hairColor); skinSel.value = String(v.appearance.skin); horseSel.value = v.appearance.horse;
    readLook();
  }
  function refreshLists() {
    lookList.replaceChildren(...Object.entries(file.looks).map(([id, lk]) => el("li", { "data-look": id, class: id === curId() ? "on" : "", title: id, onclick: () => { showLook(lk.visual); render(); } },
      el("span", { text: lk.label || lookLabel(lk.visual) }), baked(lk) ? null : el("small", { class: "warn-text", text: " (not baked)" }))));
    const clipNames = Object.keys(file.clips), opts = (s: HTMLSelectElement, extra: [string, string][] = []) => {
      const v = s.value; s.replaceChildren(...[...extra, ...clipNames.map((c): [string, string] => [c, c])].map(([val, tx]) => el("option", { value: val, text: tx })));
      s.value = v && [...s.options].some((o) => o.value === v) ? v : s.options[0]?.value ?? "";
    };
    opts(legsSel); opts(torsoSel); opts(headSel, [["", "(follow the torso clip)"]]);
    legsSel.value = pick.legs; torsoSel.value = pick.torso; headSel.value = pick.head;
    lookInfo.textContent = `look ${curId()}${baked() ? "" : " (NOT BAKED: press Bake layers)"}`;
  }
  function refreshCombos() {
    combos.replaceChildren(el("span", { class: "hint", text: "Combos:" }),
      ...file.combos.map((c, i) => el("span", { class: "layers-combo", "data-combo": c.name },
        el("button", { text: c.name, title: `legs ${c.legs} + torso ${c.torso} + head ${c.head}${c.sync === "own" ? " (own clocks)" : ""}`, onclick: () => applyCombo(i) }),
        el("button", { class: "ghost", text: "x", title: "Remove this combo", onclick: () => { snapshot(); file.combos.splice(i, 1); edited(); } }))),
      el("button", { id: "ly-combo-add", text: "+ Save pairing", onclick: () => addCombo() }));
  }
  function applyCombo(i: number) {
    const c = file.combos[i];
    pick = { legs: c.legs, torso: c.torso, head: c.head === c.torso ? "" : c.head };
    sync = c.sync; syncSel.value = c.sync;
    if (c.look && file.looks[c.look]) showLook(file.looks[c.look].visual);
    syncToggles(); refreshLists(); render();
  }
  async function addCombo() {
    const r = await ask("Save this pairing as a combo", [{ key: "name", label: "Name", value: `${pick.legs} + ${pick.torso}` }], "Save combo");
    if (!r) return;
    const name = String(r.name).trim();
    if (!name || name.length > 60) { toast("A combo name is 1-60 characters", "err"); return; }
    if (file.combos.some((c) => c.name === name)) { toast("A combo with that name exists", "err"); return; }
    snapshot();
    file.combos.push({ name, legs: pick.legs, torso: pick.torso, head: headClip(), sync });
    edited();
  }

  // MOUNT / CROUCH swap clips by name: walk <-> mounted-walk <-> crouch-walk, idle <-> mounted <-> crouch.
  const has = (c: string) => c in file.clips;
  const baseOf = (c: string) => c.replace(/^(mounted|crouch)(-|$)/, "") || "idle";
  const variant = (kind: "mounted" | "crouch" | "", c: string) => { const b = baseOf(c); if (!kind) return has(b) ? b : "idle"; const v = b === "idle" ? kind : `${kind}-${b}`; return has(v) ? v : has(kind) ? kind : c; };
  function toggleMount(on: boolean) {
    crouch.i.checked = false;
    pick.legs = variant(on ? "mounted" : "", pick.legs);
    const tv = on ? `mounted-${baseOf(pick.torso)}` : baseOf(pick.torso);
    if (has(tv)) pick.torso = tv; else if (!on && /^mounted/.test(pick.torso)) pick.torso = "idle";
    refreshLists(); render();
  }
  function toggleCrouch(on: boolean) {
    mount.i.checked = false;
    pick.legs = variant(on ? "crouch" : "", pick.legs);
    if (on && baseOf(pick.torso) === "idle" && has("crouch")) pick.torso = "crouch";
    if (!on && /^crouch/.test(pick.torso)) pick.torso = baseOf(pick.torso);
    refreshLists(); render();
  }
  function syncToggles() { mount.i.checked = !!file.clips[pick.legs]?.source.mounted; crouch.i.checked = (file.clips[pick.legs]?.source.crouch ?? 0) > 0; }

  // ------------------------------------------------------------ atlases
  async function loadAtlases() {
    const lk = look();
    if (!lk) return;
    const want = Object.values(lk.atlases).map((a) => a.file).filter((f) => !atlasImg.has(f));
    await Promise.all(want.map(async (f) => {
      try { const img = await fetchPNG(`/rig/layers/${encodeURIComponent(file.set)}/${f.split("/").map(encodeURIComponent).join("/")}?t=${Date.now()}`); atlasImg.set(f, img); atlasCanvas.set(f, toCanvas(img)); }
      catch (e) { loadErr = `${f}: ${(e as Error).message}`; }
    }));
    if (want.length) render();
  }
  function frames() {
    const lc = file.clips[pick.legs], tc = file.clips[pick.torso], hc = file.clips[headClip()];
    if (!lc || !tc || !hc) return null;
    t = Math.max(0, t);    // rAF time stamps can precede performance.now() at Play
    const lf = Math.floor(t * lc.fps + 1e-9) % lc.frames;
    const tf = syncFrame(tc.frames, sync, lf, lc.frames, t, tc.fps);
    const hf = headClip() === pick.torso ? tf : syncFrame(hc.frames, sync, lf, lc.frames, t, hc.fps);
    return { legs: lf, torso: tf, head: hf };
  }
  /** The full-rig frame of the shown pose when legs, torso and head are one clip at one frame (else null). */
  function reference(): Img | null {
    const f = frames();
    if (!f || pick.torso !== pick.legs || headClip() !== pick.legs || f.torso !== f.legs || f.head !== f.legs) return null;
    const key = `${curId()}/${pick.legs}/${f.legs}`;
    if (!refCache.has(key)) {
      try { refCache.set(key, bakePose(visual, file.clips[pick.legs], f.legs).full); }
      catch { return null; }
      if (refCache.size > 400) refCache.delete(refCache.keys().next().value!);
    }
    return refCache.get(key)!;
  }

  // ------------------------------------------------------------ render
  function render() {
    if (!ctx.isActive()) return;
    dirtyDot.classList.toggle("on", dirty());
    const g = stage.getContext("2d")!, lk = look(), f = frames();
    const mode = refSel.value, side = mode === "side";
    const W = side ? STAGE_W * 2 : STAGE_W;
    if (stage.width !== W) stage.width = W;
    g.clearRect(0, 0, stage.width, stage.height);
    view.handles = [];
    lastPlaced = null;
    if (!lk || !baked(lk) || !f) {
      show();
      frameOut.textContent = "";
      status.textContent = loadErr || (lk ? "" : `Look ${curId()} is not in layers.json yet. `) + "Press Bake layers to render it from the game rig.";
      readout.textContent = "";
      return;
    }
    lastFrames = f;
    const placed = placeLayers(lk, { legs: { clip: pick.legs, frame: f.legs }, torso: { clip: pick.torso, frame: f.torso }, head: { clip: headClip(), frame: f.head } });
    if (!placed) { status.textContent = `This look has no atlas for one of the clips (${pick.legs} / ${pick.torso} / ${headClip()}): bake it again.`; show(); return; }
    lastPlaced = placed;
    for (const [layer, plane] of file.stack) {
      const p = placed.find((q) => q.layer === layer);
      if (!p || !p.atlas.planes.includes(plane)) continue;
      const src = atlasCanvas.get(p.atlas.file), cell = cellAt(p.atlas, plane, p.frame);
      if (!src || !cell) continue;
      const x = p.x + p.atlas.origin[0], y = p.y + p.atlas.origin[1];
      if (tint.i.checked) {
        const tmp = document.createElement("canvas"); tmp.width = p.atlas.w; tmp.height = p.atlas.h;
        const tg = tmp.getContext("2d")!; tg.drawImage(src, cell.x, cell.y, p.atlas.w, p.atlas.h, 0, 0, p.atlas.w, p.atlas.h);
        tg.globalCompositeOperation = "source-atop"; tg.fillStyle = TINT[layer]; tg.fillRect(0, 0, tmp.width, tmp.height);
        g.drawImage(tmp, x, y);
      } else g.drawImage(src, cell.x, cell.y, p.atlas.w, p.atlas.h, x, y, p.atlas.w, p.atlas.h);
    }
    const ref = mode === "none" ? null : reference();
    lastDiff = "";
    if (ref) {
      const rc = toCanvas(ref);
      if (mode === "ghost") { g.globalAlpha = 0.4; g.drawImage(rc, 0, 0); g.globalAlpha = 1; }
      if (side) g.drawImage(rc, STAGE_W, 0);
      if (mode === "diff") {
        const comp = composite(file.stack, placed, (p) => atlasImg.get(p.atlas.file) ?? null, ref.w, ref.h);
        const d8 = diffImages(comp, ref, 8), d0 = diffImages(comp, ref, 0), d32 = diffImages(comp, ref, 32);
        const im = g.getImageData(0, 0, ref.w, ref.h);
        for (let i = 0; i < d8.mask.length; i++) if (d8.mask[i]) { im.data[i * 4] = 255; im.data[i * 4 + 1] = 0; im.data[i * 4 + 2] = 0; im.data[i * 4 + 3] = 255; }
        g.putImageData(im, 0, 0);
        lastDiff = `diff vs full rig: ${d8.differ}/${d8.total} px = ${d8.pct}% (> 8 levels, red); any change ${d0.pct}%; > 32 levels ${d32.pct}%`;
      }
    } else if (mode !== "none") lastDiff = "no full-rig frame for a mixed pair (legs, torso and head must show the same clip and frame)";
    show();
    // pins: hip / ground / seat (legs), waist / neck / hands (torso), neck (head), saddle (horse)
    if (pinsChk.i.checked) for (const p of placed) for (const pin of Object.keys(p.atlas.frames[p.frame].pins)) {
      const at = stagePin(p, pin)!, nudgeLayer: LayerName | null = p.layer === "torso" && pin === "waist" ? "torso" : p.layer === "head" && pin === "neck" ? "head" : p.layer === "horse" ? "horse" : null;
      const h: Handle = { id: `${p.layer}.${pin}`, x: at[0], y: at[1], color: PIN_COLOR[pin] ?? "#fff", shape: nudgeLayer ? "circle" : "diamond", label: view.zoom >= 4 && nudgeLayer && p.layer !== "horse" ? pin : undefined, drag: () => {} };
      if (nudgeLayer) {
        const key = nudgeKey(nudgeLayer, p.clip, p.frame);
        h.start = () => { pause(); snapshot(); drag = { layer: nudgeLayer, key, from: [...nudgeOf(lk, nudgeLayer, p.clip, p.frame)] as Vec, at: null }; };
        h.drag = (x, y) => {
          if (!drag) return;
          drag.at ??= [x, y];
          const n: Vec = [Math.round(drag.from[0] + x - drag.at[0]), Math.round(drag.from[1] + y - drag.at[1])];
          const cur = nudgeOf(lk, drag.layer, p.clip, p.frame);
          if (n[0] === cur[0] && n[1] === cur[1]) return;
          lk.nudges ??= {};
          if (n[0] || n[1]) lk.nudges[drag.key] = n; else delete lk.nudges[drag.key];
          if (!Object.keys(lk.nudges).length) delete lk.nudges;
          edited();
        };
      }
      view.handles.push(h);
    }
    view.render();
    // bob: the hip's height above the ground vs the resting clip's first frame (idle; on the horse: mounted)
    const lc = file.clips[pick.legs], legsAt = placed.find((p) => p.layer === "legs")!, idleLegs = lk.atlases[atlasKey("legs", lc.source.mounted ? "mounted" : "idle")];
    frameOut.textContent = `legs ${f.legs + 1}/${lc.frames}  torso ${f.torso + 1}/${file.clips[pick.torso].frames}  head ${f.head + 1}/${file.clips[headClip()].frames}`;
    const bob = idleLegs ? bobOf(legsAt.atlas, f.legs, idleLegs) : 0;
    readout.textContent = [
      `look   ${curId()}`, `legs   ${pick.legs} #${f.legs}`, `torso  ${pick.torso} #${f.torso}`, `head   ${headClip()} #${f.head}`,
      `bob    ${bob > 0 ? "+" : ""}${bob} px (hip lower than ${lc.source.mounted ? "mounted" : "idle"} #0)`,
      ...placed.map((p) => `${p.layer.padEnd(6)} at ${p.x},${p.y}${(() => { const n = nudgeOf(lk, p.layer, p.clip, p.frame); return n[0] || n[1] ? `  nudge ${n.join(",")}` : ""; })()}`),
      ...placed.flatMap((p) => Object.entries(p.atlas.frames[p.frame].pins).map(([k, v]) => `  ${p.layer}.${k} ${v[0].toFixed(1)},${v[1].toFixed(1)}`)),
    ].join("\n");
    status.textContent = lastDiff || "Space play, arrows step, drag a round pin to nudge a layer for this frame; Ctrl+Z / Y / S.";
  }
  function show() { const changed = view.imgW !== stage.width || view.imgH !== stage.height; view.setImage(stage, stage.width, stage.height); if (changed && Number(zoomSel.value)) applyZoom(); }
  function applyZoom() { const z = Number(zoomSel.value); if (z) view.zoomAt(z); else view.fit(); }

  // ------------------------------------------------------------ playback
  function tick(now: number) {
    if (!playing) return;
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)) * Number(speedSel.value);
    last = now;
    const lc = file.clips[pick.legs];
    t += dt;
    if (lc && !loopBtn.classList.contains("on") && t * lc.fps >= lc.frames) { t = (lc.frames - 1) / lc.fps + 1e-6; pause(); }
    render();
    if (playing) requestAnimationFrame(tick);
  }
  function togglePlay() { if (playing) pause(); else { playing = true; playBtn.textContent = "Pause"; last = performance.now(); requestAnimationFrame(tick); } }
  function pause() { playing = false; playBtn.textContent = "Play"; }
  function step(d: number) {
    pause();
    const lc = file.clips[pick.legs]; if (!lc) return;
    const f = ((Math.floor(t * lc.fps + 1e-9) + d) % lc.frames + lc.frames) % lc.frames;
    t = (f + 0.5) / lc.fps;
    render();
  }
  function resetNudges() {
    const lk = look(), f = lastFrames;
    if (!lk?.nudges) return;
    const keys = [nudgeKey("torso", pick.torso, f.torso), nudgeKey("head", headClip(), f.head), nudgeKey("horse", pick.legs, f.legs)].filter((k) => lk.nudges![k]);
    if (!keys.length) return;
    snapshot();
    for (const k of keys) delete lk.nudges[k];
    if (!Object.keys(lk.nudges).length) delete lk.nudges;
    edited();
  }

  // ------------------------------------------------------------ bake / save / export
  /** Bake looks (ids in layers.json; a missing id is added from `extra`) and save each through the server. */
  async function bakeLooks(ids: string[], extra: LookVisual[] = [], onProgress: (s: string) => void = () => {}): Promise<{ looks: number; files: number; bytes: number; ms: number }> {
    if (baking) throw new Error("a bake is already running");
    baking = true;
    const t0 = performance.now();
    let files = 0, bytes = 0;
    try {
      await ensureRig();
      for (const v of extra) { const id = lookId(v); if (!file.looks[id]) file.looks[id] = { label: lookLabel(v), visual: structuredClone(v), atlases: {} }; if (!ids.includes(id)) ids.push(id); }
      for (const [n, id] of ids.entries()) {
        const lk = file.looks[id];
        if (!lk) throw new Error("no such look: " + id);
        const pngs: Record<string, string> = {}, atlases: Look["atlases"] = {}, imgs = new Map<string, Img>();
        for (const [ci, [name, clip]] of Object.entries(file.clips).entries()) {
          onProgress(`Baking look ${n + 1}/${ids.length} (${id}): clip ${ci + 1}/${Object.keys(file.clips).length} ${name}`);
          await new Promise((r) => setTimeout(r, 0));
          const cb = bakeClip(id, lk.visual, name, clip);
          Object.assign(atlases, cb.atlases);
          for (const [f, img] of Object.entries(cb.images)) imgs.set(f, img);
          cb.refs.forEach((r, i) => refCache.set(`${id}/${name}/${i}`, r));
        }
        for (const [f, img] of imgs) { const b64 = toBase64(await encodePNG(img)); pngs[f] = b64; bytes += b64.length * 0.75; }
        const before = structuredClone(lk.atlases);
        lk.atlases = atlases; lk.baked = new Date().toISOString().slice(0, 10);
        // nudges of frames that no longer exist would fail validation
        if (lk.nudges) for (const k of Object.keys(lk.nudges)) { const [, c, fr] = k.split("/"); if (!file.clips[c] || Number(fr) >= file.clips[c].frames) delete lk.nudges[k]; }
        const errs = validateLayers(file, file.set);
        if (errs.length) { lk.atlases = before; throw new Error("invalid layers.json after the bake: " + errs.slice(0, 4).join("; ")); }
        onProgress(`Saving look ${n + 1}/${ids.length} (${id}): ${imgs.size} atlases`);
        const r = await api.saveLayers(file.set, { baseHash: hash, file, files: pngs });
        hash = r.hash; savedText = text();
        for (const [f, img] of imgs) { atlasImg.set(f, img); atlasCanvas.set(f, toCanvas(img)); }
        files += imgs.size;
      }
      hist.clear();
      return { looks: ids.length, files, bytes: Math.round(bytes), ms: Math.round(performance.now() - t0) };
    } finally { baking = false; edited(); }
  }
  async function bakeUI() {
    const inFile = Object.keys(file.looks).length;
    const r = await ask("Bake layers from the game rig", [
      { key: "which", label: "Looks", type: "select", value: "this", options: [["this", `this look (${curId()})`], ["all", `every look in layers.json (${inFile})`], ["starter", `the starter set (${STARTER_LOOKS.length}, the one in the repo)`], ["defaults", `the full default set (${DEFAULT_LOOKS.length})`]] },
    ], "Bake + write");
    if (!r) return;
    const ids = r.which === "this" ? [curId()] : r.which === "all" ? Object.keys(file.looks) : [];
    const extra = r.which === "this" ? [visual] : r.which === "defaults" ? DEFAULT_LOOKS : r.which === "starter" ? STARTER_LOOKS : [];
    try {
      const s = await bakeLooks(ids, extra, (m) => { status.textContent = m; });
      toast(`Baked ${s.looks} look(s): ${s.files} atlases, ${Math.round(s.bytes / 1024)} KB, ${(s.ms / 1000).toFixed(1)} s`, "ok", 6000);
    } catch (e) { toast("Bake failed: " + (e as Error).message, "err"); }
  }
  async function save() {
    if (!dirty()) { toast("Nothing to save", "info"); return; }
    const errs = validateLayers(file, file.set);
    if (errs.length) { toast("layers.json is invalid: " + errs.slice(0, 3).join("; "), "err"); return; }
    try {
      const r = await api.saveLayers(file.set, { baseHash: hash, file, files: {} });
      hash = r.hash; savedText = text();
      toast(`Saved ${r.path}${r.backup ? "; previous in " + r.backup : ""}`, "ok", 5000);
      edited();
    } catch (e) { toast("Save failed: " + (e as Error).message, "err"); }
  }
  /** Contact sheet: one row per combo (or the current pairing), N phases of the legs clip; source x1 + in-game size. */
  function contactSheet(phases: number): HTMLCanvasElement {
    const lk = look()!, rows = file.combos.length ? file.combos : [{ name: "current", legs: pick.legs, torso: pick.torso, head: headClip(), sync }];
    const CW = 150, CH = 170, c = document.createElement("canvas");
    c.width = CW * phases; c.height = CH * rows.length + 24;
    const g = c.getContext("2d")!;
    g.fillStyle = "#cad0b1"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#302b22"; g.font = "13px sans-serif";
    g.fillText(`${lookLabel(lk.visual)} (${curId()}): ${phases} phases of the legs clip; left 1x, right in-game x${file.gameScale}`, 6, 16);
    rows.forEach((row, r) => {
      const lc = file.clips[row.legs], tc = file.clips[row.torso], hc = file.clips[row.head];
      if (!lc || !tc || !hc) return;
      for (let i = 0; i < phases; i++) {
        const lf = Math.floor((i / phases) * lc.frames), time = lf / lc.fps;
        const tf = syncFrame(tc.frames, row.sync, lf, lc.frames, time, tc.fps), hf = row.head === row.torso ? tf : syncFrame(hc.frames, row.sync, lf, lc.frames, time, hc.fps);
        const placed = placeLayers(lk, { legs: { clip: row.legs, frame: lf }, torso: { clip: row.torso, frame: tf }, head: { clip: row.head, frame: hf } });
        if (!placed) continue;
        const img = composite(file.stack, placed, (p) => atlasImg.get(p.atlas.file) ?? null, STAGE_W, STAGE_H), fc = toCanvas(img);
        const x = i * CW, y = 24 + r * CH, ground = placed[0].layer === "horse" ? 211 : 163;
        g.fillStyle = "#302b22"; g.fillText(`${row.name} #${lf}`, x + 3, y + 13);
        g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(x + 2, y + 150, CW - 4, 1);
        g.imageSmoothingEnabled = false;
        g.drawImage(fc, 60, ground - 130, 120, 132, x + 2, y + 150 - 130, 120, 132);
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
        const k = file.gameScale;
        g.drawImage(fc, 0, 0, STAGE_W, STAGE_H, x + 128 - 120 * k, y + 160 - ground * k, STAGE_W * k, STAGE_H * k);
      }
    });
    return c;
  }
  async function exportUI() {
    if (!baked()) { toast("Bake this look first", "err"); return; }
    const r = await ask("Export a contact sheet of the combos", [{ key: "phases", label: "Phases", type: "number", value: 8 }], "Make sheet");
    if (!r) return;
    const phases = Math.max(1, Math.min(32, Math.round(Number(r.phases) || 8)));
    showExport(`Layers contact sheet: ${file.combos.length || 1} row(s) x ${phases}`, contactSheet(phases), `layers-${file.set}-${curId()}`.slice(0, 80));
  }

  // ------------------------------------------------------------ in-game inset (x gameScale, x1 and x3 nearest)
  view.overlay = (g) => {
    if (!lastPlaced) return;
    const k = file.gameScale, gw = Math.round(STAGE_W * k), gh = Math.round(STAGE_H * k), cw = view.canvas.width / (window.devicePixelRatio || 1);
    const small = document.createElement("canvas"); small.width = gw; small.height = gh;
    const sg = small.getContext("2d")!; sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = "high"; sg.drawImage(stage, 0, 0, STAGE_W, STAGE_H, 0, 0, gw, gh);
    const ix = cw - gw * 3 - 20;
    g.fillStyle = "rgba(0,0,0,0.45)"; g.fillRect(ix - 6, 6, gw * 3 + gw + 26, gh * 3 + 28);
    g.imageSmoothingEnabled = false;
    g.drawImage(small, ix, 22, gw * 3, gh * 3); g.drawImage(small, ix + gw * 3 + 10, 22 + gh * 2, gw, gh);
    g.fillStyle = "#e8e6e3"; g.font = "11px system-ui"; g.fillText(`in-game x${k}: x3 / x1`, ix, 16);
  };

  // ------------------------------------------------------------ public
  async function init() {
    try {
      const r = await api.getLayers(SET);
      if (r.file && !r.errors.length) { file = r.file as LayersFile; hash = r.hash; savedText = r.text ?? ""; }
      else { if (r.errors.length) toast(`${r.path}: ${r.errors.slice(0, 3).join("; ")}`, "err", 10000); hash = r.hash; savedText = r.text ?? ""; }
      seed(file);
      const first = Object.values(file.looks).find((l) => baked(l));
      showLook(first ? first.visual : visual);
    } catch (e) { loadErr = "Layers: " + (e as Error).message; }
    refreshCombos();
  }
  return {
    init,
    activate() { refreshCombos(); loadAtlases(); applyZoom(); render(); },
    get dirty() { return dirty(); }, get docLabel() { return `layers: ${file.set}`; }, get canUndo() { return hist.canUndo; }, get canRedo() { return hist.canRedo; },
    undo() { const s = hist.undo(text()); if (s !== null) restore(s); },
    redo() { const s = hist.redo(text()); if (s !== null) restore(s); },
    save,
    onKey(e: KeyboardEvent): boolean {
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) { this.undo(); return true; }
        if (k === "y" || (k === "z" && e.shiftKey)) { this.redo(); return true; }
        return false;
      }
      if (e.key === " ") { togglePlay(); return true; }
      if (e.key === "ArrowLeft") { step(-1); return true; }
      if (e.key === "ArrowRight") { step(1); return true; }
      return false;
    },
    /** smoke tests / scripts/bake-layers.mjs */
    hook: {
      state: () => ({ set: file.set, look: curId(), baked: baked(), pick: { ...pick, head: headClip() }, frames: lastFrames, sync, dirty: dirty(), hash, looks: Object.keys(file.looks), combos: file.combos.map((c) => c.name), diff: lastDiff, nudges: look()?.nudges ?? {} }),
      handles: () => Object.fromEntries(view.handles.map((h) => { const r = view.canvas.getBoundingClientRect(); return [h.id, [r.left + view.panX + h.x * view.zoom, r.top + view.panY + h.y * view.zoom]]; })),
      bake: (which: "defaults" | "starter" | "all" | string[], progress?: boolean) => bakeLooks(Array.isArray(which) ? [...which] : which === "all" ? Object.keys(file.looks) : [],
        which === "defaults" ? DEFAULT_LOOKS : which === "starter" ? STARTER_LOOKS : [], (m) => { status.textContent = m; if (progress) console.log(m); }),
      setLook: (v: LookVisual) => { showLook(v); render(); },
      setPick: (p: Partial<Record<BodyLayer, string>>, frame?: number) => { Object.assign(pick, p); syncToggles(); refreshLists(); if (frame !== undefined) { const lc = file.clips[pick.legs]; t = (frame + 0.5) / lc.fps; } render(); },
      /** baked layers (without nudges) vs the full-rig frames, every frame of `clip` stacked as a matched pair */
      measure: async (clip: string, tol = 8) => {
        await ensureRig(); await loadAtlases();
        const lk = look(), c = file.clips[clip];
        if (!lk || !c) throw new Error("not baked / no clip");
        let total = 0, differ = 0, max = 0;
        for (let f = 0; f < c.frames; f++) {
          const placed = placeLayers({ ...lk, nudges: undefined }, { legs: { clip, frame: f }, torso: { clip, frame: f }, head: { clip, frame: f } })!;
          const ref = bakePose(lk.visual, c, f).full, d = diffImages(composite(file.stack, placed, (p) => atlasImg.get(p.atlas.file) ?? null, ref.w, ref.h), ref, tol);
          total += d.total; differ += d.differ; max = Math.max(max, d.max);
        }
        return { total, differ, pct: Math.round((differ / total) * 10000) / 100, max };
      },
    },
  };
}
