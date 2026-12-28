// Q4c.3 boats near the player (snapshot `boats`): solid hulls in 16 headings, gliding between snapshots, a hull bar once
// damaged, and the E prompt beside one the hero can take or leave. The sheets are drawn by
// art-sources/boats-raised-2026-12-27/render.mjs: hull, masts and sails apart, so that a mast can stand before the helmsman.
import { keyName } from "../keymap";
import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture, type Application } from "pixi.js";
import { BOATS, type BoatKind } from "@colony/shared/boats";
import type { ServerMessage } from "@colony/shared/protocol";
import { boatFrame, boatLook, FIGHT_DECK, gangplanks, LOOKS, PLANE, type BoatLook } from "./boatLooks";

type BoatRowPx = NonNullable<Extract<ServerMessage, { type: "snapshot" }>["boats"]>[number];
interface Drawn { look: BoatLook; hull: Sprite; mast: Sprite; sail: Sprite; wake: Sprite; water: Container; planks: Sprite[]; flames: Sprite[]; bar: Graphics;
  x: number; y: number; dir: number; row: BoatRowPx; barOf: number; pace: number; lastX: number; lastY: number; sinking: number }
// The sprites are drawn at 48 px a tile, a little larger than the world's 32.
const SCALE = 0.72, PROMPT_PX = 130;
// Px a second from which a boat shows as moving; ms a picture lasts; how much of the sail and the mast before the hero shows; ms to go down and fade.
const MOVING = 12, ROW_MS = 130, SAIL_MS = 190, WAKE_MS = 150, SAIL_BEFORE_HERO = 0.35, MAST_BEFORE_HERO = 0.5, SINK_MS = 2400, FADE_MS = 500;

export function createBoats(deps: {
  app: Application;
  // The layer the water is drawn in (at depth -1; whatever stands on land is at 0 or more), and one above the world.
  water: Container; layer: Container;
  // The hero as drawn now, whether it has a helm, and its clan.
  hero: () => { x: number; y: number; afloat: boolean; clan: number } | null;
  // A storm is blowing: moored boats pitch.
  storm: () => boolean;
}) {
  const drawn = new Map<string, Drawn>(), wakes = new Container(), hulls = new Container(), before = new Container(), box = new Container();
  wakes.zIndex = -0.6; hulls.zIndex = -0.5; hulls.sortableChildren = before.sortableChildren = true;
  deps.water.addChild(wakes, hulls);
  // Masts and sails before the helmsman, and over them the bars and the prompt.
  deps.layer.addChild(before, box);
  // A look's sheets are fetched when it is first seen, its frames cut when first drawn.
  const sheets = new Map<string, Texture | null>(), cut = new Map<string, Texture>();
  function picture(sheet: string, frame?: [number, number, number, number]): Texture | undefined {
    const whole = sheets.get(sheet);
    if (whole === undefined) { sheets.set(sheet, null); void Assets.load(`/sprites/${sheet === "fire" ? "sea" : "boats/raised"}/${sheet}.png`).then((t: Texture) => sheets.set(sheet, t)).catch(() => {}); }
    if (!whole || !frame) return whole ?? undefined;
    const key = sheet + frame[0] + "," + frame[1];
    let t = cut.get(key);
    if (!t) cut.set(key, t = new Texture({ source: whole.source, frame: new Rectangle(...frame) }));
    return t;
  }
  function show(s: Sprite, t: Texture | undefined, ax: number, ay: number, x: number, y: number) {
    s.visible = !!t;
    if (!t) return;
    if (s.texture !== t) { s.texture = t; s.anchor.set(ax, ay); }
    s.position.set(x, y);
  }
  const part = (parent: Container) => { const s = new Sprite(); s.scale.set(SCALE); s.visible = false; parent.addChild(s); return s; };
  const prompt = new Text({ text: "", style: { fontSize: 13, fill: 0xffefcb, stroke: { color: 0x302019, width: 3 } } });
  prompt.anchor.set(0.5, 1);
  prompt.visible = false;
  box.addChild(prompt);

  function remove(key: string, d: Drawn) {
    for (const s of [d.hull, d.mast, d.sail, ...d.planks, ...d.flames]) s.destroy();
    d.water.destroy({ children: true }); d.bar.destroy({ children: true });
    drawn.delete(key);
  }
  function sync(rows: BoatRowPx[] | undefined) {
    if (!rows) return;
    // All the hulls at the first boat, so that a prize or a ship in sight is never a wake alone.
    if (rows.length && !sheets.size) for (const look of Object.keys(LOOKS)) { picture(`${look}-hull`); picture(`${look}-fight`); }
    const seen = new Set<string>();
    for (const row of rows) {
      const key = `${row[6]}:${row[0]}`;
      seen.add(key);
      const d = drawn.get(key);
      if (d) { d.row = row; continue; }
      const bar = new Graphics(), water = new Container(), wake = part(water);
      water.scale.y = PLANE; wake.alpha = 0;
      wakes.addChild(water);
      // Pirates (clan -1) sail under a red name.
      if (row[6] < 0) { const name = new Text({ text: "Pirates", style: { fontSize: 13, fill: 0xf0a090, stroke: { color: 0x302019, width: 3 } } }); name.anchor.set(0.5, 1); name.position.set(0, -4); bar.addChild(name); }
      box.addChildAt(bar, 0);
      drawn.set(key, { look: boatLook(row[0], row[1], row[6]), hull: part(hulls), mast: part(hulls), sail: part(hulls), wake, water, planks: [], flames: [], bar, x: row[2], y: row[3], dir: row[4], row, barOf: 1, pace: 0, lastX: row[2], lastY: row[3], sinking: 0 });
    }
    for (const [key, d] of drawn) if (!seen.has(key)) remove(key, d);
  }

  let clock = 0;
  // Flames along the deck, more and taller the further it burns, and smoke over them.
  const burn = (d: Drawn, deck: number, fire: number) => {
    const [l, h] = FIGHT_DECK[d.row[1] as BoatKind], n = fire > 0 ? Math.ceil(fire * (4 + l * h * 0.8)) : 0;
    while (d.flames.length < n * 2) d.flames.push(part(hulls), part(before));
    for (let i = 0; i < d.flames.length; i += 2) {
      const [flame, smoke] = [d.flames[i], d.flames[i + 1]], k = i / 2;
      if (k >= n) { flame.visible = smoke.visible = false; continue; }
      // (Golden steps spread them over the deck without a pattern.)
      const x = d.x + (((k * 0.618 + 0.3) % 1) - 0.5) * l * 30, y = d.y + (((k * 0.382 + 0.2) % 1) - 0.5) * h * 28 - deck * 0.3, t = (clock / 1500 + k * 0.37) % 1;
      show(flame, picture("fire", [((Math.floor(clock / 95) + k * 3) % 8) * 40, 0, 40, 56]), 0.5, 0.95, x, y);
      flame.scale.set(0.55 + fire * 0.55 + (k % 3) * 0.1); flame.zIndex = d.y + 0.25 + y / 1e5;
      show(smoke, picture("fire", [(k % 4) * 40, 56, 40, 56]), 0.5, 0.5, x + t * 16, y - 26 - t * 46);
      smoke.scale.set(0.6 + t * 1.1); smoke.alpha = Math.sin(t * Math.PI) * 0.6;
    }
  };
  function draw(d: Drawn, mine: boolean, ms: number) {
    const look = LOOKS[d.look], [w, h, ox, oy] = look.cell, state = d.row[7], pace = Math.hypot(d.x - d.lastX, d.y - d.lastY) / Math.max(1, ms) * 1000;
    // (A jump, or the first picture, is no movement.)
    d.pace += ((pace < 600 ? pace : 0) - d.pace) * Math.min(1, ms / 250);
    d.lastX = d.x; d.lastY = d.y;
    const f = ((Math.round(d.dir / (Math.PI / 8)) % 16) + 16) % 16, moving = d.pace > MOVING, y = d.y + look.deck * SCALE + (mine || state >= 2 ? 0 : deps.storm() ? Math.sin(clock / 380 + d.row[2]) * 3 : Math.sin(clock / 620 + d.row[2]) * 0.8);
    const cell = (sheet: string, i: number, cols: number) => picture(`${d.look}-${sheet}`, boatFrame(look.cell, i, cols));
    d.hull.zIndex = d.y; d.hull.alpha = 1;
    d.mast.visible = d.sail.visible = false;
    d.wake.alpha += ((moving && state < 2 ? Math.min(1, d.pace / 90) : 0) - d.wake.alpha) * Math.min(1, ms / 300);
    if (state === 3) {
      d.sinking += ms;
      show(d.hull, cell("sink", Math.min(5, Math.floor(d.sinking / SINK_MS * 6)) * 8 + (Math.round(d.dir / (Math.PI / 4)) % 8 + 8) % 8, 8), ox / w, oy / h, d.x, y);
      d.hull.alpha = Math.max(0, Math.min(1, 1 - (d.sinking - SINK_MS) / FADE_MS));
    } else if (state === 2 || state === 4) {
      const [fw, fh, fx, fy] = look.fight;
      show(d.hull, picture(`${d.look}-fight`), fx / fw, fy / fh, d.x, y);
    } else {
      const row = d.look === "rowboat" && moving ? cell("row", Math.floor(clock / ROW_MS) % 6 * 16 + f, 16) : undefined;
      show(d.hull, row ?? cell("hull", f, 8), ox / w, oy / h, d.x, y);
      if (look.sails) {
        // Heading towards the viewer the mast stands before the helmsman, else behind; the hero's own is seen through there.
        const front = f > 0 && f < 8, at = front ? before : hulls;
        if (d.mast.parent !== at) at.addChild(d.mast, d.sail);
        show(d.mast, cell("mast", f, 8), ox / w, oy / h, d.x, y);
        show(d.sail, state ? cell("sail", Math.floor(clock / SAIL_MS) % 4 * 16 + f, 16) : cell("rolled", f, 8), ox / w, oy / h, d.x, y);
        d.mast.zIndex = d.y + 0.1; d.sail.zIndex = d.y + 0.2;
        const ease = Math.min(1, ms / 200);
        d.sail.alpha += ((mine && front ? SAIL_BEFORE_HERO : 1) - d.sail.alpha) * ease;
        d.mast.alpha += ((mine && front ? MAST_BEFORE_HERO : 1) - d.mast.alpha) * ease;
      }
    }
    d.water.position.set(d.x, y);
    if (d.wake.alpha > 0.02) {
      const sheet = `${look.wake}-wake`, whole = picture(sheet);
      show(d.wake, whole && picture(sheet, [0, Math.floor(clock / WAKE_MS) % 4 * whole.height / 4, whole.width, whole.height / 4]), 1 - 1.14 / 1.9 / 2, 0.5, 0, 0);
      d.wake.rotation = f * Math.PI / 8;
    } else d.wake.visible = false;
    burn(d, look.deck, state === 3 ? 0 : d.row[8] ?? 0);
    d.bar.visible = state !== 3;
    d.bar.position.set(d.x, d.y - 34);
  }

  deps.app.ticker.add(() => {
    if (!drawn.size) { prompt.visible = false; return; }
    const hero = deps.hero(), ms = deps.app.ticker.deltaMS, k = Math.min(1, ms / 90);
    clock += ms;
    let near: Drawn | undefined, best = PROMPT_PX, mine: Drawn | undefined;
    for (const d of drawn.values()) {
      const [, , x, y, dir, hull, clan, state] = d.row, gap = hero ? Math.hypot(x - hero.x, y - hero.y) : Infinity;
      if (hero && hero.clan === clan && state !== 3 && gap < best) { best = gap; near = d; }
      if (Math.hypot(x - d.x, y - d.y) > 200) { d.x = d.lastX = x; d.y = d.lastY = y; } else { d.x += (x - d.x) * k; d.y += (y - d.y) * k; }
      d.dir += Math.atan2(Math.sin(dir - d.dir), Math.cos(dir - d.dir)) * k;
      if (hull !== d.barOf) {
        d.barOf = hull;
        d.bar.clear();
        if (hull < 1) d.bar.rect(-20, 0, 40, 5).fill(0x241a16).rect(-19, 1, 38 * hull, 3).fill(hull > 0.5 ? 0x7fae58 : 0xc2673a);
      }
    }
    // The hero's own boat goes with the hero as drawn (predicted), so that the two never part. (Grappled, it lies still.)
    if (hero?.afloat && near && near.row[7] !== 2 && near.row[7] !== 4) { mine = near; mine.x = hero.x; mine.y = hero.y; }
    for (const d of drawn.values()) draw(d, d === mine, ms);
    // Boarding planks over the rails where two grappled hulls meet.
    const spots = gangplanks([...drawn.values()].filter((d) => d.row[7] === 2).map((d) => ({ of: d, kind: d.row[1] as BoatKind, x: d.x, y: d.y })));
    for (const d of drawn.values()) {
      const at = spots.get(d) ?? [];
      while (d.planks.length < at.length) d.planks.push(part(hulls));
      d.planks.forEach((s, i) => { if (at[i]) { show(s, picture("plank"), 0.5, 0.5, at[i][0], at[i][1]); s.zIndex = d.y + 0.3; } else s.visible = false; });
    }
    prompt.visible = !!near;
    if (near) {
      prompt.text = near.row[7] === 2 ? `${keyName("E")}  Loose fire arrows at their ship` : mine ? `${keyName("E")}  Step ashore` : near.row[7] ? "" : `${keyName("E")}  Take the helm: ${BOATS[near.row[1]].label.toLowerCase()}`;
      prompt.position.set(near.x, near.y - 40);
    }
  });
  return { sync, count: () => drawn.size };
}
