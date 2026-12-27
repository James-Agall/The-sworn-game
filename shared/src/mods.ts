// mods.ts (Q7.12): what a mod may add, checked and put beside the game's own: a troop (a troop line of its own, troopLines.ts),
// an item with the recipe that makes it (progression.ts), a building (one of the game's, with its own name, price and gifts:
// a tile is still the plain building's, server/src/modBuildings.ts keeps which ones are the mod's). The server
// reads the files (server/src/mods.ts) and tells every client in the welcome, so a guest needs none of the host's files; both
// run the same checks here. Nothing of a mod can replace what the game has.
import { TileType, type RelationTier } from "./protocol.js";
import { FOOD_ITEMS, type ItemDef, type ItemId, PROGRESSION, type Recipe, type StockKey, TRADE_TOOLS, tradeTiles } from "./progression.js";
import { PROMOTIONS, TROOPS } from "./towns.js";
import { type LineSoldier, TROOP_LINES, type TroopLineId } from "./troopLines.js";

export type ModKind = "troops" | "items" | "buildings";
export const MOD_KINDS: ModKind[] = ["troops", "items", "buildings"];
// One file, as read: where it came from ("my-mod/items/hardtack.json") and what it holds.
export interface ModFile { kind: ModKind; file: string; data: unknown }

export interface ModTroop {
  id: string;
  name: string;
  about?: string;
  // The plain soldier it is drawn, armed, paid and promoted as.
  kind: LineSoldier;
  // Towns of these lines offer it (left out: every town), from this standing up, this many at a time.
  towns?: TroopLineId[];
  standing: "neutral" | "friendly" | "allied" | "vassal";
  count: number;
  cost: number;
  // Against a plain soldier of the same kind (1 = the same).
  health: number;
  damage: number;
  speed: number;
}
export interface ModItem {
  id: string;
  name: string;
  about: string;
  group: ItemDef["group"];
  // The game item whose picture it borrows.
  picture?: string;
  food?: { food: number; happiness: number; keeps?: boolean };
  recipe: { station: string; makes: number; seconds: number; upTo: number; stock?: Partial<Record<StockKey, number>>; items?: Record<string, number>; stationLevel?: number; toOrder?: boolean };
}

export interface ModBuilding {
  id: string;
  name: string;
  about: string;
  // The game building it looks and works like (a TileType name).
  like: string;
  extraCost?: Partial<Record<StockKey, number>>;
  work?: number;
  happiness?: number;
}

const ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const ID_WHY = "id: 1-48 of a-z 0-9 - _ (starting with a letter or digit)";
const STANDINGS: ModTroop["standing"][] = ["neutral", "friendly", "allied", "vassal"];
const SOLDIERS = Object.keys(TROOPS).filter((k) => k !== "villager") as LineSoldier[];
const STOCK: StockKey[] = ["wood", "rock", "iron", "grain", "meat", "fruit", "wool", "cotton", "clothes", "tools"];
const OWN_LINES = Object.keys(TROOP_LINES) as TroopLineId[];
type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const num = (o: Raw, key: string, low: number, high: number, whole = false) => {
  const v = o[key];
  return typeof v === "number" && Number.isFinite(v) && v >= low && v <= high && (!whole || Number.isInteger(v)) ? [] : [`${key}: a ${whole ? "whole " : ""}number from ${low} to ${high}`];
};
// Shown in panels and in the world's news: plain words, no markup.
const text = (o: Raw, key: string, max: number, needed = true) =>
  o[key] === undefined && !needed ? [] : typeof o[key] === "string" && (o[key] as string).trim() && (o[key] as string).length <= max && !/[<>&\u0000-\u001f]/.test(o[key] as string) ? [] : [`${key}: 1-${max} characters, without < > &`];
const oneOf = (o: Raw, key: string, from: readonly string[]) => (from.includes(o[key] as string) ? [] : [`${key}: one of ${from.join(", ")}`]);
const unknownKeys = (o: Raw, known: string[]) => Object.keys(o).filter((k) => !known.includes(k)).map((k) => `"${k}" is not known here (known: ${known.join(", ")})`);
const amounts = (v: unknown, key: string, known: (id: string) => boolean): string[] =>
  v === undefined ? [] : !isObject(v) ? [`${key}: a list of names with amounts, like { "wood": 2 }`]
    : Object.entries(v).flatMap(([id, n]) => (!known(id) ? [`${key}: there is no "${id}"`] : Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 999 ? [] : [`${key}: "${id}" needs a whole number from 1 to 999`]));

export function checkModTroop(v: unknown): string[] {
  if (!isObject(v)) return ["not an object"];
  return [
    ...(typeof v.id === "string" && ID.test(v.id) ? [] : [ID_WHY]), ...text(v, "name", 40), ...text(v, "about", 160, false), ...oneOf(v, "kind", SOLDIERS), ...oneOf(v, "standing", STANDINGS),
    ...(v.towns === undefined || (Array.isArray(v.towns) && v.towns.length > 0 && v.towns.every((t) => OWN_LINES.includes(t as TroopLineId))) ? [] : [`towns: a list of ${OWN_LINES.join(", ")} (leave it out for every town)`]),
    ...num(v, "count", 1, 5, true), ...num(v, "cost", 1, 5000, true), ...num(v, "health", 0.5, 2), ...num(v, "damage", 0.5, 2), ...num(v, "speed", 0.5, 1.5),
    ...unknownKeys(v, ["id", "name", "about", "kind", "towns", "standing", "count", "cost", "health", "damage", "speed"]),
  ];
}
const stations = () => tradeTiles().map((t) => TileType[t]).sort();
export function checkModItem(v: unknown): string[] {
  if (!isObject(v)) return ["not an object"];
  const errs = [
    ...(typeof v.id === "string" && ID.test(v.id) ? [] : [ID_WHY]), ...text(v, "name", 40), ...text(v, "about", 200), ...oneOf(v, "group", ["food", "material", "tool"]),
    ...(v.picture === undefined || (typeof v.picture === "string" && Object.hasOwn(PROGRESSION.items, v.picture)) ? [] : [`picture: the id of one of the game's items, like "bread"`]),
    ...unknownKeys(v, ["id", "name", "about", "group", "picture", "food", "recipe"]),
  ];
  if (v.food !== undefined) errs.push(...(isObject(v.food) ? [...num(v.food, "food", 0.1, 10), ...num(v.food, "happiness", 0, 15), ...unknownKeys(v.food, ["food", "happiness", "keeps"])].map((e) => `food: ${e}`) : ["food: not an object"]));
  const r = v.recipe;
  if (!isObject(r)) return [...errs, "recipe: missing (how the item is made)"];
  errs.push(...[
    ...(typeof r.station === "string" && (r.station === "hand" || stations().includes(r.station)) ? [] : [`station: hand, or one of ${stations().join(", ")}`]),
    ...num(r, "makes", 1, 50, true), ...num(r, "seconds", 1, 600), ...num(r, "upTo", 1, 999, true), ...amounts(r.stock, "stock", (id) => (STOCK as string[]).includes(id)),
    ...(r.stationLevel === undefined ? [] : num(r, "stationLevel", 1, 3, true)), ...(isObject(r.stock) || isObject(r.items) ? [] : ["needs something to make it from (stock or items)"]),
    ...unknownKeys(r, ["station", "makes", "seconds", "upTo", "stock", "items", "stationLevel", "toOrder"]),
  ].map((e) => `recipe: ${e}`));
  return errs;
}

// What a mod building can be like: the workshops, and the plain buildings that need no special ground.
const PLAIN = ["House", "Tavern", "Market", "HunterHut", "ForagerHut", "LumberjackPost", "ChurchPost"];
const buildable = () => [...new Set([...PLAIN, ...stations()])].sort();
export const modBuildingTile = (b: ModBuilding): TileType => TileType[b.like as keyof typeof TileType];
export function checkModBuilding(v: unknown): string[] {
  if (!isObject(v)) return ["not an object"];
  return [
    ...(typeof v.id === "string" && ID.test(v.id) ? [] : [ID_WHY]), ...text(v, "name", 40), ...text(v, "about", 200), ...oneOf(v, "like", buildable()),
    ...amounts(v.extraCost, "extraCost", (id) => (STOCK as string[]).includes(id)),
    ...(v.work === undefined ? [] : num(v, "work", 0.5, 2)), ...(v.happiness === undefined ? [] : num(v, "happiness", 0, 5)),
    ...unknownKeys(v, ["id", "name", "about", "like", "extraCost", "work", "happiness"]),
  ];
}

// ---- What is on now ----
const troops: ModTroop[] = [];
const buildings: ModBuilding[] = [];
const items: string[] = [];
let on: ModFile[] = [];
const allItems = PROGRESSION.items as Record<string, ItemDef>, allRecipes = PROGRESSION.recipes as Recipe[];
const allLines = TROOP_LINES as Record<string, (typeof TROOP_LINES)[TroopLineId]>;
const lineId = (id: string) => `mod:${id}`;
// The game item whose picture each mod item borrows.
export const MOD_ITEM_PICTURE: Record<string, string> = {};

export const modFiles = (): ModFile[] => on;
export const modBuildings = (): ModBuilding[] => buildings;
export const modItems = (): readonly string[] => items;

export function clearMods() {
  for (const id of items) {
    delete allItems[id];
    delete MOD_ITEM_PICTURE[id];
    for (let i = allRecipes.length - 1; i >= 0; i--) if (allRecipes[i].output === id) allRecipes.splice(i, 1);
    for (let i = FOOD_ITEMS.length - 1; i >= 0; i--) if (FOOD_ITEMS[i].id === id) FOOD_ITEMS.splice(i, 1);
  }
  for (const t of troops) delete allLines[lineId(t.id)];
  troops.length = buildings.length = items.length = 0;
  on = [];
}

function addTroop(t: ModTroop) {
  allLines[lineId(t.id)] = { label: t.name, about: t.about ?? "", names: { [t.kind]: t.name }, offers: {}, promotions: PROMOTIONS as (typeof TROOP_LINES)[TroopLineId]["promotions"], hp: t.health, damage: t.damage, speed: t.speed };
  troops.push(t);
}
function addItem(m: ModItem) {
  const r = m.recipe, station = r.station === "hand" ? "hand" as const : TileType[r.station as keyof typeof TileType];
  allItems[m.id] = { label: m.name, desc: m.about, group: m.group };
  const tools = station === "hand" ? undefined : TRADE_TOOLS[station];
  allRecipes.push({
    id: `mod:${m.id}`, label: `Make ${m.name.toLowerCase()}`, output: m.id as ItemId, amount: r.makes, station, cap: r.upTo,
    ...(r.stock ? { stock: { ...r.stock } } : {}), ...(r.items ? { items: { ...r.items } as Recipe["items"] } : {}), ...(tools ? { needs: { ...tools } } : {}),
    ...(station === "hand" ? {} : { seconds: r.seconds }), ...(r.stationLevel ? { stationLevel: r.stationLevel } : {}), ...(r.toOrder ? { orderOnly: true } : {}),
    category: m.group === "tool" ? "tools" : m.group === "food" ? "food" : "materials",
  });
  if (m.food) FOOD_ITEMS.push({ id: m.id as ItemId, food: m.food.food, happiness: m.food.happiness, ...(m.food.keeps ? { preserved: true } : {}) });
  if (m.picture) MOD_ITEM_PICTURE[m.id] = m.picture;
  items.push(m.id);
}

// Puts these on in place of what was on. Returns what was refused and why; everything else of the mods works.
export function applyMods(files: ModFile[]): string[] {
  clearMods();
  const why: string[] = [];
  const refuse = (f: ModFile, errs: string[]) => why.push(`${f.file}: ${errs.join("; ")}`);
  const waiting: ModFile[] = [];
  for (const f of files) {
    const errs = f.kind === "troops" ? checkModTroop(f.data) : f.kind === "items" ? checkModItem(f.data) : checkModBuilding(f.data);
    const id = (f.data as { id?: string } | null)?.id ?? "";
    if (!errs.length && (f.kind === "troops" ? Object.hasOwn(allLines, lineId(id)) : f.kind === "items" ? id in allItems || Object.hasOwn(MOD_ITEM_PICTURE, id) : buildings.some((b) => b.id === id))) errs.push(`there is already something with the id "${id}"`);
    if (errs.length) { refuse(f, errs); continue; }
    if (f.kind === "items") { waiting.push(f); continue; }
    if (f.kind === "troops") addTroop(f.data as ModTroop);
    else buildings.push(f.data as ModBuilding);
    on.push(f);
  }
  // Items can be made from one another: each goes on once what it is made from is there.
  const missing = (f: ModFile) => amounts((f.data as ModItem).recipe.items, "recipe: items", (id) => Object.hasOwn(allItems, id));
  for (let more = true; more;) {
    more = false;
    for (const f of [...waiting]) {
      if (missing(f).length) continue;
      waiting.splice(waiting.indexOf(f), 1);
      if (Object.hasOwn(allItems, (f.data as ModItem).id)) { refuse(f, [`there is already something with the id "${(f.data as ModItem).id}"`]); continue; }
      addItem(f.data as ModItem);
      on.push(f);
      more = true;
    }
  }
  for (const f of waiting) refuse(f, missing(f));
  return why;
}

// The mod troops a town of this line offers at this standing (townRecruit.ts).
export function modOffers(line: TroopLineId, tier: RelationTier): { line: TroopLineId; troop: ModTroop }[] {
  const at = STANDINGS.indexOf(tier as ModTroop["standing"]);
  return troops.filter((t) => at >= STANDINGS.indexOf(t.standing) && (!t.towns || t.towns.includes(line))).map((troop) => ({ line: lineId(troop.id) as TroopLineId, troop }));
}

// Settings > Mods (GET /mods).
export interface ModsStatus { folder: string; mods: { name: string; adds: string[] }[]; refused: string[] }
