# Regions plan (Q3.0a): towns, armies and caravans across a world of regions

2026-12-22. This is a design only. No game code changes with it. It covers Phase 3, 4, 4b, 4c and 7 items that store town or army data. It fits Q3.0b (an owner on everything) and Q3.0d (rivers and coast place towns and roads). James settled the six open choices on 2026-12-22; they are listed in the last section and the body follows them.

## 1. What exists today

- **Plan grid.** Worlds of 128+ tiles are built from 32×32 *cells*: `Region` in `shared/src/regions.ts`, made by `planRegions`, saved as `regionPlan` (`RegionPlan.version 1`). Cell index = `ry*columns+rx`. `REGION_SIZE = CHUNK_TILES = 32`, so a cell is exactly one streaming chunk: cell index == `chunkOfIndex`.
- **Towns.** NPC towns are `SiteState` (`server/src/types.ts`, `faction:"human"`), one per `plan.cities[i]`. Their ids are random (`settlement:<newId>`), so they say nothing about where a town is. A 1024 world has 73 (1 four-cell, 2 two-cell, 70 one-cell), plus border forts. Player towns are `TownCenter` (in `state.townCenters`, with a `clan`, no id). A captured site turns into a clan outpost (`captured`, `capturedBy`, and a TownCenter with a name).
- **Diplomacy.** The relation value is `clan.relations[site.num]`. The daily book is `SiteState.diplo[clanId]`. Vassals are `SiteState.vassalOf` and `vassal` (`vassals.ts`).
- **Armies.** Soldiers and followers are `Colonist`s. Saved order groups are `clan.taskForces` (`Map<number,string[]>`). Regiment brains (`regiments`) are in memory only. NPC garrisons are `SiteState.garrisonRoster/garrison`. Roaming bands are `Warband` (`warbands.ts`, bandit/orc). Raids are `raidGroups`.
- **Caravans.** `Colonist.wagon: WagonState` (`wagons.ts`), saved per trading post.
- **Off-screen.** `chunks.ts` marks chunks ACTIVE, WARM or COLD around anchors: players, colonists, Town Centers and raid members. `abstract.ts` parks idle mobs and turns wildlife into counts. Sites sleep and catch up on waking (`catchUpSite`). Wagons go dice-resolved when far away. `strife.ts` rolls raids and sieges between COLD towns at dawn. Dice come from `worldRng(salt, id, day)`.

The gap: nothing groups cells into the "regions" that campaign mode talks about. Nothing records where a town, army or caravan is in those terms. And a player town has no stable id.

## 2. Two keys: cell and province

| Key | What | Size on 1024 / 2048 | Stored as |
|---|---|---|---|
| `cell: number` | one 32×32 plan cell = one chunk | 1024 / 4096 | derived from a tile: `floor(ty/32)*columns+floor(tx/32)` |
| `province: number` | a campaign **region**: one seat town and the land it holds (decision 1) | ~73+forts / ~290 | `RegionPlan.province[cell]` |

A province is the unit the world map draws, foraging angers (Q4b.8), raid odds add up over (Q4b.7) and light simulation runs on (Q4b.3). Its owner is always its seat town's owner. Nothing stores a province owner separately, so it can never get out of step.

Anything that moves (host, regiment, caravan, warband, ship) stores only its tile position. Its cell and province are derived when needed. Anything fixed (town, camp, dock, ferry) stores its province once, when it is made.

### Building provinces (shared, deterministic)

`planProvinces(plan)` goes in `shared/src/regions.ts`. It runs after roads and, from Q3.0d on, after water:
- Seeds are every `plan.cities[i]`, forts included, plus the start cell (the home province).
- It is a multi-source BFS over the cell road graph (`east`/`south`). Each step costs 1, and crossing a big river or lake without a bridge costs +3, so water tends to make borders (Q3.0d). Ties go to the lower seed index.
- Sea cells (Q3.0d) get `province = -1`: open water, no owner. Lake cells join the nearest shore province.
- Built in Q3.0d (worldgen 26): `Region.country` (`'sea'` when most of the cell is sea) and `Region.wet` (water in or next to the cell; no town is placed there), and `RegionPlan.water` (`shared/src/water.ts`: per 8-tile water cell its kind, none / stream / river / big river / lake / sea, and its flow direction). A cell road link into the sea or a lake is never laid; a road over a river is a `RiverBridge` tile, so "crossing without a bridge" only happens once players can remove bridges. Tiles: `Water` (stream, small river), `DeepWater` (big river), `LakeWater`, `SeaWater`.
- Q3.0e: `RegionPlan.water.fast` lists the white-water cells (a river cell whose level falls steeply to its downstream cell); `waterFastAt(water, x, y)` and `waterFlowAt` answer per tile, for Q3.0f to push waders downstream and hurt them there. The welcome sends the summary so the client draws currents.
- Every land cell belongs to its nearest seat, however far (decision 4). There are no unowned wilds: foraging anywhere on land costs relation with that province's seat (none in your own), and bandit camps and warbands sit inside some town's province.

```ts
// shared/src/regions.ts
export interface Region { /* today's fields */ country?: 'coast'|'lowland'|'hills'|'sea' /* Q3.0d */ }
export interface Province {
  id: number;            // index in RegionPlan.provinces; seeds keep plan.cities order, home last
  seatCity: number | 'home';
  centre: number;        // cell of the seat
  cells: number;         // count (for icons / foraging capacity)
  neighbours: number[];  // provinces sharing a road or an edge
  country: 'coast'|'lowland'|'hills'; // majority of its cells (Q3.0d)
  port?: boolean;        // touches sea or a navigable river (Q4c)
}
export interface RegionPlan { version: 2; columns; rows; regions; cities; province: Int16Array|number[]; provinces: Province[] }
```

The plan part above never changes after the world is made. What changes during play goes in a small saved list, `state.provinces` (`server/src/provinces.ts`):
```ts
interface ProvinceState { id: number; foraged: number; foragedDay: number; lastDawnDay: number } // Q4b.8 forage use, Q4b.3 light step
```

Province names come from the seat town ("Edgeford lands"). Worlds below 128 tiles have no plan, so they count as one province (id 0) with the home town as its seat. Campaign mode is then not offered (Q4b.1 asks for several regions).

## 3. Towns: one reference for NPC and player towns

```ts
// server/src/types.ts
type TownRef = string;                 // SiteState.id ("settlement:…") or TownCenter.id ("tc:<n>")
type Owner = { clan: number; profile?: string } | null; // Q3.0b: null = an independent NPC town
interface TownCenter { id: string; /* new, stable; today's fields */ province: number; owner: Owner; steward?: StewardOrder }
interface SiteState { /* today's fields */
  province: number;                               // Q3.0a, set at stamping (from keep tile)
  owner: Owner;                                   // Q3.0b; replaces capturedBy (captured stays = keep rebuilt)
  personality: 'aggressive'|'passive';           // Q3.8 (seeded from site id hash)
  treasury?: number;                              // Q3.8/Q3.11 gold the town spends (if stock.gold isn't used)
  upkeep?: { unpaidDays: number; lastDay: number }; // Q3.11
  garrisonPlayer?: { owner: Owner; ids: string[]; want: number }; // Q4.7 player soldiers left here
  steward?: StewardOrder;                         // Q4b.4, owned towns only
  port?: { dockTile?: number; shipyardTile?: number; forSale: ShipKind[] }; // Q4c.1-2
  prisoners?: PrisonerGroup[];                    // Q4.8 held here
  lastProvinceDay?: number;                       // Q4b.3 last light-sim day
}
interface StewardOrder { companionId: string; objective: 'industry'|'army'|'taxes'; givenDay: number; confirmed: boolean }
```

- A player town (TownCenter) gets an `id` because Q4.4 destroys and founds towns, and the index in `state.townCenters` shifts when that happens. Everything that points at a town (garrison, steward, caravan ends, prisoners, quests) uses `TownRef`.
- Province of a player town is the province of its tile. A player can found a town inside an NPC seat's province. The province owner stays the seat's owner. The player town is just a town in that province.
- Taken towns (Q4.11) stay a `SiteState` with its own people and economy; only `owner` changes (decision 5). You set its garrison, taxes and steward, and it runs light like any town no player is near. "Take over fully" (turning it into a TownCenter) may come later; captured forts keep today's outpost path until then.
- **Built in Q3.0b (save version 3):** `Owner`, `TownRef`, `TownCenter.id`/`owner`, `SiteState.owner` (replaces `capturedBy`), `WagonState.owner` and a per-clan `taskForceOwners` (slot → owner, beside `taskForces` until Q4.2 makes a regiment an object). `profile` is set where the player is known (founding a clan or a camp, assigning a task force) and left out otherwise (builder-finished Town Centers, wagons, old saves). A steward has no owner of its own: it is its town's. Hosts, camps and ships get `owner` when they are built.
- **Pending James's decision:** what happens when one player's hero dies in a town shared with another player (Q3.0b). Nothing reads `owner.profile` yet, so no rule is applied anywhere; the item stays `[~]` until James answers.

## 4. Diplomacy (Q4.10) stays per town

The relation number stays in `clan.relations[site.num]`. The new state goes next to today's book, keyed by town and then by clan:

```ts
interface SiteDiplo { /* today's fields */
  stance?: 'peace'|'war'|'truce'; truceUntilDay?: number;
  tribute?: { gold: number; perDays: number; untilDay: number; payer: 'clan'|'town' };
  requests?: string[];          // quest ids (quests.ts) this town has posted to this clan
}
```

A province's diplomacy is its seat town's. Personality (Q3.8) changes how a town reacts: aggressive towns declare war more easily and answer big armies (Q3.10); passive towns accept tribute. NPC-to-NPC feuds stay in `strife.ts` (stock only). No new store is needed.

## 5. Armies

```ts
// server/src/host.ts (new; one per hero; saved as state.hosts)
interface HostState {
  id: string; owner: Owner;          // owner.profile = the hero's player profile (co-op: one host per hero)
  heroId: string;
  at: TileCoord;                     // truth; cell / province derived
  mode: 'map'|'travelling'|'aboard'|'inside';
  travel?: { route: TileCoord[]; idx: number; departTick: number; arriveTick: number; to: TileCoord };
  regiments: number[];               // clan.taskForces keys marching with the host (Q4.2)
  supplies: Partial<Record<'food'|'ammo'|'repair'|'medicine', number>>; // Q4b.5
  capacity: number; load: number;    // wagons, mules (Q4b.5)
  shortage: 0|1|2|3;                 // Q4b.6 morale, desert, starve
  camp?: string; ship?: string;      // Q4b.9 / Q4c.6
  prisoners: PrisonerGroup[];        // Q4.8
}
interface PrisonerGroup { kind: MobKind; count: number; from?: TownRef | string /* warband id */ }
```

- **Who is where.** A soldier is a `Colonist` (this doesn't change) with one new field, `station?: { host: string } | { town: TownRef }`. That covers marching with a host, waiting at home, or sitting in a garrison (Q4.1 party screen, Q4.7). A soldier's region is its host's or its town's.
- **Regiments** (Q4.2, Q3.14 captains). Extend `clan.taskForces` (saved) to `{ ids: string[]; captainId?: string; host?: string }`. The regiment brain stays in memory and is rebuilt from it.
- **Travelling.** While `mode==='travelling'`, the hero, followers and regiments are ghosts (the `ghost` flag wagons already use). They are not chunk anchors, and the host moves along its road route by time. Arriving, or getting caught (a battle), makes it materialise. Chunks round `at` warm up, and units are placed in formation round the hero (Q4b.2, Q4b.3).
- **NPC armies.** Garrisons stay on `SiteState`. Aggressive towns' bands (Q3.8) become `Warband` with `faction:'town'` and `fromSite: string`. Their upkeep comes out of that town (Q3.11). Warband region = derived from position. Home = `fromSite`'s province.
- **Battle size limit** (Q3.0c). In-memory battle state keyed by a battle id, with a cell. Reinforcements are pulled from the host's regiments or the town garrison of that province.

## 6. Caravans

Extend `WagonState`:
```ts
interface WagonState { /* today's fields */
  owner: Owner;                                 // Q3.0b
  kind: 'trade'|'supply';                       // Q4b.7
  from: TownRef; to: TownRef | { host: string }; // supply caravans chase a host
  via: number[];                                 // provinces on the route (Q4.6 drawing, Q4b.7 raid odds, Q4b.11 weather delay)
}
```
River barges (Q4c.5) are wagons with `vessel: shipId` that take water routes. When a caravan is far away it stays dice-resolved (`abstract`). The raid chance per leg adds up from each province in `via`: route length, hostile owners and warbands near it, and season (Q4b.11).

## 7. Camps, ships, ferries

```ts
// saved as state.camps / state.ships / state.crossings
interface CampState { id: string; owner: Owner; at: TileCoord; province: number; level: 1|2|3; parts: ('healer'|'smithy'|'lookout')[]; builtTick: number; leftTick?: number; hp: number } // Q4b.9
interface ShipState { id: string; owner: Owner; kind: ShipKind; at: TileCoord; hp: number; crew: string[]; cargo: Partial<Record<ResourceKey, number>>; carrying?: string /* host id */; dockedAt?: TownRef; hiredFrom?: TownRef; hiredUntilDay?: number } // Q4c
interface Crossing { id: string; kind: 'ferry'|'bridge'|'lock'|'canal'; tiles: number[]; owner: Owner | null; province: number } // Q3.0g, Q4c.4, Q4c.10
```
A ship's region is derived from its position. At sea that is `-1`, open water: no owner and no foraging.

## 8. Off-screen regions (Q4b.3)

Three levels. The first two exist and stay as they are:
1. **ACTIVE / WARM chunks.** Everything runs in full, as today.
2. **COLD chunks.** Mobs are parked, wildlife is counted, sites sleep and catch up on waking, and wagons and warbands are dice-resolved.
3. **New: `provinceDawn()`** (`server/src/provinces.ts`). At dawn, each province whose seat is COLD runs one light step for its towns. It covers Q3.8 personality spending, Q3.11 upkeep and soldiers leaving unpaid, garrison refill, stock and prices, taxes to an owner, a steward's objective (Q4b.4), and raids by numbers (an extension of `strife.ts` rolls to cover owned towns, with a report to the owner). It uses `worldRng(salt, site.id, day)`. When a site wakes, it catches up the days since `lastProvinceDay` with the same per-day function. `catchUpSite` still places the units.

Cost: about 300 towns × one roll a day at 2048 tiles. That is small next to the 4 ms step.

**On campaign, owned towns, home included, run light whenever no player or host is near (decision 3; James 2026-12-22: campaign only).** While a host is away on campaign on a streamed world (128+ tiles), only live players, a materialised host and raid groups fighting near a player stay chunk anchors. Town Centers and a town's own colonists stop anchoring by themselves, so a town no player is near goes COLD like any NPC town. Outside campaign (normal adventure play) nothing changes: the home town and other player Town Centers keep anchoring and run in full however far the hero walks. While light, an owned town runs `provinceDawn()` like an NPC town, plus a new player-town part:
- production by numbers: each worker's job gives its daily output (farms, lumber, mines, crafts), food is eaten and stock is updated;
- the build queue advances by builder-days;
- the steward's objective (Q4b.4: industry, army or taxes) decides what the town spends on and trains;
- raids on it are resolved by numbers (garrison and walls against raid strength, seeded dice), with losses applied and a report sent to the owner.

When a player or host comes near, the town wakes: catch-up places people at their work and moves stock, as `catchUpSite` does for NPC towns. Q4b.4's test ("a raid on it is fought and reported") is then met by the by-numbers raid. The light step for player towns is new work; NPC towns already have a catch-up to build on. It belongs with Q4b.3 and Q4b.4.

## 9. World map (Q4b.1, Q4b.2)

- The server sends the plan's `province[]` and `provinces` once per world (a few KB). The client draws borders from them.
- A versioned `worldMap` snapshot (resent only on change, like `relationsVersion`) holds:
  - per province: owner, seat relation tier, besieged or not;
  - markers: towns, camps, hosts, abstract caravans, warbands sighted, ships.
- Moving the host sends a target tile. The server plans a road route with the region pathfinder (E5, and Q3.0h for water) and sets `travel`. The travel time comes from the route length, the load (Q4b.5) and the season (Q4b.11).

## 10. Save format

There are no changes now. Each item adds its own fields when it is built, and bumps `SAVE_VERSION` with a step in `saveMigrations.ts` only then. Old saves don't need to stay compatible before release, but Q4b.1's test still loads a copy of slot1. So the migration steps fill in defaults:
- `regionPlan` version 1 → 2: run `planProvinces` on the saved plan. Worlds without a plan get one province.
- `SiteState.province` comes from the keep tile. `owner` comes from `captured`/`capturedBy` (the player clan, else null). `personality` comes from a site-id hash (Q3.8 "old saves get a personality on load").
- `TownCenter.id` is `tc:<index>` at load time. `owner` comes from `clan`.
- Lists that didn't exist get empty defaults: `hosts` (one host made for each hero on first campaign use), `camps`, `ships`, `crossings`. `WagonState.kind` defaults to `'trade'`, and `from` to the post's town.

Size: `province[]` adds 4096 numbers at 2048 tiles. The other fields are small per town.

## 11. Queue item → stored data → region key

| Item | Stored data | Region key |
|---|---|---|
| Q3.0b | `owner` on town, host, regiment, caravan, steward, camp, ship | owner of whatever it's on; province owner = seat owner |
| Q3.0c | battle state (memory), reinforcement pool | battle cell → province; pool from host or that province's garrison |
| Q3.0d | `Region.country`, sea/lake cells, port flag | cell; `Province.country`, `Province.port` |
| Q3.0g | `Crossing` bridge entries | `Crossing.province` (stored) |
| Q3.1 | festival trader prices per town | town → `SiteState.province` |
| Q3.2 | garrison and party counts uncapped (`garrisonMax`, barracks) | town's province; host for followers |
| Q3.3 | own promotion buildings (tiles) | tile cell → province of the owning town |
| Q3.4 | per-soldier wage/food, clan logistics | soldier `station` → host or town province |
| Q3.5 | one army list (`station` on colonists) | `station` |
| Q3.8 | `SiteState.personality`, `treasury`, town warbands | town province; warband home = `fromSite` province |
| Q3.9 | trade ledger per town (`townLedger.ts`) | town province |
| Q3.10 | army strength near a town, threat per Town Center | Town Center province; nearby = same and neighbour provinces |
| Q3.11 | `SiteState.upkeep`, NPC soldier counts | town province (light step when COLD) |
| Q3.12 | derived days-left (no new store) | host or town |
| Q3.13 | targets only | home town |
| Q3.14 | companion roles: quartermaster (clan/host), steward (`StewardOrder` on a town), captain (`taskForces[].captainId`) | host, town or regiment it serves |
| Q4.1 | read-only view over `station` | host or town |
| Q4.2 | `taskForces[]{ids, captainId, host}` | host's position → province |
| Q4.3 | which 20 are inside (`HostState.mode` / interior), rest wait at the door | the entrance's cell → province |
| Q4.4 | `TownCenter.id`, clan home `TownRef`, host survives | new town's province |
| Q4.6 | `WagonState.via`, earnings (`lastTrip`) | provinces in `via` |
| Q4.7 | `SiteState.garrisonPlayer` / colonist `station.town` | town province |
| Q4.8 | `PrisonerGroup[]` on host or town | holder's province |
| Q4.9 | troop lines per town culture (the town's profile); special towns (forts, ports) add one unit | town province |
| Q4.10 | `SiteDiplo.stance/tribute/requests`, `clan.relations[num]` | town → its province |
| Q4.11 | `SiteState.owner` (stays a SiteState) | town province; province changes owner with it |
| Q4b.1 | `RegionPlan v2` `province[]`, `provinces` | defines provinces |
| Q4b.2 | `HostState.at/travel` | derived from `at` |
| Q4b.3 | `lastProvinceDay` per town | province (dawn step) |
| Q4b.4 | `StewardOrder` on the home town and any owned town; drives the light step while no player is near | that town's province |
| Q4b.5 | `HostState.supplies/capacity/load` | host |
| Q4b.6 | `HostState.shortage` | host |
| Q4b.7 | supply `WagonState` to `{host}` | `via` provinces; raid odds per province |
| Q4b.8 | per-province forage use (`provinces` state: `foragedDay`, `foraged`) | province where the host forages (every land cell has one); cost to its seat, none in your own |
| Q4b.9 | `CampState` | `CampState.province` (stored) |
| Q4b.11 | none stored (global season); route delay rolled per `via` province | `via` |
| Q4c.1 | Dock/Shipyard tiles, `SiteState.port` | town province |
| Q4c.2 | `port.forSale`, `ShipState.hiredFrom/hiredUntilDay` | port town province |
| Q4c.3 | `ShipState.at` | derived; sea = -1 |
| Q4c.4 | `Crossing` ferry | `Crossing.province` |
| Q4c.5 | barge = `WagonState` with `vessel` | `via` |
| Q4c.6 | `ShipState.carrying` host | ship position → province or -1 |
| Q4c.7 | battle state (memory) | battle cell |
| Q4c.8 | `ShipState.crew` (colonists, `station` = ship's host) | ship |
| Q4c.10 | `Crossing` lock/canal | `Crossing.province` |
| Q7.1 | tavern visitor gold per town | town province |
| Q7.4 | fish market prices per town, fish by water type | town province; water type by cell |
| Q7.7 | camp/fort tactics (site) | site province |
| Q7.9 | `owner.profile` everywhere; one host per hero | as Q3.0b |
| Q7.11 | quests pointing at a `TownRef` / province | town province |

Items that store no town or army data: Q3.6, Q3.7, Q4.5, Q4b.10, Q4c.9, Q5.x, Q6.x (Q6.4 map size is a world setting), Q7.2, Q7.3, Q7.5 (reads), Q7.6, Q7.8, Q7.10, Q7.12 (troop/building types, not instances).

## 12. Build order this implies

1. Q3.0b adds `owner` and `TownCenter.id`. Do `TownRef` in the same change.
2. Q3.0d adds `Region.country` and water.
3. `planProvinces` and `RegionPlan v2` go in first in Phase 4b (Q4b.1). Phase 3 and 4 items can save `province` on towns from the start, since the keep tile is enough to compute it.
4. Every later item uses the keys in the table.

## Decisions (James, 2026-12-22)

1. **A campaign region is one town and its land** (about 73 on a 1024 map, about 290 on 2048). Its owner is that town's owner.
2. **The host moves by clicking any spot** on the world map. It follows roads, with travel time from distance, load and season.
3. **On campaign, all owned towns run light while no player or host is near, the home town included. Outside campaign the home town keeps running in full as today (James, 2026-12-22).** The steward decides what they do, and raids on them are resolved by numbers. Full simulation happens only near a player or host (section 8).
4. **Every land cell belongs to its nearest town, however far.** There are no unowned wilds.
5. **A taken town stays a town that you own.** It keeps its people and economy and runs light. "Take over fully" may come later.
6. **Troop lines go by town culture** (the town's profile). Special towns (forts, ports) add one extra unit.
