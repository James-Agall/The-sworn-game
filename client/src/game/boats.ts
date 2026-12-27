// Q4c.3 boats near the player (snapshot `boats`): the hulls seen from above, turned to their heading and gliding between
// snapshots, a hull bar once damaged, and the E prompt beside one the hero can take or leave.
import { keyName } from "../keymap";
import { Assets, Container, Graphics, Sprite, Text, type Application, type Texture } from "pixi.js";
import { BOATS, BOAT_KINDS, type BoatKind } from "@colony/shared/boats";
import type { ServerMessage } from "@colony/shared/protocol";

type BoatRowPx = NonNullable<Extract<ServerMessage, { type: "snapshot" }>["boats"]>[number];
interface Drawn { sprite: Sprite; bar: Graphics; x: number; y: number; dir: number; row: BoatRowPx; barOf: number }
// The sprites are drawn at 48 px a tile, a little larger than the world's 32.
const SCALE = 0.72, PROMPT_PX = 130;

export function createBoats(deps: {
  app: Application;
  // The layer the water is drawn in (at depth -1; whatever stands on land is at 0 or more), and one above the world.
  water: Container; layer: Container;
  // The hero as drawn now, whether it has a helm, and its clan.
  hero: () => { x: number; y: number; afloat: boolean; clan: number } | null;
}) {
  const drawn = new Map<string, Drawn>(), textures = new Map<BoatKind, Texture>(), box = new Container();
  deps.layer.addChild(box);
  const hulls = new Container();
  hulls.zIndex = -0.5;
  deps.water.addChild(hulls);
  let pirates: Texture | undefined;
  void Assets.load("/sprites/boats/pirateShip.png").then((t: Texture) => { pirates = t; for (const d of drawn.values()) if (d.row[6] < 0) { d.sprite.texture = t; d.sprite.tint = 0xffffff; } }).catch(() => {});
  for (const kind of BOAT_KINDS) void Assets.load(`/sprites/boats/${kind}.png`).then((t: Texture) => {
    textures.set(kind, t);
    for (const d of drawn.values()) if (d.row[1] === kind && !(pirates && d.row[6] < 0)) d.sprite.texture = t;
  }).catch(() => {});
  const prompt = new Text({ text: "", style: { fontSize: 13, fill: 0xffefcb, stroke: { color: 0x302019, width: 3 } } });
  prompt.anchor.set(0.5, 1);
  prompt.visible = false;
  box.addChild(prompt);

  function sync(rows: BoatRowPx[] | undefined) {
    if (!rows) return;
    const seen = new Set<string>();
    for (const row of rows) {
      const key = `${row[6]}:${row[0]}`;
      seen.add(key);
      let d = drawn.get(key);
      if (!d) {
        const sprite = new Sprite(textures.get(row[1])), bar = new Graphics();
        sprite.anchor.set(0.5);
        sprite.scale.set(SCALE);
        // Pirates (clan -1): their own dark ship (tinted until it has loaded) under a red name.
        if (row[6] < 0) { if (pirates) sprite.texture = pirates; else sprite.tint = 0x9a7a78; const name = new Text({ text: "Pirates", style: { fontSize: 13, fill: 0xf0a090, stroke: { color: 0x302019, width: 3 } } }); name.anchor.set(0.5, 1); name.position.set(0, -4); bar.addChild(name); }
        hulls.addChild(sprite);
        box.addChild(bar);
        drawn.set(key, d = { sprite, bar, x: row[2], y: row[3], dir: row[4], row, barOf: 1 });
      }
      d.row = row;
    }
    for (const [key, d] of drawn) if (!seen.has(key)) { d.sprite.destroy(); d.bar.destroy({ children: true }); drawn.delete(key); }
  }

  deps.app.ticker.add(() => {
    if (!drawn.size) { prompt.visible = false; return; }
    const hero = deps.hero(), k = Math.min(1, deps.app.ticker.deltaMS / 90);
    let near: Drawn | undefined, best = PROMPT_PX, mine: Drawn | undefined;
    for (const d of drawn.values()) {
      const [, , x, y, dir, hull, clan] = d.row, gap = hero ? Math.hypot(x - hero.x, y - hero.y) : Infinity;
      if (hero && hero.clan === clan && gap < best) { best = gap; near = d; }
      if (Math.hypot(x - d.x, y - d.y) > 200) { d.x = x; d.y = y; } else { d.x += (x - d.x) * k; d.y += (y - d.y) * k; }
      d.dir += Math.atan2(Math.sin(dir - d.dir), Math.cos(dir - d.dir)) * k;
      if (hull !== d.barOf) {
        d.barOf = hull;
        d.bar.clear();
        if (hull < 1) d.bar.rect(-20, 0, 40, 5).fill(0x241a16).rect(-19, 1, 38 * hull, 3).fill(hull > 0.5 ? 0x7fae58 : 0xc2673a);
      }
    }
    // The hero's own boat goes with the hero as drawn (predicted), so that the two never part.
    if (hero?.afloat && near) { mine = near; mine.x = hero.x; mine.y = hero.y; }
    for (const d of drawn.values()) {
      d.sprite.position.set(d.x, d.y);
      d.sprite.rotation = d.dir;
      d.bar.position.set(d.x, d.y - 34);
    }
    prompt.visible = !!near;
    if (near) {
      prompt.text = mine ? `${keyName("E")}  Step ashore` : near.row[7] ? "" : `${keyName("E")}  Take the helm: ${BOATS[near.row[1]].label.toLowerCase()}`;
      prompt.position.set(near.x, near.y - 40);
    }
  });
  return { sync, count: () => drawn.size };
}
