// Q4b.1 the world map: the whole world zoomed out, drawn in ink on parchment from the server's WorldMapSnapshot: the lie of
// the land, the campaign regions with their names, the clan's towns, the towns and camps it has sighted, and the host.
import { openMiniGame } from "../minigames/overlay";
import { landOfCode, regionIndexAt, type CampaignRegion, type Land, type MapPlace, type WorldMapSnapshot } from "@colony/shared/campaign";
import type { ClientMessage } from "@colony/shared/protocol";
import { hostArt, landArt, mapArtLoaded, placeArt } from "./mapArt";
import "./worldMap.css";

export interface WorldMapHooks {
  send: (m: ClientMessage) => void;
  // Look at a tile in the strategy view.
  show: (tx: number, ty: number) => void;
  // A battle began where the host stands.
  battle: () => void;
  // Campaign mode begins / ends (Q4b.2).
  changed: (open: boolean) => void;
}
const TINT: Record<Land, string> = { plains: "#e3cd97", forest: "#b9bd84", hills: "#cdb086", marsh: "#aeb491", lake: "#9db8b8", sea: "#84a5ad" };
const INK = "#4a3520";
const LAND_NAME: Record<Land, string> = { plains: "open country", forest: "woodland", hills: "hill country", marsh: "marshland", lake: "lakeland", sea: "coast and sea" };
const TIER_INK: Record<string, string> = { hostile: "#8a2b1a", wary: "#8a5a1a", neutral: "#4a3520", friendly: "#3f6428", allied: "#2c5a78", vassal: "#6b3f86" };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
// The same marks every time for the same cell.
const roll = (i: number, k: number) => { const h = Math.imul(i * 31 + k * 977 + 7, 2654435761) >>> 0; return ((h ^ (h >>> 13)) % 1000) / 1000; };

// One land mark (a tree, a hill, reeds, a wave), its foot at (x, y), `s` px tall.
function mark(ctx: CanvasRenderingContext2D, land: Land, x: number, y: number, s: number) {
  if (landArt(ctx, land, x, y, s)) return;
  ctx.beginPath();
  if (land === "forest") {
    ctx.moveTo(x, y); ctx.lineTo(x, y - s * 0.35);
    ctx.moveTo(x - s * 0.32, y - s * 0.3); ctx.lineTo(x, y - s); ctx.lineTo(x + s * 0.32, y - s * 0.3); ctx.closePath();
    ctx.fillStyle = "#7f8f55"; ctx.fill();
  } else if (land === "hills") {
    ctx.moveTo(x - s * 0.7, y); ctx.quadraticCurveTo(x - s * 0.1, y - s * 1.25, x + s * 0.6, y);
    ctx.moveTo(x + s * 0.05, y - s * 0.5); ctx.lineTo(x + s * 0.2, y - s * 0.12);
  } else if (land === "marsh") {
    for (const d of [-0.3, 0, 0.3]) { ctx.moveTo(x + d * s, y); ctx.lineTo(x + d * s * 1.5, y - s * 0.6); }
    ctx.moveTo(x - s * 0.5, y); ctx.lineTo(x + s * 0.5, y);
  } else {
    ctx.moveTo(x - s * 0.5, y); ctx.quadraticCurveTo(x - s * 0.25, y - s * 0.35, x, y); ctx.quadraticCurveTo(x + s * 0.25, y + s * 0.35, x + s * 0.5, y);
  }
  ctx.stroke();
}
// A place's icon, centred on (x, y).
export function placeIcon(ctx: CanvasRenderingContext2D, p: Pick<MapPlace, "kind" | "tier" | "faction">, x: number, y: number, s: number) {
  if (placeArt(ctx, p, x, y, s, p.kind === "town" ? TIER_INK[p.tier ?? "neutral"] : undefined)) return;
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = INK;
  ctx.beginPath();
  if (p.kind === "caravan") {
    // A covered cart.
    ctx.fillStyle = "#efe0b8"; ctx.moveTo(x - s, y + s * 0.3); ctx.quadraticCurveTo(x - s, y - s, x, y - s); ctx.quadraticCurveTo(x + s, y - s, x + s, y + s * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK;
    for (const d of [-0.55, 0.55]) { ctx.beginPath(); ctx.arc(x + d * s, y + s * 0.6, s * 0.32, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  if (p.kind === "hostcamp") {
    // Two tents behind a palisade.
    ctx.fillStyle = "#e9dcb4";
    for (const d of [-0.5, 0.5]) { ctx.beginPath(); ctx.moveTo(x + (d - 0.6) * s, y + s * 0.4); ctx.lineTo(x + d * s, y - s * 0.7); ctx.lineTo(x + (d + 0.6) * s, y + s * 0.4); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.strokeStyle = "#2c5a78"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x - s * 1.2, y + s * 0.75); ctx.lineTo(x + s * 1.2, y + s * 0.75); ctx.stroke();
    return;
  }
  if (p.kind === "band") {
    // Crossed swords on the march.
    ctx.lineWidth = 2.6; ctx.lineCap = "round"; ctx.strokeStyle = p.faction === "orc" ? "#4c5a26" : p.faction === "human" ? "#2c5a78" : "#8a2b1a";
    ctx.moveTo(x - s, y - s); ctx.lineTo(x + s * 0.8, y + s * 0.8); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s * 0.8, y + s * 0.8);
    ctx.moveTo(x + s * 0.2, y + s); ctx.lineTo(x + s, y + s * 0.2); ctx.moveTo(x - s * 0.2, y + s); ctx.lineTo(x - s, y + s * 0.2);
    ctx.stroke(); ctx.lineCap = "butt";
    return;
  }
  if (p.kind === "camp") {
    ctx.moveTo(x - s, y + s * 0.7); ctx.lineTo(x, y - s * 0.8); ctx.lineTo(x + s, y + s * 0.7); ctx.closePath();
    ctx.fillStyle = p.faction === "orc" ? "#5d6b34" : "#8a2b1a";
    ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - s * 0.25, y + s * 0.7); ctx.lineTo(x, y); ctx.lineTo(x + s * 0.25, y + s * 0.7); ctx.fillStyle = INK; ctx.fill();
    return;
  }
  // A walled town: two towers and a hall; the clan's own also flies a flag.
  ctx.fillStyle = p.kind === "home" ? "#d9a441" : "#efe0b8";
  ctx.rect(x - s, y - s * 0.5, s * 0.6, s * 1.3); ctx.rect(x + s * 0.4, y - s * 0.5, s * 0.6, s * 1.3); ctx.rect(x - s * 0.5, y, s, s * 0.8);
  ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - s * 0.55, y); ctx.lineTo(x, y - s * 0.75); ctx.lineTo(x + s * 0.55, y); ctx.closePath();
  ctx.fillStyle = p.kind === "home" ? "#8a2b1a" : TIER_INK[p.tier ?? "neutral"] ?? INK;
  ctx.fill(); ctx.stroke();
  if (p.kind === "home") { ctx.beginPath(); ctx.moveTo(x, y - s * 0.75); ctx.lineTo(x, y - s * 1.6); ctx.lineTo(x + s * 0.7, y - s * 1.35); ctx.lineTo(x, y - s * 1.1); ctx.stroke(); ctx.fill(); }
}

export function setupWorldMap(hooks: WorldMapHooks) {
  const root = el("section");
  root.id = "world-map";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "World map");
  const head = el("header", "wm-head"), note = el("span", "wm-note"), close = el("button", "wm-close", "\u00d7");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  head.append(el("h2", "", "World map"), note, close);
  const stage = el("div", "wm-stage"), canvas = el("canvas", "wm-canvas"), tip = el("div", "wm-tip");
  tip.hidden = true;
  stage.append(canvas, tip);
  // Q4b.2: where the host is going, or could go.
  const bar = el("footer", "wm-bar"), barText = el("span", "wm-way"), look = el("button", "", "Look there"), fight = el("button", "wm-fight", "Attack"), go = el("button", "wm-go", "Set out"), halt = el("button", "", "Halt here"), forage = el("button", "wm-forage");
  for (const b of [look, fight, go, halt]) b.type = "button";
  bar.append(barText, forage, look, fight, go, halt);
  // Q4b.9 the camp where the host stands.
  const camp = el("div", "wm-bar wm-camp");
  let campKey = "";
  root.append(head, stage, camp, bar);
  root.addEventListener("pointerdown", (e) => e.stopPropagation());
  root.addEventListener("wheel", (e) => e.stopPropagation());
  document.body.append(root);

  let data: WorldMapSnapshot | null = null;
  // The land and regions, drawn once per world and size.
  let ground: { key: string; canvas: HTMLCanvasElement } | null = null;
  let hover = -1;
  // The chosen destination: a region, or a place in it.
  let aim: { to: number | { x: number; y: number }; region: number; name: string; place?: MapPlace } | null = null;
  let timer = 0;
  // Where the map lies in the canvas (CSS px), and px per tile.
  let box = { x: 0, y: 0, k: 1 };
  const at = (tx: number, ty: number) => ({ x: box.x + tx * box.k, y: box.y + ty * box.k });

  function drawGround(d: WorldMapSnapshot, w: number, h: number, dpr: number): HTMLCanvasElement {
    const key = `${w}x${h}x${dpr}:${d.width}:${d.land}:${d.regions[0]?.name}:${mapArtLoaded()}`;
    if (ground?.key === key) return ground.canvas;
    const c = el("canvas");
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    const cells = d.cellColumns, rows = d.land.length / cells, cw = (d.width * box.k) / cells, ch = (d.height * box.k) / rows;
    ctx.save();
    ctx.beginPath(); ctx.rect(box.x, box.y, d.width * box.k, d.height * box.k); ctx.clip();
    // Tints, softened into each other: a cell-sized image scaled up smoothly.
    const small = el("canvas");
    small.width = cells; small.height = rows;
    const sc = small.getContext("2d")!;
    for (let i = 0; i < d.land.length; i++) { sc.fillStyle = TINT[landOfCode(d.land[i])]; sc.fillRect(i % cells, Math.floor(i / cells), 1, 1); }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(small, box.x, box.y, d.width * box.k, d.height * box.k);
    ctx.strokeStyle = "#4a352099"; ctx.lineWidth = 0.9; ctx.lineJoin = "round";
    const size = Math.max(6, Math.min(15, cw * 0.95)), every = Math.max(1, Math.round(13 / cw));
    for (let i = 0; i < d.land.length; i++) {
      const land = landOfCode(d.land[i]), cx = i % cells, cy = Math.floor(i / cells);
      if (land === "plains" || (cx + (cy % 2)) % every || cy % every) continue;
      if ((land === "sea" || land === "lake") && roll(i, 3) > 0.45) continue;
      mark(ctx, land, box.x + (cx + 0.5 + (roll(i, 1) - 0.5) * 0.5) * cw, box.y + (cy + 0.8 + (roll(i, 2) - 0.5) * 0.4) * ch, size * (0.85 + roll(i, 4) * 0.3));
    }
    ctx.restore();
    ctx.lineJoin = "round";
    // Region borders and names.
    ctx.setLineDash([5, 5]); ctx.strokeStyle = "#6b4a2a77"; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const r of d.regions) {
      const a = at(r.x0, r.y0), b = at(r.x1 + 1, r.y1 + 1);
      if (r.col) { ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, b.y); }
      if (r.row) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, a.y); }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.strokeRect(box.x, box.y, d.width * box.k, d.height * box.k);
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (const r of d.regions) {
      const a = at(r.x0, r.y0), wide = (r.x1 - r.x0 + 1) * box.k;
      ctx.font = `italic ${Math.max(10, Math.min(19, wide / 6.5))}px Georgia, serif`;
      ctx.lineWidth = 3; ctx.strokeStyle = "#efe0b8cc"; ctx.fillStyle = INK;
      ctx.strokeText(r.name, a.x + wide / 2, a.y + 4); ctx.fillText(r.name, a.x + wide / 2, a.y + 4);
    }
    ground = { key, canvas: c };
    return c;
  }

  function draw() {
    if (!data || root.hidden) return;
    const w = stage.clientWidth, h = stage.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const k = Math.min((w - 16) / data.width, (h - 16) / data.height);
    box = { x: (w - data.width * k) / 2, y: (h - data.height * k) / 2, k };
    const back = drawGround(data, w, h, dpr), ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(back, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const region = data.regions[hover];
    if (region) {
      const a = at(region.x0, region.y0), b = at(region.x1 + 1, region.y1 + 1);
      ctx.fillStyle = "#fff6d655"; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.strokeStyle = "#8a2b1a"; ctx.lineWidth = 2; ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    }
    for (const p of [...data.places].sort((a, b) => a.y - b.y)) { const q = at(p.x, p.y); placeIcon(ctx, p, q.x, q.y, p.kind === "home" ? 9 : 7); }
    const chosen = aim && data.regions[aim.region];
    if (chosen) { const a = at(chosen.x0, chosen.y0), b = at(chosen.x1 + 1, chosen.y1 + 1); ctx.strokeStyle = "#8a2b1a"; ctx.lineWidth = 3; ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); }
    // The way: the chosen one thin, the one under way bold, a cross where it ends.
    const way = (path: [number, number][] | undefined, width: number) => {
      if (!path?.length) return;
      ctx.setLineDash([width * 3, width * 2.5]); ctx.lineCap = "round"; ctx.strokeStyle = "#8a2b1a"; ctx.lineWidth = width;
      ctx.beginPath();
      path.forEach(([tx, ty], i) => { const q = at(tx, ty); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
      ctx.stroke(); ctx.setLineDash([]);
      const e = path[path.length - 1], q = at(e[0], e[1]);
      ctx.beginPath(); ctx.moveTo(q.x - 6, q.y - 6); ctx.lineTo(q.x + 6, q.y + 6); ctx.moveTo(q.x + 6, q.y - 6); ctx.lineTo(q.x - 6, q.y + 6); ctx.stroke(); ctx.lineCap = "butt";
    };
    way(data.journey?.path, 3);
    way(data.plan?.path, 2);
    // The host: a banner on a disc.
    const me = at(data.host.x, data.host.y);
    if (!hostArt(ctx, me.x, me.y)) {
    ctx.beginPath(); ctx.arc(me.x, me.y, 10, 0, Math.PI * 2); ctx.fillStyle = "#2c5a78"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff1cf"; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(me.x - 3, me.y + 6); ctx.lineTo(me.x - 3, me.y - 6); ctx.lineTo(me.x + 5, me.y - 3); ctx.lineTo(me.x - 3, me.y); ctx.stroke(); ctx.fillStyle = "#fff1cf"; ctx.fill();
    }
    const here = data.regions[data.host.region], text = `${data.journey ? "On the way through" : "You are in"} ${here.name}, ${LAND_NAME[here.land]}, with ${data.host.soldiers} soldier${data.host.soldiers === 1 ? "" : "s"}${{ dry: "", mud: ". Mud on the roads", winter: ". Winter roads", snow: ". Snow on the roads" }[data.roads ?? "dry"]}`;
    if (note.textContent !== text) note.textContent = text;
    const time = (r: { seconds: number; hours: number }) => `${r.hours < 1 ? "under an hour" : r.hours < 36 ? `${Math.round(r.hours)} hour${Math.round(r.hours) === 1 ? "" : "s"}` : `${Math.round(r.hours / 2.4) / 10} days`} (${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, "0")})`;
    const plan = aim ? data.plan : undefined, parts: string[] = [];
    if (data.journey) parts.push(`Your host is bound for ${data.journey.name}: ${time(data.journey)} to go.`);
    if (plan) parts.push(plan.blocked ? `${plan.blocked}.` : `${aim!.name}: ${time(plan)} ${plan.ship ? `by ship to ${plan.ship} and on by land` : "on the road"}.`);
    const say = parts.join(" ") || "Choose a region, a town or a camp to travel to.";
    if (barText.textContent !== say) barText.textContent = say;
    look.hidden = !aim?.place;
    const v = data.camp;
    camp.hidden = !v || !!data.journey || (!v.here && !v.options.some((o) => !o.blocked) && !data.host.soldiers);
    const key = JSON.stringify(v);
    if (v && key !== campKey) {
      campKey = key;
      const h = v.here, name = { healer: "healer's tent", smithy: "smithy", lookout: "lookout", make: "camp" } as Record<string, string>;
      camp.replaceChildren(el("span", "wm-camp-text", h ? `${h.name}${h.parts.length ? ` with ${h.parts.map((q) => name[q]).join(", ")}` : ""}${h.worn ? `, ${h.worn}% fallen apart` : ""}.${h.work ? ` Your soldiers make the ${name[h.work.what]}: ${Math.floor(h.work.seconds / 60)}:${String(h.work.seconds % 60).padStart(2, "0")} to go.` : ""}` : "The host has no camp here."));
      const label = { make: "Make camp", healer: "Healer's tent", smithy: "Smithy", lookout: "Lookout", repair: "Repair" };
      for (const o of v.options) {
        const b = el("button", "", `${label[o.do]} (${o.cost} wood)`);
        b.type = "button"; b.disabled = !!o.blocked; b.title = o.blocked ?? `You have ${v.wood} wood`; b.dataset.camp = o.do;
        b.addEventListener("click", () => hooks.send({ type: "hostCamp", do: o.do }));
        camp.append(b);
      }
      if (h?.tent) {
        const { tx, ty } = h.tent, b = el("button", "", "Tend the wounded");
        b.type = "button"; b.dataset.camp = "tend"; b.title = "Treat the wounded in the healer's tent yourself (mini game)";
        b.addEventListener("click", () => { setOpen(false); openMiniGame(tx, ty); });
        camp.append(b);
      }
    }
    // Q4b.8 foraging where the host stands.
    const f = data.forage, out = f?.seconds !== undefined;
    forage.hidden = !f || !!data.journey || !!aim || (!out && !data.host.soldiers && !!f.blocked);
    if (f) {
      forage.disabled = !out && !!f.blocked;
      const offer = `Forage here ${f.hours} hours: about ${f.food} food, ${f.own ? "your own land" : f.town ? `angers ${f.town} (\u2212${f.anger})` : "nobody's land"}`;
      const words = out ? `Call the foragers back (${f.got} food so far, ${Math.floor(f.seconds! / 60)}:${String(f.seconds! % 60).padStart(2, "0")} left)` : f.blocked ? `Forage here: ${f.blocked.toLowerCase()}` : offer;
      if (forage.textContent !== words) forage.textContent = words;
    }
    go.hidden = !aim;
    go.disabled = !plan || !!plan.blocked;
    go.textContent = data.journey ? "Turn there" : "Set out";
    halt.hidden = !data.journey;
    const p = aim?.place;
    fight.hidden = !p || p.kind === "home" || p.kind === "caravan" || p.kind === "hostcamp" || (p.kind === "town" && p.tier !== "hostile") || (p.kind === "band" && p.faction === "human");
    fight.disabled = go.disabled;
  }

  // The place under the pointer, else the region.
  function under(e: PointerEvent): { place?: MapPlace; region?: CampaignRegion; tx: number; ty: number } | null {
    if (!data) return null;
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, tx = Math.floor((x - box.x) / box.k), ty = Math.floor((y - box.y) / box.k);
    if (tx < 0 || ty < 0 || tx >= data.width || ty >= data.height) return null;
    let place: MapPlace | undefined, near = 13;
    for (const p of data.places) { const q = at(p.x, p.y), d = Math.hypot(q.x - x, q.y - y); if (d < near) { near = d; place = p; } }
    return { place, region: data.regions[regionIndexAt(data.width, data.height, tx, ty)], tx, ty };
  }
  function describe(place: MapPlace | undefined, r: CampaignRegion): string {
    if (place?.kind === "caravan") return `${place.name}: ${Math.floor(place.seconds! / 60)}:${String(place.seconds! % 60).padStart(2, "0")} to go, ${place.risk! < 10 ? "a quiet road" : `about ${place.risk}% chance of a raid`}`;
    if (place?.kind === "hostcamp") return `${place.name}: your camp${place.worn ? `, ${place.worn}% fallen apart` : ""}`;
    if (place?.kind === "band") return `${place.name}, about ${place.count} strong, on the march`;
    if (place) return `${place.name}: ${place.kind === "home" ? "your town" : place.kind === "town" ? `town, ${place.tier}` : `${place.faction === "orc" ? "orc" : "bandit"} camp`}`;
    const n = (k: MapPlace["kind"]) => data!.places.filter((p) => p.kind === k && regionIndexAt(data!.width, data!.height, p.x, p.y) === r.id).length;
    const known = [[n("home"), "of your towns"], [n("town"), "towns"], [n("camp"), "camps"]].filter(([c]) => c).map(([c, t]) => (c === 1 && t !== "of your towns" ? `1 ${String(t).slice(0, -1)}` : `${c} ${t}`));
    return `${r.name}: ${LAND_NAME[r.land]}. ${known.length ? `Known here: ${known.join(", ")}` : "Nothing known here yet"}`;
  }
  canvas.addEventListener("pointermove", (e) => {
    const u = under(e), id = u?.region?.id ?? -1;
    tip.hidden = !u?.region;
    if (u?.region) {
      tip.textContent = describe(u.place, u.region);
      const r = stage.getBoundingClientRect();
      tip.style.left = `${Math.min(r.width - 250, e.clientX - r.left + 14)}px`;
      tip.style.top = `${Math.min(r.height - 50, e.clientY - r.top + 16)}px`;
    }
    if (id !== hover) { hover = id; draw(); }
  });
  canvas.addEventListener("pointerleave", () => { hover = -1; tip.hidden = true; draw(); });
  canvas.addEventListener("click", (e) => {
    const u = under(e as PointerEvent);
    if (!u?.region) return;
    aim = u.place ? { to: { x: u.place.x, y: u.place.y }, region: u.region.id, name: u.place.name, place: u.place } : { to: u.region.id, region: u.region.id, name: u.region.name };
    if (data) data.plan = undefined;
    ask();
    draw();
  });
  const ask = () => hooks.send({ type: "worldMap", ...(aim ? { to: aim.to } : {}) });
  look.addEventListener("click", () => { const p = aim?.place; if (p) { setOpen(false); hooks.show(p.x, p.y); } });
  go.addEventListener("click", () => { if (aim) hooks.send({ type: "hostTravel", to: aim.to }); aim = null; });
  fight.addEventListener("click", () => { if (aim?.place) hooks.send({ type: "hostTravel", to: aim.to, attack: aim.place.id }); aim = null; });
  forage.addEventListener("click", () => { hooks.send({ type: "hostForage", on: data?.forage?.seconds === undefined }); });
  halt.addEventListener("click", () => { hooks.send({ type: "hostTravel", to: null }); });
  function setOpen(open: boolean) {
    root.hidden = !open;
    hooks.changed(open);
    aim = null;
    clearInterval(timer);
    if (!open) return;
    ask();
    timer = window.setInterval(ask, 1000);
    draw();
  }
  close.addEventListener("click", () => setOpen(false));
  // Capture: only the map closes (main.ts leaves the strategy view alone while it is open).
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !root.hidden) { e.stopImmediatePropagation(); setOpen(false); } }, true);
  window.addEventListener("resize", draw);
  return {
    toggle: () => setOpen(root.hidden),
    get open() { return !root.hidden; },
    onMessage(d: WorldMapSnapshot) {
      const met = !root.hidden && !!data && !data.host.battle && !!d.host.battle;
      data = d;
      draw();
      // Q4b.3: a battle has begun: down to the ground.
      if (met) { setOpen(false); hooks.battle(); }
    },
  };
}
