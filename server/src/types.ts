import type { TradeGood } from "@colony/shared/protocol";
import type {PartyLife} from '@colony/shared/partyLife';
import type {TalkMemory,Persona} from '@colony/shared/llmTalk';
// types.ts: Shared interfaces and type aliases for the server simulation.
// Split out of index.ts (ROADMAP "Server module split"); behaviour unchanged.
import type { VillagerTrait } from "@colony/shared/village";
import type { Wardrobe } from "@colony/shared/winter";
import type { MealBuffState } from "@colony/shared/cooking";
import type { Profession } from "@colony/shared/progression";
import type { WorkType } from "@colony/shared/work";
import type { HeroFamilyData, HeroSkill, PackGood, PersonalBuild } from "@colony/shared/herolife";
import type { WebSocket } from "ws";
import type {
  ColonistKind, Stance, FormationShape, HeroClass, MobKind, BossTier, HungerMark, GateLock, WildlifeKind, ArmyOrder,
  Difficulty, TileType, SiegeKind, Equipment, GearItem, HeroStats, SpellId, EquipSlot, FightKind, FightSnapshot,
  SiteFaction,
} from "@colony/shared/protocol";
import type { snapshotWorld } from "./saves.js";

export interface Player {
  // Playing on the computer the server runs on (access.ts): may load, save and replace the world.
  isHost: boolean;
  // This page load's token (rejoin.ts): a dropped connection that comes back with it takes this player's place.
  session?: string;
  combatRttMs?:number;
  // Death cost (COMBAT-DEPTH doc): until this cycleTick the hero is battle-worn (smaller stamina pool).
  woundedUntil?: number;
  // Clans: the clan this session plays for (state.ts `clans`; 0 = the default shared colony).
  clan: number;
  // Forts phase A: the ownerVersion of the last `siteTiles` this player was sent.
  siteTilesVersion?: number;
  // Clans: the clanTilesVersion of the last `clanTiles` this player was sent.
  clanTilesVersion?: number;
  // Forts phase D: the relationsVersion of the last `relations` this player was sent.
  relationsVersion?: number;
  // Forts phase D2: the quests version / tick of the last `quests` this player was sent.
  questsVersion?: number;
  questsSentTick?: number;
  id: string;
  x: number;
  y: number;
  color: number;
  hp: number;
  input: { dx: number; dy: number };
  // Client-side prediction: the last input sequence number received, and the speed (px / s) the sim last moved by.
  inputSeq?: number;
  inputRecvAt?: number;
  moveSpeed?: number;
  socket: WebSocket;
  attackCooldownTicks: number;
  poisonTicksRemaining: number;
  poisonDamagePerTick: number;
  // Killed while no Town Center stood: no respawn until one is (re)built (see respawnDeadPlayers).
  dead: boolean;
  // Village life phase 5: dead and waiting for the player to pick an heir (people.ts onHeroDeath / handleChooseHeir).
  heirPending?: boolean;
  // Q4.16: down but not dead (downed.ts); `dead` is true too. `until`: rises / bleeds out / can escape. `rescuers`: colonist ids.
  downed?: { kind: "wounded" | "robbed" | "captured"; since: number; until: number; bleeding?: boolean; camp?: string; rescuers?: string[] };
  // Hero phases 1-2: the persistent profile (gear, inventory, XP) this session plays as: the ws URL's
  // `?profile=` (the client's stored id), else "default". Several sessions with one key share it.
  profileKey: string;
  // heroProfile.version last sent in this player's snapshot (-1 = send it on the next one).
  profileSentVersion: number;
  // Q3b.6: the clan renown last sent with the profile (a change resends it).
  renownSent?: number;
  // Hero phase 3: heroRosterVersion last sent as snapshot `heroes` (-1 = send it on the next one).
  heroesSentVersion: number;
  // Strategy mode phase 1: the free camera's view rect (px, centre + half extents) while the player is in
  // strategy mode, else null (see handleSetView); big-world snapshot culling also keeps what is inside it.
  view: { x: number; y: number; halfW: number; halfH: number } | null;
  viewSetAt: number;
  // Strategy mode phase 3: regimentOrder rate limit (REGIMENT_ORDER_MAX_PER_S per one-second window).
  orderWindowAt: number;
  orderWindowCount: number;
  // Q4b.2: on the road with their host (hostTravel.ts); `dead` is set as well.
  onRoad?: boolean;
  // Q4c.3 the boats last sent to this player (index.ts), as JSON.
  boatsSent?: string;
  beastsSent?: string;
  // Q4b.3: the tick a battle on the world map set them down.
  battleAt?: number;
  // Creative mode: this player takes no damage (creativeSet godmode).
  creativeGod?: boolean;
  // World streaming phase 4: connected with `?chunks=1` (takes a chunked welcome on streamed worlds).
  chunked?: boolean;
  // Delta snapshots: connected with `?delta=1` (snapshotDelta.ts; what this connection was last sent).
  delta?: import("./snapshotDelta.js").PlayerDeltaState;
  // Stardew phase 5c (interiors.ts): inside a prefab building's interior (transient, never saved). x / y are
  // interior px; the world x / y stay at the door. Not set = in the world.
  adventureAllyId?:string;
  adventureSneak?:boolean;
  interior?: PlayerInterior;
  // Interiors: the tick of the last bump-enter attempt / exit (INTERIOR_BUMP_COOLDOWN_TICKS).
  interiorBumpTick?: number;
  // Inventory 2026-11-26 (groundItems.ts): the last snapshot `ground` JSON sent, and the key it was built for.
  groundSent?: string;
  groundKey?: string;
}
export interface PlayerInterior {
  // The building's anchor "x,y" (also its chest key), tile and level when entered.
  key: string;
  tx: number;
  ty: number;
  tile: number;
  level: number;
  templateId: string;
  // Gap closure G5: the layout (interiorVariantFor) and the storey (0 ground, 1 upstairs).
  variant: number;
  storey: number;
  x: number;
  y: number;
  // Last `interior` view JSON sent (resent only on change) and the next refresh tick.
  sent: string;
  nextRefresh: number;
  // Last `interiorNpcs` JSON sent.
  npcSent?: string;
}
export interface TileCoord {
  x: number;
  y: number;
}
// Village life phase 1: the person behind a colony unit. Born = cycleTick of birth (adults from before the
// game get a negative one); home = the house / Town Center / Keep tile they sleep in (-1 = none yet);
// parents = colonist ids. Missing on non-people (heroes, engines, wagons, levies, clergy, summons).
// One station on a worker's round (server/src/rounds.ts); `left` keeps part-done timed work, `seen` the last visit.
export interface RoundStop { x: number; y: number; k: import("@colony/shared/protocol").ColonistKind; seen: number; left?: number }
export interface Person {
  // Rounds: the stations covered (including the current post), when they arrived, kept-to-one-station, and the
  // day's workload tallies with how many days running they were swamped / quiet.
  round?: RoundStop[];
  since?: number;
  solo?: boolean;
  samples?: number;
  pressed?: number;
  slack?: number;
  swamped?: number;
  quiet?: number;
  llmTalk?:TalkMemory;
  // NPC talk v2: stable personality (llm/persona.ts), created lazily on first typed talk; missing on old saves.
  persona?:Persona;
  name: string;
  born: number;
  homeX: number;
  homeY: number;
  parents?: string[];
  child?: boolean;
  origin?: "start" | "born" | "immigrant" | "rescued" | "migrated";
  // Progression tree phase 2: XP per profession (one point a second at work; shared WORKER_XP_LEVELS). Saved with
  // the colonist.
  xp?: Partial<Record<Profession, number>>;
  // Q3.15: work-speed head start the hero taught, by work type (work.ts taughtBonus fades it as xp grows).
  taught?: Partial<Record<WorkType, number>>;
  // Family (docs PLAN-family-and-succession.md): the spouse's person id (a colonist id or a hero's family selfId),
  // the human settlement this person married in from, and hero-skill XP inherited from a hero parent at birth.
  spouse?: string;
  kinOf?: string;
  talent?: Partial<Record<HeroSkill, number>>;
  // Couples (2026-11-06): the partner's colonist id (people.ts settlementCouples; missing on old saves = unpaired,
  // paired at the next dawn) and the cycleTick of this person's last child (COUPLE_BIRTH_COOLDOWN_DAYS).
  partner?: string;
  lastBirthTick?: number;
  // Modular building phase 4 (work.ts): work priorities by work type, 0 = off, 1-4 (manual mode). Missing type =
  // the default (shared/src/work.ts); in default mode only 0 (off) matters. Missing on old saves = all defaults.
  work?: Partial<Record<WorkType, number>>;
  // F6 (work.ts handleWorkJob): the job the player gave this person: it comes first, they take no post of another kind,
  // and the town's need (F4) does not send them elsewhere. Missing = they see to it themselves.
  job?: WorkType;
  // Phase 4: put on its current post by the work priorities (may leave it for a better job); missing = assigned
  // (an old save's worker, or placed by hand): keeps the post while its work type is not off.
  byPriority?: boolean;
  // Gap closure G3 (work.ts assignWorkerTo): put on its post by hand. Pinned: never leaves it for a better job and is
  // never displaced by priorities; cleared when it leaves the post (Unassign, work type off, post gone).
  pinned?: boolean;
  // Winter (server/src/winter.ts): the garments this person wears (shared/src/winter.ts; missing = none, old saves).
  wardrobe?: Wardrobe;
  // Village people (server/src/village.ts): a named villager's trait and memory of the hero (missing = not named).
  village?: VillagerMemory;
  // NPC stats (server/src/personStats.ts): Intelligence / Strength / Spirit, traits, passion, growth. Missing on old
  // saves until the load rolls them.
  stats?: import("@colony/shared/npcStats").PersonStats;
}
// Village people: one named villager's opinion of its clan's hero and what moved it. Day fields are game days.
export interface VillagerMemory {
  trait: VillagerTrait;
  opinion: number;
  // Q7.14: the big things in their life (lifeEvents.ts), oldest first.
  life?: import("./lifeEvents.js").LifeEvent[];
  // sorry: the hero has apologised for this one.
  reasons: { d: number; text: string; day: number; sorry?: boolean }[];
  // Dawns in a row at or below VILLAGE.LEAVE_AT.
  lowDays?: number;
  giftDay?: number;
  rescueDay?: number;
  braveDay?: number;
  braveGain?: number;
  joinDay?: number;
  // The last day the hero shared a meal with them / helped with their work (once a day each).
  mealDay?: number;
  helpDay?: number;
  askedDay?: number;
  mourningUntil?: number;
  // Q7.13 moods (moods.ts): what happened lately ([on the mood, words, until day]), dawns spent very low, and the burst of
  // high spirits (ticks).
  moods?: [number, string, number][];
  sadDays?: number;
  burstUntil?: number;
  burstNext?: number;
  // Heroes (profile keys) who have comforted them in this mourning.
  comfortedBy?: string[];
  // A thank-you greeting is due (after a rescue / a finished request).
  thanks?: boolean;
  // Relationships: [colonist id, bond -100..100] (friends at VILLAGE.FRIEND_AT+, rivals at RIVAL_AT-), at most
  // VILLAGE.BOND_SLOTS; missing = none. friendNear: a friend was close at the last slow pass (colony happiness).
  bonds?: [string, number][];
  friendNear?: boolean;
  // Romance (romance.ts): sweetheart's colonist id and since when; wedding day; the hero last spoke to them (a hero's
  // spouse); dawns in a row a marriage has been at rivals' level; widowed on.
  sweetheart?: string;
  sweetSince?: number;
  marriedDay?: number;
  heroTalkDay?: number;
  badDays?: number;
  widowedDay?: number;
  // Talk (talkDeals.ts): opinion earned by talking today and for what; the last lead given, and those given before;
  // what the hero has tried to talk them into today; when they last let themselves be asked to stay.
  talkDay?: number;
  talkGain?: number;
  talkFor?: string[];
  leadDay?: number;
  leadsTold?: string[];
  askedToday?: { day: number; what: string[] };
  stayedDay?: number;
}
// Village life phase 3: a villager training at a unit building (becomes `kind` there when ticksLeft hits 0).
// Old saves only (training is instant since 2026-12-11): a trainee still in training finishes on the next tick.
export interface Training {
  tx: number;
  ty: number;
  kind: ColonistKind;
  level: number;
  ticksLeft: number;
  ticksTotal: number;
  // Basic militia trained without gear (none was taken from the stock: nothing to refund).
  unarmed?: boolean;
  // Basic militia take whatever T1 gear is in stock: the tiers actually taken (0 = none). Missing on older saves:
  // then `unarmed` means neither and its absence means both.
  weaponTier?: number;
  armourTier?: number;
  // Queued past the building's training places (TRAIN_SLOTS_PER_LEVEL x level): the clock waits (missing = training).
  waiting?: boolean;
}
export interface Colonist {
  // A healer hired at a tavern: takes orders though no church is theirs.
  hiredHealer?: boolean;
  partyCastId?:string;
  partyOrder?:'follow'|'hold'|'retreat';
  watch?:{x:number;y:number;zoneId:number};
  watchXp?:number;
  adventureOwner?:string;
  adventureRetreat?:boolean;
  // Followers (followers.ts): the hero profile key this unit follows (saved; missing = not following), and a follower
  // that fell back from a fight inside a building (not going in again until mended).
  follow?: string;
  followRest?: boolean;
  // Q4.2 (followers.ts stepArmyMarch): the hero profile key whose army this unit marches with as a regiment (saved;
  // missing = it stays where it is). A follower (`follow`) never has it.
  marchWith?: string;
  // Q4.7: the Town Center (its id) whose garrison this soldier is in.
  garrison?: string;
  // Companions section 2 (followers.ts): a follower knocked out at 0 HP (never killed): the hero profile it followed
  // and the own Church it lies in (null: none yet). Such a unit is off the map, held in followers.ts (saved).
  knockedOut?: { owner: string; church: { x: number; y: number } | null };
  // A revived follower's reduced stats until cycleTick `until`: max HP `cap` (of `base`), damage x0.75 (party.ts).
  recover?: { until: number; base: number; cap: number };
  id: string;
  kind: ColonistKind;
  person?: Person;
  meal?: { dish: import("@colony/shared/cooking").DishId; until: number }; // Q7.1 (troopMeals.ts)
  training?: Training;
  // Village life phase 4: a civilian called to arms (people.ts levy) fights as militia until untilTick, then goes
  // back to its old job (kind + post) if it survives.
  // `raid`: they took up spears by themselves against a raid, and stand down when it is over.
  callUp?: { kind: ColonistKind; postX: number; postY: number; untilTick: number; raid?: boolean };
  postX: number;
  postY: number;
  x: number;
  y: number;
  state: string;
  path: TileCoord[];

  timberLoad?: number;
  targetResourceX: number;
  targetResourceY: number;
  chopTicksRemaining: number;
  idleCooldown: number;

  growTicksRemaining: number;
  harvestTicksRemaining: number;

  hp: number;
  maxHp: number;
  attackCooldownTicks: number;
  targetMobId: string | null;
  repathCooldown: number;

  sheltering: boolean;
  // Night shelter: a house tile, or the Town Center when homeTileX < 0. Reset each dawn.
  shelterAssigned: boolean;
  homeTileX: number;
  homeTileY: number;

  castleLevel: number;
  // The settlement (Town Center, "x,y" resourceKey) this unit counts toward. Set at spawn to the Town
  // Center nearest its post; old saves get it on load; settlementOf re-homes it if that Town Center fell.
  settlementId: string;
  // Clans: owning clan (missing = 0). Set at spawn from the post tile's clan (clanIdAt).
  clan?: number;

  healTargetType: "player" | "colonist" | null;
  healTargetId: string | null;

  rallyTileX: number;
  rallyTileY: number;
  // Exact pixel point inside the rally tile (a formation slot isn't a tile center, and two slots of
  // a diagonal formation can share one tile). See returnToRally.
  rallyX: number;
  rallyY: number;

  // Only read by updateGuardColonist (see STANCE_ALERT_RANGE_TILES / LINE_LEASH_TILES).
  stance: Stance;
  // Regiments: the formation order (commandMove.squad) this unit last marched under; its squadmates
  // march at one pace (updateSquadMarch). Missing / null: no squad (old saves, single-unit moves).
  squadId?: string | null;
  // Camp hearths: the siteId of the hearth this soldier is attacking (commanded or aggressive pick).
  targetHearthId?: string | null;
  // Strategy mode phase 4 (regimentSettings): hold fire, skirmish, cycle charge, formation shape.
  holdFire?: boolean;
  skirmish?: boolean;
  cycleCharge?: boolean;
  shape?: FormationShape;
  // Armour & weapons: the tier (0-3) taken from the stock when this unit spawned (EQUIPPED_KINDS only).
  // Missing in old saves = 0 (unequipped, today's stats).
  armourTier?: number;
  weaponTier?: number;
  // Q3b.2: the condition (1..99) of the worn armour / weapon this unit took (from the stock or the party pack);
  // missing = as new (100). Goes back to the stock with the piece.
  armourCond?: number;
  weaponCond?: number;
  // A basic militiaman trained with no weapon or armour: fists and clubs (UNARMED_MILITIA_DAMAGE_MULT), no armour.
  unarmed?: boolean;
  // Soldier levels (soldierLevels.ts, SOLDIER_XP_LEVELS): total soldier XP. Missing (old saves, non-soldiers) = the
  // start of the post's troop level; set on the first drill pass.
  soldierXp?: number;
  // Q4.9: the troop line it was raised in (hired from a town; shared troopLines.ts): name, promotions, damage, speed.
  line?: import("@colony/shared/troopLines").TroopLineId;
  // Q3.4 upkeep (armyUpkeep.ts): dawns running a soldier went unfed, and (your own trained soldiers; a mercenary's
  // count is townLedger.ts Hired.unpaid) unpaid. Missing = 0.
  unfedDays?: number;
  // Q4b.5: an archer whose army ran out of ammunition (set each dawn away, armyUpkeep.ts).
  noAmmo?: boolean;
  unpaidDays?: number;
  // Hero phase 3: heroes only (kind "hero"). The colonist id is the hero's stable id (profile "hero:<id>",
  // which holds its XP / level / equipment). Missing on every other unit and in old saves.
  heroClass?: HeroClass;
  heroName?: string;

  poisonTicksRemaining: number;
  poisonDamagePerTick: number;

  // Hunter: the animal it is stalking/shooting (reserved via Wildlife.reservedBy). Hunter/forager:
  // the meat/fruit carried back to the hut, deposited on arrival.
  targetWildlifeId: number | null;
  carryAmount: number;

  // Builder: resourceKey of the construction site it is assigned to (see updateBuilder).
  buildSiteKey: string | null;
  // Builder: resourceKey of the damaged building it is repairing (see planRepair). Missing in old saves.
  repairKey?: string | null;
  // Farmer touring its Barn's plots (movement only): current plot key, ticks left working there, next plot index.
  farmPlotKey?: string | null;
  farmTouring?: boolean;
  farmDwellTicks?: number;
  farmNextIdx?: number;
  // Farmhand: length of the current produce cycle (chopTicksRemaining counts it down), for the art stage.
  cycleTicksTotal: number;
  // Forts phase E: trader wagons only (kind "wagon"; postX / postY = its Trading Post). Saved with the colonist.
  wagon?: WagonState;
  // World streaming phase 3: travelling abstractly with a far wagon convoy (the wagon and its escort): no chunk
  // anchor, no updateColonist; wagons.ts moves it. Missing = a normal unit.
  ghost?: boolean;
  // Q4c.4 the id of the boat it is on (sailing.ts moves it with the boat). The boat's own list is what is saved.
  aboard?: string;
  // Forts phase F: a vassal's levy (vassals.ts): the settlement it came from, the garrison mob kind it turns
  // back into at home, and true once it marches home (no orders then). Saved with the colonist.
  // Creative mode: spawned from the creative panel (never respawns, no death toast); a dummy stands still and
  // never acts; creativeTarget is a forced / auto-picked colonist ("c") or wildlife ("w") target.
  creativeSpawned?: boolean;
  creativeDummy?: boolean;
  creativeTarget?: { type: "c" | "w"; id: string; forced: boolean };
  levyOf?: string;
  levyKind?: MobKind;
  levyHome?: boolean;
}
// Q3.0b (REGIONS-PLAN.md section 3): who owns a town, regiment, caravan (and later host, camp, ship). `clan` is the
// owning clan; `profile` the player (Player.profileKey) who made it, when one did: co-op players of one clan share
// what it owns, profile only records whose it was. null = no player clan owns it (an independent NPC town).
// A steward has no owner of its own: it is its town's (owner of whatever it is on).
// PENDING James's decision (QUEUE-2026-12-19.md Q3.0b): what happens when one player's hero dies in a town shared
// with another player. Nothing reads owner.profile yet, so no rule is applied; do not invent one here.
export type Owner = { clan: number; profile?: string } | null;
// A reference to a town: SiteState.id ("settlement:..." / fort ids) or TownCenter.id ("tc:<n>").
export type TownRef = string;
// Forts phase E (wagons.ts). dest = "s:<siteId>" (settlement) or "t:<x>,<y>" (own Town Center); route = the
// outbound path from the post (the way home walks it backwards); cargo = goods loaded, value = their base
// gold value; proceeds = gold / goods bought, carried home; waitUntil = end of unloading.
export interface WagonState {
  // Q3.0b: the wagon colonist's clan (= its Trading Post's), set when the wagon is made.
  owner: Owner;
  level: number;
  leg: "home" | "out" | "unload" | "back" | "camp";
  dest: string;
  destName: string;
  route: TileCoord[];
  danger: number;
  cargo: Partial<Record<ResourceKey, number>>;
  value: number;
  proceeds: Partial<Record<ResourceKey, number>>;
  waitUntil: number;
  // The leg to resume after a night camp.
  resume?: "out" | "back";
  alertTick?: number;
  // Fled home (escort wiped): full speed.
  fleeing?: boolean;
  // World streaming phase 3: far from everyone, the leg is dice-resolved (wagons.ts stepAbstractWagon): the convoy
  // ghost-steps along the path (acc = tiles owed, walked = tiles walked, hp = the convoy's hp when it went
  // abstract); a `delayUntil` roll holds it before arrival.
  abstract?: { acc: number; walked: number; hp: number; delayUntil?: number };
}
// One Trading Post (key "x,y"): auto-send, the wagon's id, when a lost wagon may be replaced, the last game day
// a trip left, and the level its roster was last set up for.
export interface TradingPostState {
  auto: boolean;
  wagonId: string | null;
  rebuildAtTick: number;
  lastTripDay: number;
  tripsToday: number;
  level: number;
  clan: number;
  // Towns window: the route the player chose (a destination id and the one good to carry; unset = best found).
  dest?: string;
  good?: TradeGood;
  // The last finished trade (panel status, tests): destination, gold earned, goods bought, relation gained.
  lastTrip?: { dest: string; sold: Partial<Record<ResourceKey, number>>; gold: number; bought: Partial<Record<ResourceKey, number>>; relation: number };
  // Q4.6: the road of the last trip (tiles x, y, x, y...), its danger score, the last finished trips and all gold brought home.
  road?: { dest: string; route: number[]; danger: number };
  trips?: import("@colony/shared/towns").CaravanTrip[];
  earned?: number;
}
// "building": any damageable non-Town-Center building, keyed by its tile ("x,y"), walls included
// (a wall is only targeted to breach it; see pickBuildingTarget).
export type MobTargetType = "colonist" | "player" | "townCenter" | "building";
export interface Mob {
  // Q4c.7 a pirate on a deck: its ship's id (seaFight.ts). Not saved: the ship knows its crew.
  deck?: string;
  llmTalk?:TalkMemory;
  // Worker shops phase B: a visitor come to shop (visitors.ts drives it instead of updateMob).
  visitor?: VisitorState;
  id: string;
  kind: MobKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  path: TileCoord[];
  repathCooldown: number;
  targetType: MobTargetType | null;
  targetId: string | null;
  attackCooldownTicks: number;
  damage: number;
  speed: number;
  range: number;
  melee: boolean;
  lastDamagedTick: number;
  healCooldownTicks: number;
  // Caller role (darkShaman): ticks until its next summon; a summoned mob names the shaman that called it (it vanishes with it).
  summonCooldownTicks?: number;
  summonedBy?: string;
  isDeserter: boolean;
  deserterActive: boolean;
  deserterSinceTick: number;
  // World-gen POI guardians (ruins + encampments share one mechanic). siteId links every
  // guardian at the same site; null for night-wave mobs and deserters. Dormant (guardianActive
  // false) guardians do nothing in updateMob until any one of their site is damaged.
  siteId: string | null;
  siteKind: PoiSiteKind | null;
  guardianActive: boolean;
  // Phase 5 bosses (the Castle Ruin's Ogre Warlord, mini-boss pack leaders); missing on every other
  // mob and in old saves. bossSighted: the one-off "sighted" toast has fired for it.
  boss?: BossTier;
  bossSighted?: boolean;
  // Raid-wave group (see raidGroups). While groupId is set the mob is driven by updateRaidGroups,
  // not by updateMob's per-mob targeting; passive is true until its group turns aggressive.
  groupId: string | null;
  passive: boolean;
  // Regiments: the raid group this mob marched in, kept after its group breaks up so its ranged /
  // casters still know their front rank (see regimentFrontDistance). Missing for non-raid mobs.
  regimentId?: string | null;
  // Raid cap: the clan whose nightly raid this mob belongs to (see RaidGroup.raidClan); kept after its group breaks up.
  raidClan?: number;
  // Monster tactics (see the "Monster tactics" block); missing on most mobs and in old saves.
  //   flank - walking a flanking arc (flankWaypoints) round the enemy line to flankTargetId (a soldier)
  //   rout  - fleeing toward its regiment's home;  leave - a routed raider walking off the map (fleeX/Y)
  tactic?: "flank" | "rout" | "leave" | null;
  flankWaypoints?: { x: number; y: number }[];
  flankTargetId?: string | null;
  flankUntilTick?: number;
  // Set once a flank delivered it to its target (never sent round again; the "flankStrike" event).
  flanker?: boolean;
  fleeX?: number;
  fleeY?: number;
  leaveUntilTick?: number;
  // Hunger mark (HungerMark.None for ordinary mobs); see the HUNGER_* constants and markedMob* helpers.
  mark: HungerMark;
  // Gorrath: tick its one-off wounded fury ends (0 = never triggered; it triggers once per mob).
  furyUntilTick: number;
  // Rux: the target it has already feinted at, and the tick its current feint ends.
  feintTargetId: string | null;
  feintUntilTick: number;
  // Vhorrun: tick its withdrawal ends, and the point it backs away from meanwhile.
  withdrawUntilTick: number;
  withdrawFromX: number;
  withdrawFromY: number;
  // Building / Town Center targets: the tile to attack from, chosen by pickBuildingTarget (the route
  // there is known to be walkable). Only used while approachFor equals targetId; missing in old saves.
  approachFor?: string | null;
  approachX?: number;
  approachY?: number;
  // Scale pass: the mob's rolled size (MOB_SIZE_RANGE, see applyMobSize); missing = 1 (old saves too).
  scale?: number;
  // Forts phase B stage 2, site-guardian leash: its post (spawn point; leash home for non-fort sites), the
  // tick its walk home stops ignoring targets (set = walking home), and the last tick a hostile was near.
  postX?: number;
  postY?: number;
  leashReturnUntilTick?: number;
  leashCalmSinceTick?: number;
  // Forts phase C: a human settlement's cosmetic worker (never a guardian: stays dormant, never fights),
  // walking between work tile A and shelter tile B (tile indices); leg 0 = to A.
  // Creative mode: a neutral unit (settlement folk without a settlement): stands passive and is never picked
  // by soldiers / towers until creative "allow attacking neutrals" is on or it is hit; dummies never wake.
  creativeNeutral?: { dummy: boolean; awake: boolean };
  siteWorker?: SiteWorkerRole;
  workA?: number;
  workB?: number;
  workLeg?: number;
  workWaitUntilTick?: number;
  // Forts phase G (warbands.ts): a member of a wandering warband on the move (warbands.ts drives it, not
  // updateMob, until the warband settles or turns to fight).
  warbandId?: string;
  // Difficulty scaling (threat.ts): a raid / warband captain (tougher, bigger), and a roaming prowler / road
  // ambusher (prowlers.ts; its siteId is the pack id "prowl:...", siteKind "ruin" for the leash).
  captain?: true;
  prowl?: ProwlKind;
  // Q3b.1 corpse looting: the weapon / armour this mob wears (tier 0 = none) and each piece's condition (1..100),
  // rolled on first use from MOB_LOOT_TABLE (mobLoot.ts rollMobGear); null = wears nothing. Missing until then and in old saves.
  gear?: MobGear | null;
  // Q3b.3 (bandLoot.ts): the band this mob belonged to once its warband broke up (`w:<warband id>`), so the loot the
  // band took stays with its members.
  band?: string;
  // Q4b.3: its band met a host on the world map: it goes for the host over the whole field (mobs.ts aggroTiles).
  fieldBattle?: boolean;
}
// Q3b.4: weaponTaken / armourTaken = a piece the mob swapped in from its band's loot (whose it was, BodyGearPiece.taken).
// Q3b.5 (mobLoot.ts): extra = pieces it carries besides what it wears (a spare, a rare piece), onto its body on death.
export interface MobGear { weaponTier: number; armourTier: number; weaponCond: number; armourCond: number; weaponTaken?: string; armourTaken?: string; extra?: import("@colony/shared/protocol").BodyGearPiece[] }
export type ProwlKind = "wolves" | "bandits" | "ambush";
// Ruins and encampments are the small scattered sites; "castleRuin" is the one Castle Ruin and
// "miniBoss" a mini-boss pack (ROADMAP Phase 5). All share the dormant-until-provoked wake mechanic.
// Forts phase B: "fort" = a stamped NPC fort (a SiteState in `sites`, keyed by the mobs' siteId).
export type PoiSiteKind = "ruin" | "encampment" | "castleRuin" | "miniBoss" | "fort";
// ---- Forts phase B (PLAN-forts-diplomacy-moats.md §2, §8): stamped NPC fort sites ----
// Stage B (2026-11-26): an open id (the templates are data: server/data/sites/*.json + user/). Check one at run
// time with isSiteTemplateId (siteTemplates.ts); the built-ins the code names are BUILTIN_SITE_TEMPLATE_IDS.
export type SiteTemplateId = string;
export interface SiteTemplate {
  id: SiteTemplateId;
  faction: SiteFaction;
  // "Palisade" / "Stockade": the site name is "<picked name> <label>".
  label: string;
  names: string[];
  // ASCII grid (legend SITE_TEMPLATE_TILES, shared/src/siteTemplates.ts) at the MAX tier; `tiers` is a same-size grid giving, per
  // non-"." cell, the tier (digit 1-4) that adds it. Rows must all have the same length.
  rows: string[];
  tiers: string[];
  maxTier: number;
  startTier: number;
  // Garrison at the start tier (kind -> count).
  garrison: Partial<Record<MobKind, number>>;
  // Starting stockpile (looted in part on clearing, stage 2).
  stock: Partial<Record<ResourceKey, number>>;
  // Rebuild-the-keep cost (capture, stage 3).
  rebuildCost: Partial<Record<ResourceKey, number>>;
  // Forts phase C: per-template symbol overrides on top of SITE_TEMPLATE_TILES (stone walls, houses, ...),
  // the cosmetic workers (spawned while awake) and the noun of the sighting toast ("village").
  symbols?: Record<string, TileType>;
  workers?: Partial<Record<SiteWorkerRole, number>>;
  noun?: string;
}
// Forts phase C: a human settlement worker's walk loop (farm plots / ore / church and back).
// Gap closure G7: "herald" = the settlement's quest giver (stands at the template's quest slot "q", never walks off).
export type SiteWorkerRole = "farm" | "mine" | "priest" | "herald";
export interface SiteState {
  // Q7b.27: luxury items sold here today (jewellery.ts).
  jewelsSold?: { day: number; n: number };
  // Q7.4: fish sold here today, by kind (fishing.ts).
  fishSold?: { day: number; n: Record<string, number> };
  // = the mobs' siteId (and the hearth's); num = its owner-map site number (ownerSiteIds index + 1).
  id: string;
  num: number;
  // Human settlements (phase C) are kind "fort" too (same stamper / hearth / leash / capture code),
  // told apart by faction "human".
  kind: "fort";
  faction: SiteFaction;
  template: SiteTemplateId;
  name: string;
  // Template rectangle (tiles, inclusive); the reserved grounds add `apron` tiles around it.
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  apron: number;
  keepX: number;
  keepY: number;
  // Leash centre / muster point: a yard tile next to the keep.
  homeX: number;
  homeY: number;
  // Growth stage (phase G grows it; the stamper lays the template's cells up to this tier).
  tier: number;
  growthTick: number;
  // Dormancy (stage 2): simulated while a colony unit is within SITE_AWAKE_RADIUS_TILES.
  awake: boolean;
  lastSimTick: number;
  provoked: boolean;
  stock: Partial<Record<ResourceKey, number>>;
  // Garrison: kind -> count it is stamped / refilled with, its max, and the living members' mob ids.
  garrisonRoster: Partial<Record<MobKind, number>>;
  garrisonMax: number;
  garrison: string[];
  // Mob ids doing the cosmetic yard walks while awake (stage 2); spawn tiles of the garrison.
  workers: string[];
  posts: number[];
  // "Fort sighted" toast sent (stage 3).
  sighted: boolean;
  // Keep razed (site broken); captured = its keep was rebuilt into a clan's outpost (stage 3).
  cleared: boolean;
  captured: boolean;
  // Q3.0b: who holds it (null = an independent NPC town). Set when the keep is rebuilt (captureSite); replaces the
  // old `capturedBy` (saves of version 2 are upgraded in saveMigrations.ts).
  owner: Owner;
  // Stage 2 anti-kite: hits from beyond the leash ring (decaying), the surge window and its cooldown.
  kiteHits?: number;
  surgeUntilTick?: number;
  surgeCooldownUntilTick?: number;
  // Forts phase C (human settlements): attacked -> `provoked` until hostileUntilTick; the clans already
  // charged the relation penalty for this hostile spell.
  hostileUntilTick?: number;
  hostileClans?: number[];
  // Forts phase D (diplomacy.ts): per clan id, today's trade / relation bookkeeping (saved with the site).
  diplo?: Record<number, SiteDiplo>;
  // Forts phase F (vassals.ts): the clan this settlement is a vassal of (null / missing: none) and its
  // liege's book: tribute on / off, the tribute ledger, the levy on the field and the call-to-arms cooldown.
  vassalOf?: number | null;
  vassal?: VassalState;
  // Forts phase G: a camp a wandering warband founded (it grows tier by tier and raids at tier 3+); the tick
  // its keep was razed (a later warband may re-settle the spot after CAMP_RESETTLE_COOLDOWN_DAYS).
  founded?: boolean;
  clearedTick?: number;
  // World streaming phase 5 (strife.ts): besieged by the camp `by` (a site id) until fallTick.
  threat?: { by: string; fallTick: number };
  // Q4.11 (conquest.ts): residents left after it rose against the clan that took it.
  folk?: number;
  // Q4.17 (strife.ts): at war with another town (both carry it) until this tick.
  war?: { foe: string; until: number };
  // Settlement templates (settlementTemplates.ts): the layout it was stamped from (`template` stays the behaviour
  // profile) and its NPC homes (tile indices): the trader's and the priest's slots, the villagers' beds / slots.
  layout?: string;
  // Gap closure G7: `quest` = the quest giver's slot (its own NPC, the "herald" worker).
  homes?: { trader?: number; priest?: number; quest?: number; villagers: number[] };
  // Worker shops phase B: each keeper's own shelf (by name), refilled from the pool at the first look of a game day.
  shelves?: Record<string, { day: number; goods: Partial<Record<ResourceKey, number>> }>;
  // Q3.8 (townPersonality.ts): human towns only; missing in old saves until the load assigns one. troopsRaised =
  // garrison places an aggressive town has bought beyond its own.
  personality?: TownPersonality;
  troopsRaised?: number;
  // Q3.11 (warbands.ts townUpkeep): dawns running the town could not feed / pay all its soldiers (missing = 0).
  unfedDays?: number;
  unpaidDays?: number;
}
export type TownPersonality = "aggressive" | "passive";
export interface VassalState {
  tax: boolean;
  // Game day of the next tribute (dawn), the last one (day, gold, goods, relation cost) and the running total.
  nextTaxDay: number;
  lastTax?: { day: number; gold: number; goods: Partial<Record<ResourceKey, number>>; relation: number };
  taxGoldTotal: number;
  // Levy colonist ids on the field (alive), when it must go home, when it may be called again, and the
  // tick of the liege's last penalised hit.
  levyIds: string[];
  levyUntilTick: number;
  levyCooldownUntilTick: number;
  levyCalled: number;
  // Levies of the current call killed in the field.
  levyLost?: number;
  // Set while the levy marches home: by then it is back in the garrison regardless.
  levyReturnByTick?: number;
  leashToastTick?: number;
  // Family: a levy called by an in-law clan (a diplomatic marriage, family.ts kinBond), not the liege.
  kinClan?: number;
  // Game day of the last "would swear fealty but your army is too weak" toast (not yet a vassal).
  refusedDay?: number;
  lastHitTick?: number;
  // Attacker key of the liege's last hit (debug / test hooks).
  lastHitBy?: string;
}
// Forts phase D: one clan's day at one settlement. day = the game day the counters belong to (reset on a
// new day); bought / sold = units per good today; tradeGain / defendGain = relation gained today (for the
// daily caps); lastGainDay = the last day any gain landed (drift); vassal = phase D "Vassal-ready" flag (old
// saves only; phase F uses SiteState.vassalOf).
export interface SiteDiplo {
  day: number;
  bought: Partial<Record<ResourceKey, number>>;
  sold: Partial<Record<ResourceKey, number>>;
  tradeGain: number;
  defendGain: number;
  lastGainDay: number;
  vassal?: boolean;
  // Forts phase D2: relation gained from quests today (daily cap) and the earliest tick the settlement may
  // post this clan another quest (cooldown).
  questGain?: number;
  questNextTick?: number;
  // Villager memory: what this clan has done for / to the settlement, for good (never reset daily). The villagers'
  // greeting mentions the most notable one (shared/src/villagerTalk.ts).
  deeds?: SiteDeeds;
  // Named roles (shared/src/namedRoles.ts): quests done for each named person (their favour) and the earliest tick
  // each may ask this clan again.
  favour?: Partial<Record<"trader" | "priest" | "smith" | "captain", number>>;
  roleNext?: Partial<Record<"trader" | "priest" | "smith" | "captain", number>>;
  // Q4.10 (treaties.ts): days (game days) the war began, a sworn peace ends, of the last gift / demand / asking for work;
  // `pays`: the clan pays the town tribute every dawn.
  pact?: { war?: number; truce?: number; gift?: number; demand?: number; asked?: number; pays?: boolean };
  // Worker shops (server/src/shops.ts): per keeper (by name) this clan's standing with that person.
  shops?: Record<string, ShopTally>;
}
// One keeper's book with one clan: opinion 0-100 (kept), today's units bought / sold and opinion gained (reset on a new
// day), the day each ware was last bought and the special period each special was bought in.
export interface ShopTally {
  opinion: number;
  day: number;
  bought: Partial<Record<ResourceKey, number>>;
  sold: Partial<Record<ResourceKey, number>>;
  gain: number;
  wares: Record<string, number>;
  specials: Record<string, number>;
  // Phase B haggling: the day this clan last haggled with the keeper and the extra personal share won that day (0: lost).
  haggleDay?: number;
  haggle?: number;
}
// Worker shops phase B (visitors.ts): a visitor walking in to shop at a clan's stores (rides on the Mob; saved with it).
export interface VisitorState {
  clan: number;
  from: string;
  fromName: string;
  trader: boolean;
  budget: number;
  spent: number;
  // Store anchors ("x,y") still to visit, in order; the one being walked to / browsed is stores[0].
  stores: string[];
  leg: "in" | "browse" | "out" | "lodge";
  untilTick: number;
  // Pixel goal of the current walking leg; where it came in (and leaves).
  goalX: number;
  goalY: number;
  exitX: number;
  exitY: number;
  // Wants a room for the night (far from home or late); the tavern ("x,y") it is walking to.
  wantsRoom: boolean;
  tavern?: string;
  bornTick: number;
  // Stuck before a gate that will not open for it (closed by the player): since this tick; gave up and went home.
  blockedSince?: number;
  gaveUp?: boolean;
  // F11 (newcomers.ts): somebody looking for a home, not a shopper; `fled`: the sacked town they come from.
  newcomer?: { person: Person; story: string; fled?: string };
}
export interface SiteDeeds {
  defended: number;
  quests: number;
  traded: number;
  attacked: number;
}
export interface RespawnRequest {
  tx: number;
  ty: number;
  kind: ColonistKind;
  ticksRemaining: number;
  // Clans: the dead unit's clan (missing = 0; falls back to the post tile's clan).
  clan?: number;
  // Hero phase 3: a fallen hero (comes back with the same id / name / class at a window, for a gold fee).
  hero?: { id: string; name: string; heroClass: HeroClass };
}
// "sown" and "growing" are one grow timer (sown = its first FARM_SOWN_FRACTION, for the client art);
// "harvesting" is the ripe crop being cut; "fallow" is the rest after FARM_HARVESTS_BEFORE_FALLOW
// harvests. See updateFarmPlots.
export interface FarmPlotState {
  // The Barn tending it now (economy.ts assignFieldsToBarns, re-picked every second); -1 = none.
  barnX: number;
  barnY: number;
  // "hemp" for a Hemp Field (2026-11-06); missing = grain (Farm Plot).
  crop?: "hemp";
  growTicksRemaining: number;
  // Length of the current grow phase, so the sown -> growing split can be told apart.
  growTicksTotal: number;
  harvestTicksRemaining: number;
  harvestsSinceFallow: number;
  fallowTicksRemaining: number;
  // Counts down after a harvest: the plot shows its "harvested" stubble art meanwhile (FarmStage.Harvested).
  harvestedTicksRemaining: number;
  state: "sown" | "growing" | "harvesting" | "fallow";
}
export type ResourceKey =
  | "wood" | "iron" | "rock"
  | "grain" | "meat" | "fruit" | "wool" | "cotton"
  | "clothes" | "tools" | "luxuryItems"
  | "gold" | "alcohol";
// Walls & gates: state of every Gate tile, by tile index (see the "Walls & gates" block), and whose
// perspective isWalkableTile answers for: true while mobs (and wildlife) move / path (withHostileMover).
export interface GateState {
  open: boolean;
  lock: GateLock;
  // Ticks since a friendly unit was last near (auto lock: closes at GATE_CLOSE_DELAY_TICKS).
  clearTicks: number;
  overrun: boolean;
}
export interface TownCenter {
  // Q3.0b: stable id "tc:<n>" (the index in state.townCenters shifts when a town is destroyed); see TownRef.
  id: string;
  x: number;
  y: number;
  level: number;
  hp: number;
  // Clans: owning clan (missing = 0).
  clan?: number;
  // Q3.0b: who owns it; owner.clan is always `clan ?? 0` (both set together when the town is made, never changed).
  owner: Owner;
  // Forts phase B: a captured fort's outpost name.
  name?: string;
  // Village life phase 2: cycleTick of its last birth (informational since couples, 2026-11-06: the cooldown is per couple, Person.lastBirthTick).
  lastBirthTick?: number;
  // Village life phase 4: when its villagers may next be called to arms (VILLAGE_LEVY_COOLDOWN_TICKS).
  levyReadyTick?: number;
  // Q4.7: how many soldiers its owner keeps here (missing: none).
  garrisonWant?: number;
  // Q4.11 (conquest.ts): a town taken lately needs `need` soldiers in it until day `until`; `strikes` = dawns without them.
  hold?: { until: number; need: number; strikes: number };
}
// Difficulty (chosen on the client's main menu). Scales RAID-WAVE mobs only (createRaidMob and the
// raid size); POI guardians, deserters and the Half-Latch are untouched.
export interface DifficultyTuning {
  mobDamage: number;
  mobHp: number;
  spawnCount: number;
}
export interface MobKindConfig {
  maxHp: number;
  damage: number;
  speed: number;
  range: number; // in pixels, already multiplied by TILE_SIZE
  melee: boolean;
  unlockDay: number;
}
// Factions: each raid group is built from ONE faction. A faction is eligible on a day when at least
// one of its `core` kinds is unlocked (MOB_KIND_CONFIG unlockDay), and is picked with weight = the
// number of its unlocked core kinds. Inside a group, kinds are picked by `weight` among the faction's
// unlocked entries (core or not). Non-core entries are heavies/supplements: they never make a
// faction eligible by themselves (so goblins alone don't unlock the Dark host on day 0).
export type RaidFactionId = "wolfPack" | "banditBand" | "greenskinWarband" | "darkHost" | "riderPack";
export interface RaidFactionEntry {
  kind: MobKind;
  weight: number;
  core: boolean;
}
// Formation: heading-relative staggered rows per faction (see raidFormationSlots). Slot spacing is
// RAID_FORMATION_SPACING_BODIES x the group's mean body diameter; heavies (troll / ogre) take the front
// centre, ranged kinds the rear rows. On contact rows are released one by one, RAID_RELEASE_ROW_TICKS apart.
export type RaidFormationShape = "wedge" | "line" | "column";
export interface CraftRecipe {
  inputs: Partial<Record<ResourceKey, number>>;
  output: ResourceKey;
  outputAmount?: number;
  // The artisan idles once the colony holds this much of the output (so it stops eating its inputs).
  stockCap?: number;
  // What the artisan leaves in store of each input.
  keep?: Partial<Record<ResourceKey, number>>;
}
export interface SettlementStat {
  tc: TownCenter;
  number: number; // 1-based position in townCenters (the "Settlement N" label)
  used: number;
  pending: number; // worker slots of queued constructions
  housingCap: number; // includes keepBonus
  tierCap: number; // the Town Center tier ceiling alone
  keepBonus: number; // 10 per level of this settlement's Keep
  cap: number; // min(housingCap, tierCap + keepBonus)
  troops: number; // living soldiers of this settlement (they don't count in `used`; no cap since Q3.2)
}
// ---- Dawn/dusk respawn windows (long days, 2026-10-23) ----
// The dead wait in respawnQueue (still validated, re-homed and pruned every daylight tick) and come back in one
// batch at the next window: dawn = cycle tick 0 of a day, dusk = DAY_TICKS - 1, the last daylight
// tick (so replacements still only ever arrive by day). A unit the batch can't afford (food) or fit
// (population cap) keeps waiting for the next window. The Ward Priest follows the same windows.
export type RespawnWindow = "dawn" | "dusk";
// Wild game. Counts per 80x80 (scaled by area): every kind starts at its cap, and the population is
// topped back up by WILDLIFE_RESPAWN_PER_DAY animals a day (the kind furthest below its cap first,
// never above the caps).
export interface WildlifeConfig {
  maxHp: number;
  // px/s while wandering / fleeing.
  speed: number;
  fleeSpeed: number;
  // Meat delivered when the carcass reaches the hut (or straight away when a player kills it).
  meat: number;
  cap: number;
}
export type WildlifeMode = "idle" | "walk" | "flee" | "charge";
export interface Wildlife {
  id: number;
  kind: WildlifeKind;
  x: number;
  y: number;
  hp: number;
  homeX: number;
  homeY: number;
  mode: WildlifeMode;
  targetX: number;
  targetY: number;
  restTicks: number;
  // flee / charge time left.
  modeTicks: number;
  fleeDirX: number;
  fleeDirY: number;
  // Colonist id of the hunter chasing it (one hunter per animal), and of the hunter a boar charges.
  reservedBy: string | null;
  chargeTargetId: string | null;
  attackCooldownTicks: number;
}
// ---- Bodies: spatial hash + separation ----
// Rebuilt every tick after everything has moved: one cell per tile (bodies are at most 28 px across,
// so overlapping pairs are always in the same or adjacent cells). Bodies: soldiers and bishops (not the
// Ward Priest), and every awake mob that isn't a loitering raider or a dormant deserter. Civilians keep
// to their posts / paths and are left out, as are players.
export interface Body {
  e: { x: number; y: number };
  r: number;
  w: number;
  // Walls & gates: a mob body is nudged from the hostile side (never onto a closed gate).
  mob?: boolean;
}
export interface OrderGroup {
  id: string;
  unitIds: Set<string>;
  current: ArmyOrder | null;
  queue: ArmyOrder[];
  // Last formation (radians / tiles; width undefined = block): a click-move keeps it.
  facing?: number;
  width?: number;
  // The slots' centroid (arrival) and the tick the current order started.
  destX: number;
  destY: number;
  startedTick: number;
  engaged: boolean;
  clearSince: number;
  followAt: { x: number; y: number } | null;
  // Q4.2: the tick of the last follow re-form (the followed hero's pace since then sets an army march's speed).
  followTick?: number;
  // Phase 4: the front centre the group last formed at (a shape change re-forms there).
  lastAt?: { x: number; y: number };
  // Battle engine phase 2 (battle.ts): the members' remembered slots (local offsets of the last formation, with
  // its width / shape) and the formation march in progress.
  slotTable?: { offsets: Map<string, { ox: number; oy: number }>; width?: number; shape: string };
  march?: FormationMarch;
  // Battle engine phase 4: a skirmishing regiment's fall-back origin (where its order formed it) and last step tick.
  skirmishFrom?: { x: number; y: number };
  skirmishAt?: number;
  // Phase 5: a rout group's pre-rout slot table; the regiment re-forms into it when it rallies.
  rallyTable?: { offsets: Map<string, { ox: number; oy: number }>; width?: number; shape: string };
}
export interface FormationMarch {
  column?: import("./travelColumn.js").TravelColumn;
  columnCheckAt?: number;
  offsets: Map<string, { ox: number; oy: number }>;
  finals: Map<string, { x: number; y: number }>;
  // Anchor route corners (pixels), the anchor, its heading and the final facing (radians).
  path: { x: number; y: number }[];
  ax: number;
  ay: number;
  heading: number;
  facing: number;
  speed: number;
  // Narrowing: the strips the files are folded into (1 = full width), the block's half width / depth (px).
  fold: number;
  foldWant: number;
  foldSince: number;
  halfWidth: number;
  depth: number;
  // First tick each member lagged (straggler rule); the last tick's lagging count and whether the block waited.
  lagSince: Map<string, number>;
  lagging?: number;
  waiting?: boolean;
  // Formed up once (from then on lag only slows the anchor); the tick the march started.
  formed: boolean;
  since: number;
  // Tick the anchor arrived (members settling into their final slots).
  settleSince?: number;
}
// Battle engine (docs PLAN-large-battles.md): a regiment as a persistent entity with a brain. Phase 1 wraps the
// player's order groups (id g<N>) and the mob regiments of tactics.ts (regimentKey ids) without changing what
// they do: the brain only reads their state on its own tick.
export type BattleRegimentState =
  | "idle" | "hold" | "march" | "deploy" | "advance" | "engaged" | "charge" | "skirmish" | "flank" | "rally"
  | "wavering" | "routing" | "shelter" | "siege" | "garrison";
export interface BattleRegiment {
  id: string;
  // A clan's order group, or an NPC regiment (site garrison / raid / camp) by its regimentKey.
  owner: { kind: "clan"; clan: number } | { kind: "npc"; siteId: string | null };
  memberIds: string[];
  // Front centre, heading (radians), width (tiles, undefined = block) and shape of the formation.
  anchorX: number;
  anchorY: number;
  facing: number;
  width?: number;
  shape: string;
  order: ArmyOrder | null;
  state: BattleRegimentState;
  stateSince: number;
  morale: number;
  // Sum of hp x damage of the members (as the enemy banner's power).
  strength: number;
  // The nearest hostile regiment within the brain's scan (null = none).
  targetRegimentId: string | null;
  // Phase 3: the engagement edge with targetRegimentId (midpoint, unit normal toward the enemy, front-rank pairs).
  edge?: { x: number; y: number; nx: number; ny: number; foe: string; pairs: number } | null;
  // Phase 4: ranged members given a volley target in targetRegimentId this brain tick.
  volleys?: number;
  // Phase 5: 0 (fresh) .. 1 (spent); marching / charging / fighting build it, standing recovers it.
  fatigue?: number;
  // Q4.12: the formation's front centre, half width and depth along the facing (battle.ts formationSide).
  side?: { x: number; y: number; halfWidth: number; depth: number };
  // Phase 6: the highest strength seen, and the enemy army (commander layer) it belongs to this cycle.
  peakStrength?: number;
  army?: string;
  // The regiments it has fought beside (id -> peak strength), and whether an enemy band has had anyone to face.
  allies?: Map<string, number>;
  faced?: boolean;
  // The brain tick phase (0..BRAIN_TICKS-1): regiments are evaluated staggered.
  phase: number;
  lastBrainTick: number;
}
export type RaidEdge = "north" | "south" | "east" | "west";
export type RaidGroupState = "passive" | "marching";
export interface RaidGroup {
  assaultPlanned?: boolean; // its raid has a diversion / siege plan: the model's target is not applied
  id: string;
  // The building this raid marches on instead of the Town Center (raidStrategy.ts); `tile` is what stood there.
  // A weak point of the walls (Q2.6): `at` is the tile it marches to (outside the wall / in the gap), breach marks it.
  objective?: { x: number; y: number; tile: number; at?: TileCoord; breach?: boolean };
  faction: RaidFactionId;
  isHorde: boolean;
  // Edge its fresh mobs spawned on; null for a group of deserters only (they are never edge-spawned).
  edge: RaidEdge | null;
  memberIds: string[];
  // Loiter centre (spawn tile) per edge-spawned member; deserters stand still instead.
  homes: Map<string, TileCoord>;
  aggroTick: number;
  state: RaidGroupState;
  leaderId: string | null;
  // Formation slot per follower, set when the march starts: heading-relative pixels from the leader
  // (x = to the leader's right, y = behind it) and its row (0 = the leader's front row; old saves: 0).
  offsets: Map<string, { x: number; y: number; row?: number }>;
  repathCooldown: number;
  // March heading (unit vector, smoothed from the leader's movement); missing in old saves.
  headingX?: number;
  headingY?: number;
  // Contact: the tick row-by-row release began (see releaseRaidRows) and the leader's position then,
  // which the rows still waiting hold their slots around. Unset while the group is not engaging.
  engagedTick?: number;
  anchorX?: number;
  anchorY?: number;
  // Raid cap (RAIDS-2026-11-26.md): the clan a nightly raid (spawnRaid) was sent against. Unset for camp raids,
  // Creative groups and old saves; while any group or mob carries a clan's id, no new nightly raid forms against it.
  raidClan?: number;
  // One id for every group of one spawnRaid call (the raid warning is per raid, not per group).
  raidId?: string;
  // Owning clan (the clan the raid was spawned for; missing = 0). Who is warned.
  clan?: number;
  // Raid march: side buildings this group has broken off for (capped by RAID_SIDE_TARGET_MAX), the building
  // it is on now, when that began, and the targets it finished or gave up on ("x,y"). See raids.ts sideRaids.
  sideCount?: number;
  sideTile?: TileCoord;
  sideSince?: number;
  sideDone?: string[];
}
// A mob target pick; `approach` (building / Town Center targets only) is the tile to attack from.
export interface PickedTarget {
  type: MobTargetType;
  id: string | null;
  approach?: TileCoord;
}
export interface RegimentState {
  id: string;
  morale: number;
  // Battle engine phase 5: its morale anchor (boss / marked leader) has fallen (the shock is dealt once).
  leaderLost?: boolean;
  peak: number;
  routed: boolean;
  // A raid regiment (no site): routing makes it leave the map instead of falling back home.
  raid: boolean;
  homeX: number;
  homeY: number;
  lastContactTick: number;
  // First tick in contact (raid morale grace), and whether a morale anchor has ever been a member.
  firstContactTick: number;
  hadAnchor: boolean;
  pendingLoss: number;
  hadFront: boolean;
  sheltering: boolean;
  // Shelter post per member (a tile inside the walls), set while sheltering.
  posts: Map<string, TileCoord>;
  flankIds: string[];
  ratio: number;
  // Strategy mode phase 6: the last evaluation that found it outflanked (enemy banner "Outflanked!").
  outflankedTick?: number;
  // Battle tactics (server/src/groupTactics/): the tactic the group runs now (none: today's behaviour), and
  // whether it has already rallied once. Memory only, like the rest of the regiment.
  plan?: GroupPlan;
  rallied?: boolean;
  heldChoke?: boolean;
  // Battle tactics: no flank route round the enemy found; flankRoute's bounded searches wait until this tick.
  flankFailUntil?: number;
  // Battle tactics step 3: tactics used once per group (feigned retreat, ambush, waiting for dark), and the enemy's
  // centroid at the last evaluation / how fast it came on since (tiles per evaluation), for the ambush.
  usedOnce?: GroupTacticId[];
  enemyAt?: { x: number; y: number };
  closing?: number;
}
// Battle tactics (PLAN-local-llm-npcs.md Phase 4b steps 1-2): the tactics a mob regiment can run.
export type GroupTacticId = "pitched" | "withdraw" | "rally" | "flank" | "pincer" | "target_archers" | "hold_choke"
  | "feigned_retreat" | "ambush" | "harass" | "night_raid" | "hold_breach" | "sally" | "lure_in" | "last_stand";
export interface GroupPlan {
  id: GroupTacticId;
  // Tick picked, members then (the 30%-losses re-plan trigger), leader already lost then, why (debug).
  since: number;
  startCount: number;
  leaderLost: boolean;
  reason: string;
  // The members the plan moves (withdraw / rally), the rear guard that covers a withdrawal until rearUntilTick,
  // the rally point / a garrison's home, each raider's way off the map, and when the plan gives up.
  ids: Set<string>;
  rearGuard?: Set<string>;
  rearUntilTick?: number;
  point?: { x: number; y: number };
  dests?: Map<string, { x: number; y: number }>;
  untilTick?: number;
  // pincer: the centre that holds back until its wings strike; hold the choke / pincer centre: each member's post.
  hold?: Set<string>;
  wingIds?: string[];
  posts?: Map<string, { x: number; y: number }>;
  choke?: { x: number; y: number };
  // Picked while members were still in raid formation (groupId set): picked again once they are all free.
  formed?: boolean;
  // Step 3: a feigned retreat's lure (the rest wait at plan.point); a night raid's mode.
  lure?: Set<string>;
  mode?: "wait" | "leave";
}
export interface EnemyUnit {
  type: "colonist" | "player";
  id: string;
  x: number;
  y: number;
  rear: boolean;
}
export interface PlayerMoraleState {
  id: string;
  name: string;
  morale: number;
  peak: number;
  // Evaluated this second (big enough, or routing): the snapshot carries its morale.
  active: boolean;
  routed: boolean;
  routedTick: number;
  lastContactTick: number;
  fightStartTick: number;
  pendingLoss: number;
  hadFront: boolean;
  outflanked: boolean;
  lastWarnTick: number;
  // Own side / enemy Lanchester strength at the last evaluation in contact (test hook).
  ratio: number;
}
export interface HearthState {
  siteId: string;
  siteKind: PoiSiteKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  // "bandit" / "orc": the toast's faction word.
  faction: string;
  // Guardians the site was stamped with (scales the loot).
  garrison: number;
  // Prisoners held here (rolled at registration; missing on old saves: rolled when it falls).
  prisoners?: number;
  // Freed prisoners still waiting at the fallen camp for a bed, and the clan they are joining.
  prisonersWaiting?: number;
  prisonersClan?: number;
  // Camp templates (camps.ts; missing on old saves and non-template sites): the template id, its tier, its loot
  // chests and the radius its props burn in when the hearth falls.
  campTemplate?: string;
  campTier?: number;
  campChests?: number;
  campRadius?: number;
}
export interface AttackObjective {
  id: string;
  x: number;
  y: number;
}
// ---- Goal track (ROADMAP Phase 5) ----
// One shared, ordered track per world. Only the current goal is checked (once a second, plus right
// after the Warlord dies); when it's met the colony gets its reward, a "milestone" toast, and the next
// goal becomes current (several can complete in one check, e.g. a night milestone already passed).
export interface GoalDef {
  trophy?: keyof typeof import("@colony/shared/endgame").ENDGAME_TROPHIES;
  title: string;
  progress: () => { progress: number; target: number };
  reward: Partial<Record<ResourceKey, number>>;
}
export interface SaveFile {
  version: number;
  savedAt: string;
  dayIndex: number;
  population: number;
  difficulty: Difficulty;
  worldSize: number;
  label: string;
  creative?: boolean;
  state: WorldState;
}
export type WorldState = ReturnType<typeof snapshotWorld>;
// ---- Placement costs (charged when a placement is accepted, i.e. when its construction site starts) ----
export type Cost = Partial<Record<ResourceKey, number>>;
// ---- Construction: builders turn an accepted placement into the building over time ----
// Every placeable building except Farm Plots (a field sown on the spot) becomes a construction site.
// The cost is charged at placement; a new building's tile turns into a solid ConstructionSite, an
// in-place upgrade keeps the building (and its workers) running until the upgrade lands. When the
// site's progress reaches its total, the normal resolve*Placement logic runs, exactly as an instant
// placement used to (worker spawns, upgrades and synergies all unchanged).
export interface ConstructionSiteState {
  tx: number;
  ty: number;
  // The placement requested (e.g. ArcherPost, House on a House = upgrade).
  target: TileType;
  // What the tile held when the placement was accepted (restored just before resolving).
  prevTile: TileType;
  upgrade: boolean;
  // Builder work accumulated (each working builder adds builderRate per tick) / needed.
  progress: number;
  totalTicks: number;
  // Modular building phase 1 (optional: older saves have neither): what the placement paid (a cancelled structure
  // blueprint refunds it) and the player's priority flag (builders take priority sites first).
  paid?: Cost;
  priority?: boolean;
  // Q3.0g: a bridge site's line across the water (construction.ts); it is laid bank to bank when the site is done.
  axis?: "h" | "v";
}
// Cavalry charge runs: where the rider's current straight run began (ax, ay), its last position, ticks
// stood still, and the tick its next charge may land. Not saved.
export interface ChargeRun {
  ax: number;
  ay: number;
  lx: number;
  ly: number;
  idle: number;
  readyTick: number;
}
// ---- Siege Workshop production ----
export interface SiegeWorkshopState {
  building: SiegeKind | null;
  ticksLeft: number;
  // Q7b.31: the hero has fitted the joints of the engine on the stocks (once an engine).
  fitted?: boolean;
}
// ---- Hero phases 1-2: items, inventory, XP for the PLAYER (ROADMAP "Hero phases 1-2") ----
// A HeroProfile is the player's persistent gear + XP, keyed by Player.profileKey, saved with the world
// (`heroProfiles`), never touched by death / respawn. Heroes (phase 3) can own one each: nothing here is
// player-specific except heroProfileOf / playerMaxHp / playerDamage / playerAttackCooldownTicks.
export interface HeroProfile {
  companion?:import("./companions.js").CompanionRecord;
  appearance?: import("@colony/shared/protocol").HeroAppearance;
  key: string;
  // Set once the player's starter sword was considered (granted when they had no weapon at all); saved, so a
  // sword that was dropped or sold is never granted again.
  starterWeapon?: true;
  equipment: Equipment;
  // Unequipped items only (equipped ones live in `equipment`), at most HERO_INVENTORY_CAP.
  inventory: GearItem[];
  xp: number;
  // Bumped (from heroProfileVersionCounter) on every change; the snapshot resends the profile then.
  version: number;
  // Cached derived modifiers (recomputed by recomputeHeroProfile on every change).
  stats: HeroStats;
  level: number;
  // Hero phase 3: set on hero profiles ("hero:<id>") only - the hero's class (its base HP) and name, so a
  // fallen / recruiting hero is still known. Their `inventory` stays empty (they equip from the player's).
  heroClass?: HeroClass;
  heroName?: string;
  // Hero phase 4: learned spell ids, the 4 spell slots (spell ids; Equipment.spell1-4 stay null - an
  // Equipment socket holds a GearItem), the hero's Auto toggle (players never auto-cast) and how many
  // level-up spell grants (SPELL_GRANT_LEVELS) were already given.
  spells: SpellId[];
  spellSlots: (SpellId | null)[];
  spellAuto: boolean;
  spellGrants: number;
  // Solo hero (herolife.ts): pack, needs, skills, NPC flags, personal builds. Created on first use; saved.
  life?: HeroLife;
  // NPC stats (personStats.ts): the hero's Intelligence / Strength / Spirit (5 / 5 / 5, no traits, grows by practice).
  npcStats?: import("@colony/shared/npcStats").PersonStats;
}
export interface HeroLife {
  coach?: import("@colony/shared/coach").CoachState;
  partyLife?:PartyLife;
  conversations?:{npc:string;memory:TalkMemory}[];
  pack: Partial<Record<PackGood, number>>;
  food: number;
  rest: number;
  // Stardew phase 5a: energy (stamina; missing = full) and the watering can's charges (missing = full).
  energy?: number;
  water?: number;
  // XP per hero skill (WORKER_XP_LEVELS).
  skills: Partial<Record<HeroSkill, number>>;
  // NPC / dialogue flags: "gift:<siteId>" = game day of the last gift, "rumour:<siteId>", "met:<siteId>", ...
  flags: Record<string, number>;
  builds: { kind: PersonalBuild; x: number; y: number }[];
  // Family: the hero as a person (family.ts). Created on first use; saved.
  family?: HeroFamilyData;
  // Winter: the hero's worn garments (missing = none).
  wardrobe?: Wardrobe;
  // Cooking (shared/src/cooking.ts): active meal buffs (missing = none).
  meals?: MealBuffState[];
}
export interface HeroRecruit {
  id: string;
  name: string;
  heroClass: HeroClass;
  tx: number;
  ty: number;
  ticksLeft: number;
}
export interface SpellStatus {
  burnUntil?: number;
  burnNext?: number;
  burnPerSec?: number;
  burnBy?: string;
  slowUntil?: number;
  baseSpeed?: number;
  curseUntil?: number;
  curseBonus?: number;
  shield?: number;
  shieldUntil?: number;
  buffUntil?: number;
  buffDamage?: number;
  buffSpeed?: number;
}
// ---- Casting ----
export interface SpellCaster {
  prof: HeroProfile;
  x: number;
  y: number;
  // Damage attribution ("p:<player id>" / "c:<hero id>": kills give that caster XP).
  attackerKey: string;
  self: { type: "player"; p: Player } | { type: "colonist"; c: Colonist };
}
export type SpellTarget = { targetId?: string; x?: number; y?: number };
export type FriendlyUnit = { type: "player"; p: Player } | { type: "colonist"; c: Colonist };
export interface ForgeQueueState {
  // Q3b.4: job "repair" (n = pieces paid for) / "kit"; missing = forge one piece.
  queue: { slot: EquipSlot; tier: number; job?: "repair" | "kit"; n?: number }[];
  ticksLeft: number;
}
export interface FightHit {
  tick: number;
  x: number;
  y: number;
  mobId: string;
  // The mob's opponent: "c:<colonistId>", "p:<playerId>" or "b:<building tile key>".
  other: string;
  amount: number;
  // Colony colonist (not the Abbey's clergy) / colony building involved; the player, if one is.
  units: boolean;
  buildings: boolean;
  playerId: string | null;
  kind: FightKind;
  label: string;
  // Higher wins when a cluster's hits disagree on who the attackers are.
  rank: number;
}
export interface ActiveFight extends Omit<FightSnapshot, "you"> {
  playerIds: Set<string>;
  lastTick: number;
}
