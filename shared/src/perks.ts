// perks.ts (F23, FIXES-2026-12-28): what each building does for the whole town from the moment it stands, on top of its own
// work (server/src/perks.ts counts them). Numbers are defaults to tune.
import { TileType } from "./protocol.js";
import { WORK_LABEL, type WorkType } from "./work.js";

// mood: points of town happiness. work: that work faster, in %. army: soldiers' damage, in %. trade: the towns'
// shops keep that much less of each deal, in %. homes: people looking for a home come that many days sooner, once, when it is finished.
export type Perk = { kind: "mood" | "army" | "trade" | "homes"; n: number; work?: undefined } | { kind: "work"; work: WorkType; n: number };
// Only this many buildings of one type count (a house brings its people every time).
export const PERK_MAX_SAME = 3;

const T = TileType;
const mood = (n: number): Perk => ({ kind: "mood", n }), army = (n: number): Perk => ({ kind: "army", n }), trade = (n: number): Perk => ({ kind: "trade", n });
const work = (w: WorkType, n: number): Perk => ({ kind: "work", work: w, n });
export const PERKS: Partial<Record<TileType, Perk>> = {
  [T.TownCenter]: work("building", 5), [T.House]: { kind: "homes", n: 1 }, [T.Keep]: mood(4), [T.ChurchPost]: mood(3), [T.WardStone]: mood(1),
  [T.CityWatch]: mood(2), [T.Prison]: mood(1), [T.Tower]: mood(1), [T.Tavern]: mood(3), [T.Brewery]: mood(1), [T.Bakery]: mood(2), [T.Dairy]: mood(1),
  [T.TailorShop]: mood(1), [T.LuxuryWorkshop]: mood(2), [T.Glassworks]: mood(1), [T.Orchard]: mood(1),
  [T.LumberjackPost]: work("woodcutting", 5), [T.BuildersGuild]: work("building", 8), [T.CarpentersShop]: work("building", 5), [T.MasonsYard]: work("building", 5),
  [T.RockMinePost]: work("mining", 3), [T.IronMinePost]: work("mining", 3), [T.CoalMine]: work("mining", 3), [T.CopperMine]: work("mining", 3), [T.TinMine]: work("mining", 3),
  [T.LeadMine]: work("mining", 3), [T.LimeQuarry]: work("mining", 3), [T.ClayPit]: work("mining", 2), [T.StampMill]: work("mining", 3),
  [T.CharcoalBurner]: work("crafting", 2), [T.Kiln]: work("crafting", 3), [T.Bloomery]: work("crafting", 3), [T.Foundry]: work("crafting", 3),
  [T.BarnPost]: work("farming", 5), [T.Pasture]: work("farming", 2), [T.PigPasture]: work("farming", 2), [T.WoolFarm]: work("farming", 2),
  [T.ChickenCoop]: work("animals", 3), [T.LivestockBarn]: work("animals", 3), [T.PigSty]: work("animals", 3), [T.SheepPen]: work("animals", 3),
  [T.HunterHut]: work("hunting", 4), [T.ForagerHut]: work("hunting", 4),
  [T.Mill]: work("cooking", 4), [T.Smokehouse]: work("cooking", 3), [T.SaltWorks]: work("cooking", 3), [T.Cellar]: work("cooking", 3),
  [T.MilitiaPost]: army(2), [T.ArcherPost]: army(2), [T.KnightPost]: army(3), [T.Stables]: army(3), [T.SiegeWorkshop]: army(2), [T.Blacksmith]: army(3),
  [T.Market]: trade(3), [T.GoldShop]: trade(3), [T.Mint]: trade(4), [T.GoldMine]: trade(2), [T.Dock]: trade(2), [T.Shipyard]: trade(2), [T.RiverLock]: trade(2),
};
// The higher levels that are tiles of their own.
const LEVEL_OF: Partial<Record<TileType, TileType>> = {
  [T.BigHouse]: T.House, [T.HouseLevel2]: T.House, [T.CastleLevel2]: T.KnightPost, [T.CastleLevel3]: T.KnightPost,
  [T.MilitiaCamp2]: T.MilitiaPost, [T.MilitiaCamp3]: T.MilitiaPost, [T.ArcherTower]: T.ArcherPost,
};
export const perkTile = (t: TileType): TileType => LEVEL_OF[t] ?? t;
export const perkTiles = (t: TileType): TileType[] => [t, ...Object.entries(LEVEL_OF).filter(([, b]) => b === t).map(([k]) => Number(k) as TileType)];
export const perkOf = (t: TileType): Perk | undefined => PERKS[perkTile(t)];

export function perkText(p: Perk, n = p.n): string {
  if (p.kind === "mood") return `town happiness +${n}`;
  if (p.kind === "army") return `soldiers' damage +${n}%`;
  if (p.kind === "trade") return `the towns' shops keep ${n}% less of each deal`;
  if (p.kind === "homes") return `people looking for a home come ${n} day${n === 1 ? "" : "s"} sooner`;
  return p.work ? `${WORK_LABEL[p.work].toLowerCase()} ${n}% faster` : "";
}
// The Build panel's line; empty for walls, roads, furniture and the like.
export function perkLine(t: TileType): string {
  const p = perkOf(t);
  return p ? `Perk: ${perkText(p)}${p.kind === "homes" ? "." : ` (up to ${PERK_MAX_SAME} count).`}` : "";
}
