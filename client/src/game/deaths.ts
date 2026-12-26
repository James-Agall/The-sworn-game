import { Container, Sprite, type Texture } from "pixi.js";

const enemies = [
  "townGuard", "townArcher", "townKnight", "townFarmer", "townMiner", "townPriest", "townHerald", "deer", "boar", "rabbit", "pheasant",
  "knight", "spearman", "pikeman", "archer", "militia", "bishop", "cavalry", "lumberjack", "farmer", "farmhand", "ironMiner", "rockMiner", "builder", "hunter", "forager", "artisan",
  "goblin", "goblinCrossbow", "bandit", "banditClubman", "banditArcher", "orc",
  "armoredOrc", "darkShaman", "troll", "ogre", "ogreWarlord", "skeleton",
  "summonedSkeleton", "creatures-complete/skeletonMiner", "giantSpider",
  "creatures-complete/caveSpider", "creatures-complete/caveBat", "halfLatch",
  "wolf", "goblinRider", "goblinRiderVet",
];
const paths = new Map(enemies.map(name => [name.split("/").pop()!, Array.from(
  {length: name.startsWith("goblinRider") ? 3 : 4}, (_, i) => "/sprites/" + name + "Death" + i + ".png"
)]));
export const deathUrls = Array.from(paths.values()).flat();
const clips = new Map<string, Texture[]>();
export function loadDeaths(textures: Record<string, Texture>) {
  clips.clear();
  for (const [name, urls] of paths) {
    const row = urls.map(url => textures[url]);
    if (row.every(Boolean)) clips.set(name, row);
  }
}

const STEP = 145, HOLD = 4000, FADE = 750, LIMIT = 48;
// Each scene owns a small pool. A hidden or rebuilt interior must not retain its old bodies.
export function deathLayer() {
  const bodies: { sprite: Sprite; row: Texture[]; start: number }[] = [];
  function drop(i: number) {
    const [item] = bodies.splice(i, 1);
    if (!item.sprite.destroyed) item.sprite.destroy();
  }
  function play(name: string, parent: Container, x: number, ground: number, scale: number, left: boolean) {
    const row = clips.get(name);
    if (!row) return false;
    if (bodies.length >= LIMIT) drop(0);
    const sprite = new Sprite(row[0]);
    sprite.anchor.set(.5, 1);
    sprite.position.set(x, ground);
    sprite.scale.set(left ? -scale : scale, scale);
    parent.addChild(sprite);
    bodies.push({sprite, row, start: performance.now()});
    return true;
  }
  function tick(now: number) {
    for (let i=bodies.length-1; i>=0; i--) {
      const {sprite, row, start} = bodies[i];
      const ms = Math.max(0, now-start), fade = ms - (row.length-1)*STEP - HOLD;
      if (sprite.destroyed || fade >= FADE) { drop(i); continue; }
      sprite.texture = row[Math.min(row.length-1, Math.floor(ms/STEP))];
      if (fade > 0) sprite.alpha = 1 - fade/FADE;
    }
  }
  function clear() { while (bodies.length) drop(bodies.length-1); }
  return {play, tick, clear};
}
