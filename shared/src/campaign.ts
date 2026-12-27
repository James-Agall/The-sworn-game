// Q4b.1 the world map: the world stays one map of tiles; campaign mode sees it as regions of CAMPAIGN_REGION_TILES a side
// (64 on a Colossal world, 16 on a Vast one), each with a name and the kind of land it mostly is. Worked out from the
// land itself (server/src/worldMap.ts), never saved: every world has them, old ones too.
export const CAMPAIGN_WORLD_SIZE = 2048;
export const CAMPAIGN_REGION_TILES = 256;
// The map's drawing cell, in tiles, and what a cell mostly is (one letter each in WorldMapSnapshot.land).
export const MAP_CELL_TILES = 32;
export type Land = "plains" | "forest" | "hills" | "marsh" | "lake" | "sea";
export const LAND_CODE: Record<Land, string> = { plains: "p", forest: "f", hills: "h", marsh: "m", lake: "l", sea: "s" };
export const LANDS = Object.keys(LAND_CODE) as Land[];
export const landOfCode = (c: string): Land => LANDS.find((l) => LAND_CODE[l] === c) ?? "plains";

// Tile bounds, the end tile included.
export interface CampaignRegion { id: number; col: number; row: number; x0: number; y0: number; x1: number; y1: number; name: string; land: Land }
export interface MapPlace {
  id: string;
  kind: "home" | "town" | "camp" | "band" | "caravan" | "hostcamp";
  name: string;
  x: number;
  y: number;
  // A supply caravan of yours: seconds to go, and the chance (percent) of a raid on its way.
  seconds?: number;
  risk?: number;
  // A temporary camp of yours: how far it has fallen apart, percent.
  worn?: number;
  // A town: how it stands with you; a camp or a band on the march: its folk, and a band's number.
  count?: number;
  tier?: string;
  faction?: string;
}
// Q4b.2: a way over the map, in tiles, and the time left on it: real seconds at normal speed, and game hours.
export interface HostRoute { region: number; name: string; path: [number, number][]; seconds: number; hours: number;
  // Q4c.6 the port it sails to, when it goes by ship.
  ship?: string }
// Q4b.9 the temporary camp the host is in, and what can be made (wood; `blocked`: why not now).
type CampWork = "make" | "healer" | "smithy" | "lookout";
export interface HostCampView {
  wood: number;
  options: { do: CampWork | "repair"; cost: number; blocked?: string }[];
  // tent: the healer's tent within reach, where the hero can tend the wounded (Q7b.33).
  here?: { tent?: { tx: number; ty: number }; name: string; worn: number; parts: string[]; work?: { what: CampWork; seconds: number } };
}
export interface WorldMapSnapshot {
  camp?: HostCampView;
  // Q4b.11 what the roads are like.
  roads?: "dry" | "mud" | "winter" | "snow";
  width: number;
  height: number;
  columns: number;
  rows: number;
  // Drawing cells, row by row.
  cellColumns: number;
  land: string;
  regions: CampaignRegion[];
  places: MapPlace[];
  // The hero and those with them.
  // `battle`: a battle has just begun here (Q4b.3).
  host: { x: number; y: number; region: number; soldiers: number; battle?: boolean };
  // Q4b.8 foraging where the host stands: what a full go would bring, the town it angers and by how much; `seconds` left
  // and `got` so far while they are out; `blocked`: why not now.
  forage?: { food: number; hours: number; anger: number; town?: string; own?: boolean; seconds?: number; got?: number; blocked?: string };
  // The journey under way, and the way asked for (`blocked`: why the host can't take it now).
  journey?: HostRoute;
  plan?: HostRoute & { blocked?: string };
}

export function regionGrid(width: number, height: number) {
  return { columns: Math.max(1, Math.round(width / CAMPAIGN_REGION_TILES)), rows: Math.max(1, Math.round(height / CAMPAIGN_REGION_TILES)) };
}
export function regionIndexAt(width: number, height: number, tx: number, ty: number): number {
  const { columns, rows } = regionGrid(width, height);
  const c = Math.max(0, Math.min(columns - 1, Math.floor((tx * columns) / width))), r = Math.max(0, Math.min(rows - 1, Math.floor((ty * rows) / height)));
  return r * columns + c;
}

const FIRST = ["Alder", "Amber", "Ash", "Black", "Bracken", "Cold", "Crow", "Dun", "Elder", "Fair", "Fallow", "Fern", "Grey", "Hart", "Hollow", "Iron", "Kestrel", "Lark", "Long", "Mist", "Moon", "Oak", "Old", "Raven", "Red", "Rook", "Rowan", "Silver", "Stone", "Thorn", "White", "Wolf"];
const LAST: Record<Land, string[]> = {
  plains: ["vale", "field", "mead", "dale"], forest: ["wood", "holt", "weald", "shaw"], hills: ["fell", "moor", "down", "tor"],
  marsh: ["fen", "mire", "marsh", "carr"], lake: ["mere", "water"], sea: ["sound", "bay"],
};
// A name for every region of a world, none twice: `seed` is the world's own.
export function regionNames(lands: Land[], seed: number): string[] {
  const used = new Set<string>();
  return lands.map((land, i) => {
    let h = (Math.imul(seed ^ 0x9e3779b9, 2654435761) ^ Math.imul(i + 1, 1597334677)) >>> 0;
    for (;;) {
      h = (Math.imul(h ^ (h >>> 15), 2246822519) + 374761393) >>> 0;
      const g = (h ^ (h >>> 16)) >>> 0, name = FIRST[(g >>> 5) % FIRST.length] + LAST[land][(g >>> 14) % LAST[land].length];
      if (!used.has(name) || used.size >= FIRST.length * LAST[land].length) { used.add(name); return name; }
    }
  });
}
