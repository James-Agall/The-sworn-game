import type { Texture } from "pixi.js";

const names = ["knight","knightT1","knightT2","knightT3","spearman","pikeman","archer","militia","bishop","cavalry","goblin","goblinCrossbow","goblinRider","bandit","banditClubman","banditArcher","orc","armoredOrc","troll","ogre","skeleton","darkShaman","giantSpider","wolf","lumberjack","farmer","farmhand","ironMiner","rockMiner","builder","hunter","forager","artisan","townGuard","townArcher","townKnight","townFarmer","townMiner","townPriest","townHerald"];
const urls = (name: string) => Array.from({ length: 4 }, (_, i) => "/sprites/" + name + "Idle" + i + ".png");
export const idleUrls = names.flatMap(urls);
const rows = new Map<string, Texture[]>();
export function loadIdles(textures: Record<string, Texture>) {
  rows.clear();
  for (const name of names) {
    const row = urls(name).map(url => textures[url]);
    if (row.every(Boolean)) rows.set(name, row);
  }
}
export function idlePose(name: string, id: string | number, now = performance.now()) {
  const row = rows.get(name);
  if (!row) return;
  let phase = 0;
  const key = String(id);
  for (let i=0; i<key.length; i++) phase = (phase*31 + key.charCodeAt(i)) & 1023;
  return row[Math.floor((now + phase*97)/250) % row.length];
}
