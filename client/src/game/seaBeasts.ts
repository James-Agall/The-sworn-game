// Sharks and the sea serpent near the player (snapshot `beasts`; server/src/seaBeasts.ts). Their hp bars are the mobs' own
// (unitSprites.ts). The sheets are drawn by art-sources/sea-beasts-2026-12-28/render.mjs.
import { Assets, Container, Rectangle, Sprite, Texture, type Application } from "pixi.js";
import type { ServerMessage } from "@colony/shared/protocol";
import { PLANE } from "./boatLooks";

type Row = NonNullable<Extract<ServerMessage, { type: "snapshot" }>["beasts"]>[number];
interface Drawn { row: Row; sprite: Sprite; shade: Container; x: number; y: number; dir: number; state: number; since: number; risen: boolean; fade: number; rise: number }
const SHARK = 0.8, SERPENT = 0.85, SHADOW = 1.15;
// Frames of the serpent's sheet: 0-3 rising (back again: diving), 4-9 swaying, 10-13 the blow, at these ms after it began.
const RISE_MS = 130, SWAY_MS = 210, BLOW: [number, number][] = [[0, 10], [430, 11], [560, 12], [800, 13]], GONE_MS = 700;

export function createSeaBeasts(deps: { app: Application; water: Container; layer: Container }) {
  const drawn = new Map<string, Drawn>(), under = new Container(), over = new Container();
  under.zIndex = -0.55; deps.water.addChild(under); deps.layer.addChildAt(over, 0);
  const sheets = new Map<string, Texture | null>(), cut = new Map<string, Texture>();
  function frame(sheet: string, w: number, h: number, i: number, cols: number): Texture | undefined {
    const whole = sheets.get(sheet), key = sheet + i;
    if (whole === undefined) { sheets.set(sheet, null); void Assets.load(`/sprites/sea/${sheet}.png`).then((t: Texture) => sheets.set(sheet, t)).catch(() => {}); }
    if (!whole) return undefined;
    let t = cut.get(key);
    if (!t) cut.set(key, t = new Texture({ source: whole.source, frame: new Rectangle((i % cols) * w, Math.floor(i / cols) * h, w, h) }));
    return t;
  }
  function sync(rows: Row[] | undefined) {
    if (!rows) return;
    const seen = new Set<string>();
    for (const row of rows) {
      seen.add(row[0]);
      const d = drawn.get(row[0]);
      if (d) { d.row = row; continue; }
      const sprite = new Sprite(), shade = new Container();
      under.addChild(shade); shade.addChild(sprite);
      drawn.set(row[0], { row, sprite, shade, x: row[2], y: row[3], dir: row[4], state: row[5], since: 0, risen: false, fade: 0, rise: 0 });
      // Its picture above the water is wanted the moment it rises.
      if (row[1] === "seaSerpent") frame("serpent", 300, 264, 0, 7);
    }
    for (const [id, d] of drawn) if (!seen.has(id)) { d.sprite.destroy(); d.shade.destroy(); drawn.delete(id); }
  }
  let clock = 0;
  function draw(d: Drawn, ms: number) {
    const [, kind, x, y, dir, state] = d.row, k = Math.min(1, ms / 90);
    if (state !== d.state) { d.state = state; d.since = 0; } else d.since += ms;
    if (Math.hypot(x - d.x, y - d.y) > 200) { d.x = x; d.y = y; } else { d.x += (x - d.x) * k; d.y += (y - d.y) * k; }
    const set = (t: Texture | undefined, ax: number, ay: number) => { d.sprite.visible = !!t; if (t && d.sprite.texture !== t) { d.sprite.texture = t; d.sprite.anchor.set(ax, ay); } };
    d.fade += ((state === 3 && !d.risen ? 0 : 1) - d.fade) * Math.min(1, ms / 400);
    if (kind === "shark" || !(state === 1 || state === 2 || d.risen)) {
      d.dir += Math.atan2(Math.sin(dir - d.dir), Math.cos(dir - d.dir)) * k;
      if (kind === "shark") {
        const f = ((Math.round(d.dir / (Math.PI / 8)) % 16) + 16) % 16, row = state === 1 ? 4 + Math.min(2, Math.floor(d.since / 170)) : Math.floor(clock / 170) % 4;
        set(frame("shark", 100, 92, row * 16 + f, 16), 0.5, 50 / 92);
        d.sprite.scale.set(SHARK);
      } else {
        set(frame("serpentShadow", 190, 70, Math.floor(clock / 160) % 6, 1), 0.6, 0.5);
        d.sprite.scale.set(SHADOW); d.sprite.rotation = d.dir; d.shade.scale.y = PLANE;
      }
      d.shade.position.set(d.x, d.y); d.sprite.alpha = d.fade;
      return;
    }
    // Out of the water: in front of the deck's people, as its head comes down among them.
    if (!d.risen) { d.risen = true; d.since = 0; d.dir = 0; d.sprite.rotation = 0; d.sprite.scale.set(SERPENT); d.sprite.alpha = 1; d.shade.scale.y = 1; over.addChild(d.shade); }
    d.rise += ms;
    const i = state === 3 ? 3 - Math.floor(d.since / RISE_MS) : state === 1 ? BLOW.reduce((n, [at, f]) => (d.since >= at ? f : n), 10) : d.rise < 4 * RISE_MS ? Math.floor(d.rise / RISE_MS) : 4 + (Math.floor(clock / SWAY_MS) % 6);
    if (i < 0) { d.sprite.visible = false; return; }
    set(frame("serpent", 300, 264, i, 7), 0.5, 172 / 264);
    // It leans to the side it strikes at.
    d.dir += (dir * 62 - d.dir) * Math.min(1, ms / 260);
    d.shade.position.set(d.x + d.dir, d.y - 12);
    if (state === 3) d.sprite.alpha = Math.max(0, Math.min(1, (GONE_MS - d.since) / 200));
  }
  deps.app.ticker.add(() => { const ms = deps.app.ticker.deltaMS; clock += ms; for (const d of drawn.values()) draw(d, ms); });
  return { sync };
}
