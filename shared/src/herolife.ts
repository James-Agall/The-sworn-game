import { sanitizeCoach, type CoachState, type CoachView } from "./coach.js";
import {cleanPartyLife,type PartyLife} from './partyLife.js';
import {cleanTalkMemory,type TalkMemory} from './llmTalk.js';
// Solo hero (docs/colony2d/PLAN-solo-hero.md; ROADMAP "Solo hero — landed"): the data the server and client share
// for the playable hero: pack goods and carry weight, needs, skills by use, gather sources, personal builds and the
// role dialogue trees. Server: server/src/herolife.ts. Client: client/src/herolife.ts.
import { sanitizeMeals, type KitchenSnapshot, type MealBuffState } from "./cooking.js";
import { sanitizeWardrobe, type Wardrobe } from "./winter.js";
import { SPELL_COOLDOWN_SCALE, SPELLS, type SpellId, TileType, isWaterTile, type RelationTier } from "./protocol.js";
import { type ItemId, WORKER_XP_LEVELS } from "./progression.js";
import type { CropId } from "./zones.js";
import { TAVERN_DRINK_GOLD } from "./interiors.js";
import type { VillageBubble } from "./village.js";
import type { CourtView } from "./court.js";
import { ROLE_PERKS } from "./namedRoles.js";

// ---- pack (carried goods) ----
// cotton (Stardew phase 5a): hemp fibre the hero harvests (the stock's cotton when deposited).
// Worker shops (shared/src/shops.ts): wool, cloth and tools bought from a worker ride in the pack too.
export type PackGood = "wood" | "rock" | "iron" | "grain" | "meat" | "fruit" | "cotton" | "wool" | "clothes" | "tools";
export const PACK_GOODS: PackGood[] = ["wood", "rock", "iron", "grain", "meat", "fruit", "cotton", "wool", "clothes", "tools"];
export const PACK_LABEL: Record<PackGood, string> = {
  wood: "Wood", rock: "Stone", iron: "Iron ore", grain: "Grain", meat: "Meat", fruit: "Fruit", cotton: "Hemp fibre",
  wool: "Wool", clothes: "Cloth", tools: "Tools",
};
export const PACK_WEIGHT: Record<PackGood, number> = { wood: 1, rock: 2, iron: 2, grain: 0.5, meat: 0.5, fruit: 0.5, cotton: 0.5, wool: 0.5, clothes: 0.5, tools: 1 };
// Carry capacity (weight units). Over half full the hero slows down, to x0.75 when full; full = no more gathering.
export const PACK_CAP = 40;
// Food value of one unit eaten from the pack (needs are 0-100).
export const PACK_FOOD: Partial<Record<PackGood, number>> = { meat: 25, fruit: 15, grain: 10 };

// ---- needs (mild: they slow you down and block healing, never kill) ----
export const NEED_MAX = 100;
// Below this a need is "low": x0.8 move speed each and no natural healing.
export const NEED_LOW = 25;
// The pack is eaten from automatically below this.
export const AUTO_EAT_BELOW = 50;

// ---- skills (by use; same XP pace and levels as settlement workers: WORKER_XP_LEVELS) ----
export type HeroSkill =
  | "woodcutting" | "mining" | "foraging" | "fishing" | "farming" | "hunting" | "building"
  | "smithing" | "smelting" | "charcoal" | "milling" | "baking" | "trading" | "speech" | "spellcasting" | "pottery";
export const HERO_SKILLS: HeroSkill[] = [
  "woodcutting", "mining", "foraging", "fishing", "farming", "hunting", "building",
  "smithing", "smelting", "charcoal", "milling", "baking", "trading", "speech", "spellcasting", "pottery",
];
export const HERO_SKILL_LABEL: Record<HeroSkill, string> = {
  woodcutting: "Woodcutting", mining: "Mining", foraging: "Foraging", fishing: "Fishing", farming: "Farming",
  hunting: "Hunting", building: "Building", smithing: "Smithing", smelting: "Smelting", charcoal: "Charcoal burning",
  milling: "Milling", baking: "Baking", trading: "Trading", speech: "Speech", spellcasting: "Spellcasting", pottery: "Pottery",
};
// Spellcasting (2026-11-06): XP per cast = the spell's table cooldown in seconds (costlier spells teach more).
// Each level above 1: +8% spell effect (damage / heal / shield / burn, durations, radii) and -5% cooldown,
// never below 40% of the base cooldown.
export const SPELLCASTING_EFFECT_PER_LEVEL = 0.08;
export const SPELLCASTING_COOLDOWN_PER_LEVEL = 0.05;
export const SPELLCASTING_COOLDOWN_FLOOR = 0.4;
export function spellcastingEffectMult(level: number): number {
  return 1 + SPELLCASTING_EFFECT_PER_LEVEL * Math.max(0, level - 1);
}
export function spellcastingCooldownMult(level: number): number {
  return Math.max(SPELLCASTING_COOLDOWN_FLOOR, 1 - SPELLCASTING_COOLDOWN_PER_LEVEL * Math.max(0, level - 1));
}
// Seconds between casts of `id` at a Spellcasting level.
export function spellCooldownSeconds(id: SpellId, level: number): number {
  return SPELLS[id].cooldown * SPELL_COOLDOWN_SCALE * spellcastingCooldownMult(level);
}
// Station the hero can work (as the worker) -> the skill it levels. Only stations with station recipes produce.
export const STATION_SKILL: Partial<Record<TileType, HeroSkill>> = {
  [TileType.CharcoalBurner]: "charcoal",
  [TileType.Bloomery]: "smelting",
  [TileType.Mill]: "milling",
  [TileType.Bakery]: "baking",
  // Clay pit and pottery: digging clay is mining work; the Kiln trains Pottery.
  [TileType.ClayPit]: "mining",
  [TileType.Kiln]: "pottery",
  // Deep mines: working a coal / copper / tin face is mining.
  [TileType.CoalMine]: "mining",
  [TileType.CopperMine]: "mining",
  [TileType.TinMine]: "mining",
  // Layered mines (2026-11-20): the Mine's ore face, inside on an open layer (outside it is not a workstation).
  [TileType.IronMinePost]: "mining",
  // Agriculture extras: boiling brine is fire-tending (charcoal burning), smoking / curing is cooking (baking), the
  // Dairy is farm work.
  [TileType.SaltWorks]: "charcoal",
  [TileType.Smokehouse]: "baking",
  [TileType.Dairy]: "farming",
  // Industry extras: casting bronze was smelting work (the Foundry is retired: the Bloomery smelts every metal).
  [TileType.Foundry]: "smelting",
  // Crushing / washing ore and the new mines are mining work.
  [TileType.CarpentersShop]: "woodcutting", [TileType.MasonsYard]: "mining",
  [TileType.StampMill]: "mining", [TileType.Dock]: "woodcutting", [TileType.Shipyard]: "woodcutting",
  // Glassblowing is furnace craft like the Kiln.
  [TileType.Glassworks]: "pottery",
  // Minting is the trader's craft.
  [TileType.Mint]: "trading",
  [TileType.LimeQuarry]: "mining",
  [TileType.GoldMine]: "mining",
  [TileType.LeadMine]: "mining",
  [TileType.Blacksmith]: "smithing",
  [TileType.TailorShop]: "building",
  [TileType.LuxuryWorkshop]: "building",
  [TileType.Brewery]: "baking",
  [TileType.Tavern]: "trading",
  // Crafting plan step 5: the hero can dry herbs at the Forager's Hut workbench too (every recipe needs a block).
  [TileType.ForagerHut]: "foraging",
};
// Masters teach up to this level for coin (MASTER_FEE per level gained).
export const MASTER_MAX_LEVEL = 2;
export const MASTER_FEE = 30;
export function skillXpFor(level: number): number {
  return WORKER_XP_LEVELS[Math.max(0, Math.min(WORKER_XP_LEVELS.length - 1, level - 1))];
}
// +25% speed per skill level above 1 (the worker tier rule).
export function skillSpeed(level: number): number {
  return 1 + 0.25 * Math.max(0, level - 1);
}

// ---- gathering (hold E next to the source) ----
export type GatherKind = "chop" | "mine" | "quarry" | "forage" | "fish";
export interface GatherDef {
  label: string;
  skill: HeroSkill;
  good: PackGood;
  amount: number;
  seconds: number;
  // A clan item that must be in the clan's store (the progression tool gates); none = bare hands.
  tool?: ItemId;
}
export type HeroWorkAct = GatherKind | "build";
export interface HeroWork { act: HeroWorkAct; tx: number; ty: number }
export const GATHER: Record<GatherKind, GatherDef> = {
  chop: { label: "Chopping", skill: "woodcutting", good: "wood", amount: 2, seconds: 3, tool: "stoneAxe" },
  quarry: { label: "Quarrying", skill: "mining", good: "rock", amount: 1, seconds: 3, tool: "stonePick" },
  mine: { label: "Mining ore", skill: "mining", good: "iron", amount: 1, seconds: 4, tool: "stonePick" },
  forage: { label: "Foraging", skill: "foraging", good: "fruit", amount: 2, seconds: 2 },
  fish: { label: "Fishing", skill: "fishing", good: "meat", amount: 0, seconds: 5 }, // Q7.4: fish.ts FISHING has its times; the catch goes to the stores
};
export function gatherKindOf(tile: TileType, ripeForage: boolean): GatherKind | null {
  if (tile === TileType.Tree) return "chop";
  if (tile === TileType.Rock) return "quarry";
  if (tile === TileType.IronOre) return "mine";
  if (isWaterTile(tile)) return "fish";
  if (ripeForage) return "forage";
  return null;
}
// Felling: chops per tree and the wood it pays when it falls live in trees.ts (TREE_CHOPS / TREE_WOOD).

// ---- Stardew phase 5a: tools on tiles (docs/colony2d/PLAN-rimworld-stardew.md) ----
// The hotbar (keys 1-9): each slot acts on the tile the hero faces (one tile away). Tools are clan items (kept); seed
// bags are used up one per sown tile. Axe / pick reuse the gather rules (GATHER chop / quarry / mine).
// Gap closure G6 (keys 7-9): shears (shear a sheep), milk pail (milk a cow), manure (fertilise a tilled / sown tile;
// one used per tile).
export type HeroTool = "hoe" | "wateringCan" | "seeds" | "scythe" | "axe" | "pick" | "shears" | "milkPail" | "manure";
export const HERO_TOOLS: HeroTool[] = ["hoe", "wateringCan", "seeds", "scythe", "axe", "pick", "shears", "milkPail", "manure"];
export const HERO_TOOL_LABEL: Record<HeroTool, string> = {
  hoe: "Hoe", wateringCan: "Watering can", seeds: "Seed bag", scythe: "Scythe", axe: "Axe", pick: "Pickaxe",
  shears: "Shears", milkPail: "Milk pail", manure: "Manure",
};
// The clan item each tool needs in the stores (seeds: SEED_ITEM of the chosen crop).
export const HERO_TOOL_ITEM: Record<Exclude<HeroTool, "seeds">, ItemId> = {
  hoe: "hoe", wateringCan: "wateringCan", scythe: "scythe", axe: "stoneAxe", pick: "stonePick",
  shears: "shears", milkPail: "milkPail", manure: "manure",
};
export const SEED_ITEM: Record<CropId, ItemId> = {
  wheat: "wheatSeeds", hemp: "hempSeeds", hops: "hopSeeds", goldenBeet: "goldenBeetSeeds", saffron: "saffronBulbs", honeyMelon: "honeyMelonSeeds",
  peas: "peas", turnip: "turnip", pumpkin: "pumpkin", // sown from the vegetable itself
};
// What a tool use does on a tile ("harvest" with no scythe = by hand, slower).
export type ToolAct = "till" | "sow" | "water" | "refill" | "harvest";
export const TOOL_ACT_LABEL: Record<ToolAct, string> = { till: "Tilling", sow: "Sowing", water: "Watering", refill: "Filling the can", harvest: "Harvesting" };
// Work seconds per use (at Farming level 1; +25% speed a level, half speed with no energy).
export const TOOL_SECONDS: Record<ToolAct, number> = { till: 1, sow: 0.5, water: 0.5, refill: 1, harvest: 0.5 };
export const HAND_HARVEST_SECONDS = 1.5;
// Watering can: uses per fill (refill at a water tile).
export const WATER_CAN_CHARGES = 20;
// Energy (stamina, 0-ENERGY_MAX): each use costs this; at 0 the hero works at ENERGY_EMPTY_SPEED (never blocked).
export const ENERGY_MAX = 100;
export const ENERGY_COST: Record<ToolAct | "chop" | "mine", number> = { till: 3, sow: 1, water: 1, refill: 0, harvest: 2, chop: 3, mine: 3 };
export const ENERGY_EMPTY_SPEED = 0.5;
// Recovery: per second resting (x the shelter multiplier: campfire, lean-to, home, a bedroom), and per food point eaten.
export const ENERGY_REST_PER_S = 2;
export const ENERGY_PER_FOOD = 0.4;

// ---- personal builds (by hand, next to the hero) ----
export type PersonalBuild = "campfire" | "leanTo" | "chest";
export interface PersonalBuildDef {
  label: string;
  desc: string;
  tile: TileType;
  cost: Partial<Record<PackGood, number>>;
}
export const PERSONAL_BUILDS: Record<PersonalBuild, PersonalBuildDef> = {
  campfire: { label: "Campfire", desc: "Rest twice as fast within 3 tiles; cook nothing yet.", tile: TileType.PropCampfire, cost: { wood: 5, rock: 2 } },
  leanTo: { label: "Lean-to", desc: "A rough shelter: rest three times as fast within 2 tiles.", tile: TileType.Tent, cost: { wood: 12 } },
  chest: { label: "Storage chest", desc: "Deposit your pack into your stores here.", tile: TileType.PropCrate, cost: { wood: 8 } },
};
export const PERSONAL_BUILD_MAX = 6;

// ---- dialogue ----
// Stardew phase 5c (interiors): "priest" at a Church altar, "keeper" at an own building's counter (smith, baker, ...),
// "furniture" = a bed / chest spoken to like an NPC (its choices are built by the server).
// Gap closure G5: "patron" = someone drinking in a tavern (rumours, buy a drink).
// Named roles (shared/src/namedRoles.ts): "smith" at a settlement's forge, "captain" of its watch (a garrison guard
// outdoors, or the barracks inside).
export type NpcRole = "leader" | "trader" | "villager" | "questGiver" | "folk" | "priest" | "keeper" | "furniture" | "patron" | "herald" | "smith" | "captain";
export type DialogueAction =
  | "directions" | "bye" | "trade" | "sellPack" | "sellFish" | "sellFishKind" | "sellJewels" | "sellJewelsLot" | "askWork" | "quests" | "gift" | "rumour" | "alliance" | "train" | "fare" | "lodging"
  // Family: the Elder's kin (courtship / the in-law levy), courting, proposing, the ceremony, parting.
  | "kin" | "court" | "courtGift" | "propose" | "marry" | "kinLevy" | "part"
  // Stardew phase 5c (interiors): open the building's panel, the bed (sleep to dawn / nap), the chest (store / take).
  | "tavernBooks" | "interiorObject" | "craftRecipe" | "miniGame" | "openCraftWindow" | "openStockpile" | "openBuilding" | "sleep" | "nap" | "chestPut" | "chestTake"
  // Inventory 2026-11-26: the Great hall chest's deposit (all / one good) into the stockpile, and its private storage.
  | "hallDeposit" | "hallGear" | "chestPrivate"
  // Gap closure G6: a trader lists the clan's animals for sale.
  | "sellAnimals"
  // Q3b.4: a trader buys spare (and worn) gear at its condition's price, and sells a repair kit.
  | "sellGear" | "buyRepairKit"
  // Gap closure G5: a tavern patron's rumour (camps / settlements / ore nearby) and a drink at the tavern.
  | "patronRumour" | "drink"
  // Innkeeper: buy a rumour (gold, reveals a place) / rest at the inn (gold).
  | "innRumour" | "innRest"
  // Named roles: this person's own quests, their favour (once a day, after a service), the Elder's "who's who".
  | "roleWork" | "rolePerk" | "whoswho"
  // Worker shops (shared/src/shops.ts): open a worker's store, buy / sell a good, buy a ware or special.
  | "shop" | "shopBuy" | "shopSell" | "shopOffer" | "shopHaggle";
export interface DialogueChoiceDef {
  label: string;
  next?: string;
  action?: DialogueAction;
  // Shown only at these relation tiers (missing: always).
  tiers?: RelationTier[];
}
export interface DialogueNodeDef {
  // By relation tier, else `default`. {npc} {site} {tier} are filled in.
  text: Partial<Record<RelationTier | "default", string>>;
  choices: DialogueChoiceDef[];
}
const NOT_HOSTILE: RelationTier[] = ["wary", "neutral", "friendly", "allied", "vassal"];
const TRADING: RelationTier[] = ["neutral", "friendly", "allied", "vassal"];
const BYE: DialogueChoiceDef = { label: "Farewell.", action: "bye" };
export const DIALOGUE: Record<NpcRole, Record<string, DialogueNodeDef>> = {
  leader: {
    start: {
      text: {
        hostile: "{npc} glares at you. \"You have some nerve, walking into {site}.\"",
        wary: "{npc} looks you over. \"State your business in {site}, stranger.\"",
        neutral: "\"Welcome to {site}. I am {npc}. What brings you here?\"",
        friendly: "\"Ah, a friend of {site}! Sit, sit. What do you need?\"",
        allied: "{npc} clasps your arm. \"Our ally! {site}'s gates are always open to you.\"",
        vassal: "{npc} bows. \"My liege. {site} is at your service.\"",
      },
      choices: [
        { label: "Let's trade.", action: "trade", tiers: TRADING },
        { label: "Do you need help with anything?", action: "askWork", tiers: NOT_HOSTILE },
        { label: "A gift for {site} (20 gold).", action: "gift" },
        { label: "Who could teach me a trade?", action: "train", tiers: TRADING },
        { label: "Let us stand together: an alliance.", action: "alliance", tiers: ["friendly"] },
        { label: "Speak of family.", action: "kin", tiers: ["friendly", "allied", "vassal"] },
        { label: "Who's who in {site}?", action: "whoswho", tiers: NOT_HOSTILE },
        BYE,
      ],
    },
  },
  trader: {
    start: {
      text: {
        hostile: "\"I sell nothing to your kind.\"",
        wary: "\"Coin first, questions never. And not today.\"",
        default: "{npc} spreads out a cloth of wares. \"Buying or selling?\"{favour}",
      },
      choices: [
        { label: "Show me your goods.", action: "trade", tiers: TRADING },
        { label: "Buy what I carry.", action: "sellPack", tiers: TRADING },
        { label: "Buy my fish.", action: "sellFish", tiers: TRADING },
        { label: "Buy my jewellery.", action: "sellJewels", tiers: TRADING },
        { label: "Sell animals.", action: "sellAnimals", tiers: TRADING },
        { label: "Buy my spare gear.", action: "sellGear", tiers: TRADING },
        { label: "Sell me a repair kit.", action: "buyRepairKit", tiers: TRADING },
        { label: "Need anything fetched?", action: "roleWork", tiers: NOT_HOSTILE },
        { label: ROLE_PERKS.trader.label, action: "rolePerk", tiers: TRADING },
        { label: "Heard anything on the road?", action: "rumour", tiers: NOT_HOSTILE },
        BYE,
      ],
    },
  },
  // A settlement villager: a hub (work / the place / gossip / the weather / themselves) with a few follow-ups each. The {tokens}
  // are filled per villager and per day by shared/src/villagerTalk.ts (trade, weather, season, time of day, neighbours, buildings).
  villager: {
    start: {
      text: {
        hostile: "The villager backs away from you.",
        wary: "{npc} eyes you. \"I'm {npc}. Keep your hands where I can see them, and we'll get along.\"",
        default: "{hello}{deed}",
      },
      choices: [
        { label: "How is the work going?", next: "work", tiers: NOT_HOSTILE },
        { label: "Where are the shops and workshops?", action: "directions", tiers: NOT_HOSTILE },
        { label: "Tell me about {site}.", next: "place", tiers: NOT_HOSTILE },
        { label: "Heard any gossip?", next: "gossip", tiers: TRADING },
        { label: "Any trouble on the roads?", action: "patronRumour", tiers: TRADING },
        { label: "What do you make of the weather?", next: "sky", tiers: NOT_HOSTILE },
        { label: "What brought you to this town?", next: "past", tiers: NOT_HOSTILE },
        { label: "Could I rest here a while?", action: "lodging", tiers: ["friendly", "allied", "vassal"] },
        BYE,
      ],
    },
    work: {
      text: { default: "{work}" },
      choices: [
        { label: "Tell me about the craft.", next: "craft" },
        { label: "Can I lend a hand?", action: "askWork", tiers: NOT_HOSTILE },
        { label: "Let's talk of something else.", next: "start" },
        BYE,
      ],
    },
    craft: {
      text: { default: "{craft}" },
      choices: [{ label: "Interesting. Anything else?", next: "start" }, BYE],
    },
    place: {
      text: { default: "{place}" },
      choices: [
        { label: "Where can I find things here?", next: "amenities" },
        { label: "Who is in charge?", next: "chief" },
        { label: "Anything else?", next: "start" },
        BYE,
      ],
    },
    amenities: {
      text: { default: "\"In {site}? You'll find {amenities}, if you know where to look.\"" },
      choices: [{ label: "Thanks. Anything else?", next: "start" }, BYE],
    },
    chief: {
      text: { default: "{elderline}" },
      choices: [{ label: "Thanks. Anything else?", next: "start" }, BYE],
    },
    gossip: {
      text: { default: "{gossip}" },
      choices: [
        { label: "Is anything troubling folk here?", next: "worry" },
        { label: "Any word of danger nearby?", action: "rumour", tiers: NOT_HOSTILE },
        { label: "Anything else?", next: "start" },
        BYE,
      ],
    },
    worry: {
      text: { default: "{worry}" },
      choices: [
        { label: "Any word of danger nearby?", action: "rumour", tiers: NOT_HOSTILE },
        { label: "I'll keep my eyes open.", next: "start" },
        BYE,
      ],
    },
    sky: {
      text: { default: "{sky}" },
      choices: [{ label: "Anything else?", next: "start" }, BYE],
    },
    past: {
      text: { default: "{past}" },
      choices: [{ label: "Thank you for telling me.", next: "start" }, BYE],
    },
  },
  questGiver: {
    start: {
      text: {
        hostile: "The priest makes a warding sign at you and turns away.",
        default: "{npc} folds their hands. \"{site} has troubles, traveller. Will you hear them?\"{favour}",
      },
      choices: [
        { label: "What needs doing?", action: "quests", tiers: NOT_HOSTILE },
        { label: "Is there more work?", action: "askWork", tiers: NOT_HOSTILE },
        { label: "How can I help the poor here?", action: "roleWork", tiers: NOT_HOSTILE },
        { label: ROLE_PERKS.priest.label, action: "rolePerk", tiers: NOT_HOSTILE },
        { label: "Any word of danger nearby?", action: "rumour", tiers: NOT_HOSTILE },
        BYE,
      ],
    },
  },
  // Gap closure G7: a settlement's own quest giver (the template's quest slot "q"): the reeve of a hamlet, the bailiff
  // of a village, the herald of a town. {line} / {lore} are its settlement type's lines (HERALD_LINES).
  herald: {
    start: {
      text: {
        hostile: "{npc} rolls up the notices and turns their back on you.",
        default: "{line}",
      },
      choices: [
        { label: "What work is posted?", action: "quests", tiers: NOT_HOSTILE },
        { label: "Anything new on the board?", action: "askWork", tiers: NOT_HOSTILE },
        { label: "Tell me about {site}.", next: "lore", tiers: NOT_HOSTILE },
        { label: "Any word of danger nearby?", action: "rumour", tiers: NOT_HOSTILE },
        BYE,
      ],
    },
    lore: {
      text: { default: "{lore}" },
      choices: [{ label: "And the work?", next: "start" }, BYE],
    },
  },
  // Named roles (shared/src/namedRoles.ts): a settlement's smith at the forge. Their own quests (iron, wood, stone) and,
  // after a service, tools for your stores once a day.
  smith: {
    start: {
      text: {
        hostile: "{npc} keeps hammering and does not look up.",
        wary: "{npc} wipes their hands on a leather apron. \"If you want something mended, you'll pay first.\"",
        default: "{npc} sets down the hammer. \"Hot work, and plenty of it. What do you need?\"{favour}",
      },
      choices: [
        { label: "Need anything fetched for the forge?", action: "roleWork", tiers: NOT_HOSTILE },
        { label: ROLE_PERKS.smith.label, action: "rolePerk", tiers: TRADING },
        { label: "Tell me about the forge.", next: "forge", tiers: NOT_HOSTILE },
        BYE,
      ],
    },
    forge: {
      text: { default: "\"Charcoal for heat, iron for the work, and a good ear. A blade rings true or it doesn't. {site} keeps me busy: nails, hinges, ploughshares, and a sword now and then when the captain asks.\"" },
      choices: [{ label: "And the work?", next: "start" }, BYE],
    },
  },
  // Named roles: the captain of a settlement's watch (a guard of its garrison, or at the barracks). Burn a camp / hold the
  // walls for him; after a service his scouts tell you where every camp near lies.
  captain: {
    start: {
      text: {
        hostile: "{npc} levels a spear at you. \"Not one step closer.\"",
        wary: "{npc} looks you up and down. \"Keep your blade sheathed inside {site}, stranger, and we'll have no trouble.\"",
        default: "{npc} nods. \"Captain of the watch here. If you're good with that sword, I may have use for you.\"{favour}",
      },
      choices: [
        { label: "Does the watch need a hand?", action: "roleWork", tiers: NOT_HOSTILE },
        { label: ROLE_PERKS.captain.label, action: "rolePerk", tiers: TRADING },
        { label: "How stands the watch?", next: "watch", tiers: NOT_HOSTILE },
        BYE,
      ],
    },
    watch: {
      text: { default: "\"Too few spears and too many roads. We hold the walls by day and the gates by night, and pray the camps out there don't get bold. Burn one, and you've saved more lives than you'll know.\"" },
      choices: [{ label: "And the work?", next: "start" }, BYE],
    },
  },
  // Stardew phase 5c: a priest at the altar (a Church of yours or the Abbey). "Marry us" is added when betrothed.
  priest: {
    start: {
      text: { default: "{npc} looks up from the altar. \"Peace be with you, child. What brings you to the house of the Saint?\"" },
      choices: [
        { label: "Tell me about resurrection.", next: "rez" },
        { label: "How do you fare?", action: "fare" },
        BYE,
      ],
    },
    rez: {
      text: { default: "\"Should you fall, the Church may call you back, for an offering of gold and some of what you have learned. Without a Church, your heir must carry on.\"" },
      choices: [{ label: "I understand.", next: "start" }, BYE],
    },
  },
  // Stardew phase 5c: whoever works an own building (smith, baker, trader, tavern keeper, ...).
  keeper: {
    start: {
      text: { default: "{npc} looks up from the counter. \"Welcome. What can I do for you?\"" },
      choices: [
        { label: "Show me the work here.", action: "openBuilding" },
        { label: "How do you fare?", action: "fare" },
        BYE,
      ],
    },
  },
  // Stardew phase 5c: a bed / chest (the server builds the choices; this node is never shown as is).
  furniture: {
    start: { text: { default: "" }, choices: [BYE] },
  },
  // Gap closure G5: a patron at a tavern table (own or a settlement's tavern).
  patron: {
    start: {
      text: { default: "{npc} looks up from a mug of ale. \"Pull up a stool, friend. Long road?\"" },
      choices: [
        { label: "Heard any rumours?", action: "patronRumour" },
        { label: `Buy yourself a drink (${TAVERN_DRINK_GOLD} gold).`, action: "drink" },
        BYE,
      ],
    },
  },
  // One of your own people.
  folk: {
    start: {
      // {kin}: the greeting of the hero's own family (KIN_GREETINGS), else the plain one.
      text: { default: "{kin}" },
      choices: [{ label: "How do you fare?", action: "fare" }, BYE],
    },
  },
};
export const NPC_ROLE_LABEL: Record<NpcRole, string> = {
  leader: "Elder", trader: "Trader", villager: "Villager", questGiver: "Priest", folk: "Your people", priest: "Priest",
  keeper: "Keeper", furniture: "", patron: "Patron", herald: "Quest giver", smith: "Smith", captain: "Captain of the watch",
};
// Gap closure G7: the quest giver's title, greeting and lore by settlement tier (1 hamlet, 2 village, 3 town).
export const HERALD_LINES: Record<1 | 2 | 3, { title: string; line: string; lore: string }> = {
  1: {
    title: "Reeve",
    line: "{npc} leans on a fence post, a scrap of bark in hand. \"Not much of a board in {site}, but folk here need a hand. Want to hear?\"",
    lore: "\"{site}? A few roofs and a lot of mud. We keep the fields, the fields keep us, and the woods keep the wolves. Mostly.\"",
  },
  2: {
    title: "Bailiff",
    line: "{npc} taps the notice board by the green. \"The elder posts the village's needs here, and pays fair. Looking for work?\"",
    lore: "\"{site} grew round the mill and the market. Good harvests, a busy inn, and more mouths each spring than the last.\"",
  },
  3: {
    title: "Herald",
    line: "{npc} unrolls a sealed scroll. \"Hear ye: {site} seeks able hands. The town pays in good coin. Will you take the charge?\"",
    lore: "\"{site} stands behind stone walls for a reason. Trade comes through our gates, and trouble follows it. The watch can't be everywhere.\"",
  },
};
// Gift: gold, the relation it buys and one gift per settlement per game day.
export const GIFT_GOLD = 20;
export const GIFT_RELATION = 3;
// Alliance: asked at Friendly; succeeds at relation >= ALLIANCE_ASK_MIN - 5 x speech level.
export const ALLIANCE_ASK_MIN = 50;
// Talk range (tiles) to an NPC (the keep for a leader).
export const TALK_RANGE_TILES = 2.5;

// ---- wire ----
// Per-player snapshot field `life` (only when it changed).
export interface HeroLifeSnapshot {
  // The coach's step for this player, and the straw target it has set up (server/src/coach.ts).
  coach?: CoachView;
  coachDummy?: [number, number];
  pack: Partial<Record<PackGood, number>>;
  weight: number;
  cap: number;
  food: number;
  rest: number;
  // false: needs are off (creative, older test suites).
  needs: boolean;
  skills: { id: HeroSkill; level: number; xp: number; next: number | null }[];
  // Hold-E progress (0-1) and what is being done (also a tool use).
  // Q5.12 `work`: the hero's own labour on a tile, for its swings, sounds and bar (client game/heroWork.ts); a tree's `p`
  // then counts all its chops.
  // bite: a fish is on (Q7.4): let go of E now.
  gather?: { label: string; p: number; work?: HeroWork; bite?: true };
  // Stardew phase 5a: energy (stamina) and the watering can's charges.
  energy: number;
  water: number;
  // Cooking (shared/src/cooking.ts): max energy with meal buffs (missing = ENERGY_MAX), active meals, the Kitchen.
  energyMax?: number;
  meals?: MealBuffState[];
  kitchen?: KitchenSnapshot;
  work?: { label: string; p: number };
  resting?: boolean;
  // Why the hero is slow / not healing ("Hungry", "Tired", "Heavy load").
  slow?: string[];
  builds: number;
  // Solo hero phase 4: the clan has no Town Center (the Pack panel offers "Found a camp").
  canFound?: boolean;
  // Family panel (recomputed once a second).
  family?: FamilySnapshot;
  // Gap closure G7: the quest givers (mob ids) with a quest for this player's clan: one waiting to be accepted, or
  // the board has new work to ask for (the client draws a "!" over them).
  questMarks?: string[];
  // Village people (shared/src/village.ts): your own villagers with a request waiting for you (colonist ids, a "!"),
  // and greeting bubbles over villagers near the hero.
  villageMarks?: string[];
  villageBubbles?: VillageBubble[];
  // Holding court (shared/src/court.ts): the clan's reputation (fair / harsh / generous) and a waiting case.
  court?: CourtView;
  // Interior fixes 2026-11-27: the hero may deposit here (goods into the stockpile, gear into the armoury).
  atStore?: boolean;
  // Q1.2: the nearest person in talking range (the client shows "E: Talk to <name>"); "" when two or more are about
  // equally near ("E: Talk"); missing in a talk, with nobody near, or when a chest or noticeboard in reach takes E.
  talkName?: string;
}
export interface DialogueSnapshot {
  // Recruiting by persuasion: the negotiation panel.
  recruit?:import("./recruit.js").RecruitCard;
  history?:{speaker:'player'|'npc';text:string}[];
  canType?:boolean;
  thinking?:boolean;
  // NPC talk v2: `text` is a reply still being spoken (streamed); the final line follows with thinking false.
  streaming?:boolean;
  npc: { name: string; role: NpcRole; roleLabel: string; site?: string; tier?: RelationTier; color: number; look?: string; cast?: string }; // look: the entity's id, cast: the named character's, for the picture
  text: string;
  // hint: a plain-words line under the choice (court rulings: what each would do).
  choices: { label: string; disabled?: string; hint?: string }[];
}
export type HeroActionKind = "eat" | "rest" | "deposit" | "build" | "stopWork" | "foundCamp" | "dismount";
// Solo hero phase 4: founding a camp (a Town Center where you stand; two settlers join) costs this (pack, then stores).
// Q6.5: was 20 and 10, exactly a full pack (PACK_CAP): one log too many and the last stone could not be carried.
export const FOUND_CAMP_COST: Partial<Record<PackGood, number>> = { wood: 15, rock: 8 };

// Save / load: a HeroLife from untrusted saved data (null: none / malformed). Kept here (pure) so heroes.ts restores
// it without importing the server module.
export interface HeroLifeData {
  coach?: CoachState;
  partyLife?:PartyLife;
  conversations?:{npc:string;memory:TalkMemory}[];
  pack: Partial<Record<PackGood, number>>;
  food: number;
  rest: number;
  // Stardew phase 5a (optional: older saves have none = full).
  energy?: number;
  water?: number;
  skills: Partial<Record<HeroSkill, number>>;
  flags: Record<string, number>;
  builds: { kind: PersonalBuild; x: number; y: number }[];
  family?: HeroFamilyData;
  // Winter (shared/src/winter.ts; optional: older saves have none).
  wardrobe?: Wardrobe;
  // Cooking (shared/src/cooking.ts): active meal buffs.
  meals?: MealBuffState[];
}

// ---- family, marriage and succession (docs/colony2d/PLAN-family-and-succession.md) ----
// The hero as a person: `selfId` is the id other persons' `parents` / `spouse` point at. Children and siblings are
// derived from the living colonists (never stored).
export interface HeroFamilyData {
  selfId: string;
  gen: number;
  name?: string;
  parents?: string[];
  spouse?: string;
  spouseName?: string;
  // Betrothed (proposal accepted, ceremony pending): a courtship key ("c:<colonistId>" or "s:<siteId>") + name.
  betrothed?: { key: string; name: string };
  lastBirthTick?: number;
  // The hero married in from this settlement (an Elder's kin who took over as hero): the bond holds.
  kinOf?: string;
  // The spouse married in from this settlement (for the in-laws' grief when the spouse dies).
  spouseKin?: string;
  // Game tick this house member took over (0 for the first); the epitaph counts their days from it.
  since?: number;
  // The line's name: the first hero's, kept through every succession.
  house?: string;
}
// House chronicle (heir epitaph): text templates, built from real counters only.
export interface EpitaphDeeds { defended: number; quests: number; traded: number; attacked: number }
const DEED_PHRASE: Record<keyof EpitaphDeeds, (n: number) => string> = {
  defended: (n) => `defended settlements ${n} time${n === 1 ? "" : "s"}`,
  quests: (n) => `finished ${n} quest${n === 1 ? "" : "s"}`,
  traded: (n) => `made ${n} trade${n === 1 ? "" : "s"}`,
  attacked: (n) => `led ${n} attack${n === 1 ? "" : "s"}`,
};
// The biggest non-zero deed counter as a phrase, or null.
export function topDeed(d: EpitaphDeeds): string | null {
  const k = (Object.keys(DEED_PHRASE) as (keyof EpitaphDeeds)[]).filter((x) => d[x] > 0).sort((a, b) => d[b] - d[a])[0];
  return k ? DEED_PHRASE[k](d[k]) : null;
}
export function epitaphText(name: string, gen: number, days: number, spouse: string | undefined, children: number, deeds: EpitaphDeeds): string {
  const parts = [`${name}, gen ${gen}, fell after ${days} day${days === 1 ? "" : "s"}`];
  parts.push(`${spouse ? `wed to ${spouse}` : "unwed"}, ${children} ${children === 1 ? "child" : "children"}`);
  const d = topDeed(deeds);
  parts.push(d ? `${d}` : "no great deeds recorded");
  return parts.join("; ");
}
export const houseLineText = (name: string, gen: number, house: string | undefined) => `Gen ${gen}, House ${house ?? "unnamed"}: ${name} takes the mantle`;
// Courtship points (+1 time together, +2 a gift, each once a game day per person) needed to propose.
export const COURT_NEEDED = 4;
export const COURT_GIFT_GOLD = 15;
// Paid to the settlement when proposing to an Elder's kin.
export const BRIDE_GIFT_GOLD = 60;
export const CEREMONY_FEE = 10;
// A diplomatic marriage: the relation jump (and at least Allied); the in-laws' grief when the spouse dies; the feud
// when the marriage is ended (relation loss + days with no courtship there); a child of the marriage taking over.
export const MARRIAGE_RELATION_JUMP = 25;
export const SPOUSE_DEATH_RELATION = -15;
export const MARRIAGE_BREAK_RELATION = -60;
export const FEUD_DAYS = 10;
export const BLOOD_CLAIM_RELATION = 20;
// Children of the hero couple: a chance each dawn, days apart; the share of the parents' XP a child starts with.
export const HERO_BIRTH_CHANCE = 0.5;
export const HERO_BIRTH_COOLDOWN_DAYS = 2;
export const CHILD_TALENT_SHARE = 0.25;
// Inheritance: a family heir (child / spouse / sibling) vs anyone else.
export const FAMILY_HEIR_GOLD_SHARE = 0.8;
export const FAMILY_HEIR_SKILL_SHARE = 0.6;
export type KinRelation = "child" | "spouse" | "sibling" | "parent";
export const KIN_LABEL: Record<KinRelation, string> = { child: "Child", spouse: "Spouse", sibling: "Sibling", parent: "Parent" };
// Family extras: your own kin greet you as kin (one line a game day, by who they are to you); a spouse with young
// children at home mentions them (KIN_LITTLE_ONES). Anyone else: FOLK_GREETING.
export const FOLK_GREETING = "{npc} looks up from their work. \"Yes?\"";
export const KIN_GREETINGS: Record<KinRelation, string[]> = {
  spouse: [
    "{npc} smiles and takes your hand. \"There you are. I was starting to worry.\"",
    "{npc} brushes the road dust off your shoulder. \"Home at last. Sit, before you fall over.\"",
    "\"Back in one piece, I see.\" {npc} looks you over twice to be sure.",
  ],
  child: [
    "{npc} grins. \"Don't work yourself to death out there. Someone has to inherit all this.\"",
    "\"I did as you taught me,\" {npc} says, a little proudly. \"Mostly.\"",
  ],
  parent: [
    "{npc} looks at you the way only a parent can. \"Eat something. You look thin.\"",
    "\"My child.\" {npc} straightens your collar. \"Your grandfather would be proud. Probably.\"",
  ],
  sibling: [
    "{npc} rolls their eyes. \"Oh, it's you. Still the favourite, I suppose?\"",
    "\"Brother, sister, lord, whatever you are this week,\" {npc} says, grinning. \"What do you need?\"",
  ],
};
export const KIN_LITTLE_ONES = "\"The little ones ask after you every night.\"";
export function kinGreeting(rel: KinRelation | null, seed: number, littleOnes: boolean): string {
  if (!rel) return FOLK_GREETING;
  const pool = KIN_GREETINGS[rel];
  const line = pool[((seed % pool.length) + pool.length) % pool.length];
  return rel === "spouse" && littleOnes ? `${line}\n\n${KIN_LITTLE_ONES}` : line;
}
export interface FamilyMemberSnapshot {
  id: string;
  name: string;
  ageDays?: number;
  child?: boolean;
  // Married in from this settlement (an Elder's kin).
  from?: string;
}
export interface FamilySnapshot {
  name: string;
  gen: number;
  spouse?: FamilyMemberSnapshot;
  betrothed?: string;
  courting: { name: string; points: number; need: number }[];
  children: FamilyMemberSnapshot[];
  parents: FamilyMemberSnapshot[];
  siblings: FamilyMemberSnapshot[];
  // Heir order (names with their relation), first = the heir.
  heirs: string[];
}
export function sanitizeFamily(raw: unknown): HeroFamilyData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.selfId !== "string" || r.selfId.length > 80) return undefined;
  const str = (v: unknown) => (typeof v === "string" && v.length <= 80 ? v : undefined);
  const out: HeroFamilyData = { selfId: r.selfId, gen: typeof r.gen === "number" && r.gen >= 1 ? Math.floor(r.gen) : 1 };
  if (str(r.name)) out.name = str(r.name);
  if (Array.isArray(r.parents)) out.parents = r.parents.filter((x): x is string => typeof x === "string" && x.length <= 80).slice(0, 2);
  if (str(r.spouse)) out.spouse = str(r.spouse);
  if (str(r.spouseName)) out.spouseName = str(r.spouseName);
  const b = r.betrothed as Record<string, unknown> | undefined;
  if (b && str(b.key) && str(b.name)) out.betrothed = { key: b.key as string, name: b.name as string };
  if (str(r.kinOf)) out.kinOf = str(r.kinOf);
  if (str(r.spouseKin)) out.spouseKin = str(r.spouseKin);
  if (typeof r.lastBirthTick === "number" && Number.isFinite(r.lastBirthTick)) out.lastBirthTick = r.lastBirthTick;
  if (typeof r.since === "number" && Number.isFinite(r.since) && r.since > 0) out.since = r.since;
  if (str(r.house)) out.house = str(r.house);
  return out;
}
export function sanitizeHeroLife(raw: unknown): HeroLifeData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const pack: Partial<Record<PackGood, number>> = {};
  for (const g of PACK_GOODS) {
    const v = num((r.pack as Record<string, unknown> | undefined)?.[g], 0, 9999, 0);
    if (v > 0) pack[g] = Math.floor(v);
  }
  const skills: Partial<Record<HeroSkill, number>> = {};
  for (const k of HERO_SKILLS) {
    const v = num((r.skills as Record<string, unknown> | undefined)?.[k], 0, 1e6, 0);
    if (v > 0) skills[k] = v;
  }
  const flags: Record<string, number> = {};
  if (r.flags && typeof r.flags === "object") {
    for (const [k, v] of Object.entries(r.flags as Record<string, unknown>)) if (typeof v === "number" && Number.isFinite(v) && k.length < 80) flags[k] = v;
  }
  const builds = Array.isArray(r.builds)
    ? (r.builds as Record<string, unknown>[]).filter((b) => b && (b.kind as string) in PERSONAL_BUILDS && Number.isInteger(b.x) && Number.isInteger(b.y))
        .slice(0, PERSONAL_BUILD_MAX).map((b) => ({ kind: b.kind as PersonalBuild, x: b.x as number, y: b.y as number }))
    : [];
  const family = sanitizeFamily(r.family);
  const energy = typeof r.energy === "number" ? { energy: num(r.energy, 0, ENERGY_MAX, ENERGY_MAX) } : {};
  const water = typeof r.water === "number" ? { water: Math.floor(num(r.water, 0, WATER_CAN_CHARGES, WATER_CAN_CHARGES)) } : {};
  const conversations=(Array.isArray(r.conversations)?r.conversations:[]).slice(-32).flatMap(raw=>{
    if(!raw||typeof raw!=='object')return [];const row=raw as {npc?:unknown;memory?:unknown},memory=cleanTalkMemory(row.memory);
    return typeof row.npc==='string'&&row.npc.length<=160&&memory?[{npc:row.npc,memory}]:[];
  });
  const wardrobe = sanitizeWardrobe(r.wardrobe);
  const meals = sanitizeMeals(r.meals), coach = sanitizeCoach(r.coach);
  return { ...(coach ? { coach } : {}), ...(r.partyLife?{partyLife:cleanPartyLife(r.partyLife)}:{}), ...(conversations.length?{conversations}:{}), ...(meals ? { meals } : {}), pack, food: num(r.food, 0, NEED_MAX, NEED_MAX), rest: num(r.rest, 0, NEED_MAX, NEED_MAX), ...energy, ...water, skills, flags, builds, ...(family ? { family } : {}), ...(wardrobe ? { wardrobe } : {}) };
}

// Solo opening (2026-11-20): the Solo goal track's gather target and the lone bandit scout that gives a campless
// Solo hero some pressure (one per day from SOLO_SCOUT_FIRST_DAY, spawned SOLO_SCOUT_DIST_TILES from the hero).
export const SOLO_GATHER_WOOD = 15;
export const SOLO_GATHER_ROCK = 8;
export const SOLO_SCOUT_FIRST_DAY = 2;
export const SOLO_SCOUT_DIST_TILES = 6;
export const SOLO_SCOUT_KIND = "banditClubman";
