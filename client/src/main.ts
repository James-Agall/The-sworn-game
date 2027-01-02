import "./clientLog"; // first: keeps early page errors for Settings > Copy log
import "./quietDom";
import { OVERLAYS } from "@colony/shared/overlays";
import { onAchievements, onReignEnd, setupReignEnd } from "./reign";
import { createHeroWork } from "./game/heroWork";
import { setupModeTips } from "./modeTips";
import { setupCoach } from "./coach";
import { setupQuickOrders } from "./quickOrders";
import { useMods } from "./mods";
import { installKeymap } from "./keymap";
import { scaleCanvas, uiScale } from "./uiScale";
import { showStrategyDebug } from "./strategyDebug";
import { setupStorePanel } from "./storePanel";
import { openTaverns, setupTavernPanel } from "./tavernPanel";
import { setupLootPanel } from "./lootPanel";
import { setupMiniOverlay } from "./minigames/overlay";
import {setupPartyUi} from './party';
import { ROLE_RULES } from "@colony/shared/enemyCombat";
import { attackSpec, combatWeapon } from "@colony/shared/combatRules";
import { setupPlayerCombat, combatPose, drawPlayerCombat, drawDuelCue, combatFx } from "./playerCombat";
import { createVillageMarks } from "./game/villageMarks";
import {ChunkInbox} from './chunkInbox';
import {SceneryIndex,staticDepth,groundDepth,orderUnit,depthOf,createDepthOrder,createHiddenHeroOutline} from './sceneDepth';
import {LANDMARK_ART_URLS} from '@colony/shared/landmarkArt';
import {REGION_NATURE_URLS} from "@colony/shared/regionNature";
import { createTownPets } from "./townPets";
import { TOWN_INDUSTRY_URLS } from "@colony/shared/townIndustry";
import { TOWN_HOUSE_URLS, TOWN_ROAD_URLS } from "@colony/shared/organicTowns";
import {COMPLETED_ART_URLS} from './completedArt';
import { updateVitals } from "./vitals";
import {PLAYER_BASES} from "@colony/shared/playerBases";
import { isLargeGate,isWideBridge,fortPartner } from "@colony/shared/fortifications";
import { loadTexture, loadTextures, preloadSheets } from "./atlas";
import "./characterCreator.css";
import { initPerfOverlay } from "./perfOverlay";
import { heroAction, updateHeroActions, resetHeroActions, noteHeroInput } from "./heroActions";
import {heroFrame,loadHeroArt,heroSpriteScale,heroToolDuration} from "./heroRenderer";
import type {HeroTool} from "@colony/shared/herolife";
import {startupMessages} from "./startup";
import { menuPrefs, setupMainMenu, setActiveDifficulty, setActiveRules, saveSlotLabel, clanParam } from "./menu";
import { setShowMe, setupGuide } from "./guide/guidePanel";
import { setupEconomyPanel } from "./economyPanel";
import "./economySkin.css";
import "./menuSkin.css";
import "./ironSkin.css";
import { heroArt, loadHeroAppearanceArt } from "./heroAppearance";
import { type HeroVisual } from "@colony/shared/protocol";
import { autumnFrame, loadAutumnPeople, movementFacing, type Cardinal } from "./autumnAnimations";
import { loadAutumnBuildings, syncAutumnHouses } from "./autumnWorld";
import {
  Application, Container, defaultFilterVert, GlProgram, Graphics, Sprite, Texture,
  TilingSprite,
} from "pixi.js";
import { createGroundItems } from "./groundItems";
import { createFestivalProps } from "./festivals";
import { setupCreative } from "./creative";
import { createLoadingScreen } from "./loadingScreen";
import { GameConnection, createConnectionNotice } from "./connection";
import { makeStructureTextures } from "./structureArt";
const chimneyUrls = Array.from({length: 6}, (_,i)=>`/sprites/chimneySmoke${i}.png`);
import { idleUrls, loadIdles } from "./game/idles";
import { deathUrls, loadDeaths, deathLayer } from "./game/deaths";
import { STRUCTURE_ART_URLS } from "./spriteRegistry";
import { setupZones } from "./zones";
import { fieldTiles } from "./fieldTiles";
import { setupBlueprints } from "./blueprints";
import { BLUEPRINT_TOOL } from "@colony/shared/buildingTemplates";
import {
  ZONE_KIND_COLOR, ZONE_TOOL_ORCHARD, ZONE_TOOL_WATCH, ZONE_TOOL_ANIMAL, ZONE_TOOL_ERASE, ZONE_TOOL_HEMP, ZONE_TOOL_HOME, ZONE_TOOL_STOCKPILE, ZONE_TOOL_WHEAT, isZoneTool,
  type ZoneKind, RESOURCE_CATEGORY,
} from "@colony/shared/zones";
import {
  NEW_STRUCTURE_TILES, ROOM_TOOL_STONE, ROOM_TOOL_WOOD, findRooms, isDoorTile, isFloorTile, isRoomBoundaryTile, isStructureTile,
  rectOutline, rectTiles, wallLineTiles, type Room, FURNITURE_FOOTPRINT, furnitureFootprint,
} from "@colony/shared/structures";
import { type HeroLifeUi, setupHeroLife } from "./herolife";
import { setupHeroTools } from "./herotools";
import { type InteriorUi, setupInterior } from "./interior";
// Solo hero (herolife.ts): set once the hero bar exists; the socket handler forwards dialogue / life to it.
const heroLifeRef: { ui: HeroLifeUi | null } = { ui: null };
const heroToolsRef: { ui: ReturnType<typeof setupHeroTools> | null } = { ui: null };
// Interior fixes 2026-11-27: the last snapshot life.atStore (hero sheet "Deposit to armoury").
let lifeAtStore = false;
// Stardew phase 5c: the building interior view (interior.ts), set up after the world layer.
const interiorRef: { ui: InteriorUi | null } = { ui: null };
// The building the player is inside (interior view key), for the door sound; null outdoors.
let lastInteriorKey: string | null = null;
let combatControls: ReturnType<typeof setupPlayerCombat> | undefined;
import type {
  SiteFaction, SiteSnapshot, SiteRelationSnapshot, QuestSnapshot, RelationTier, ServerMessage, PlayerSnapshot,
  ColonistSnapshot, ColonistKind, MobSnapshot, MobKind, GravestoneSnapshot, TownCenterSnapshot, GearItem,
} from "@colony/shared/protocol";
import { HeroPredictor, NET_TICK_MS, ServerClock, pushSample, sampleAt } from "./netSmoothing";
import { TICK_RATE } from "@colony/shared/protocol"; // long days: respawn-window ETA
import type { WaterSummary } from "@colony/shared/water";
import { PLAYER_WEAPON_KINDS } from "@colony/shared/protocol";
import { applySnapshotDelta, newDeltaClientState } from "@colony/shared/snapshotDelta";
import { RELATION_TIER_NAMES } from "@colony/shared/protocol"; // forts phase D: relation tier labels
import { CAMP_REACH_TILES, CAMP_STRUCTURE_TILES } from "@colony/shared/camps";
import {
  BARN_FIELD_RADIUS_TILES, FOOTPRINT_MAX_SIDE, footprintOf, footprintPartOffsets,
} from "@colony/shared/buildings";
 // Spellcasting skill
import {
  Biome, BUILDING_LEVEL_SNAPSHOT_STRIDE, CONSTRUCTION_SNAPSHOT_STRIDE,
  DAMAGED_BUILDING_SNAPSHOT_STRIDE, HEARTH_SNAPSHOT_STRIDE, FARM_STAGE_SNAPSHOT_STRIDE, FarmStage, GATE_FLAG_OPEN,
  GATE_FLAG_OVERRUN, SITE_TILE_SNAPSHOT_STRIDE, CLAN_TILE_SNAPSHOT_STRIDE, GATE_SNAPSHOT_STRIDE, isRoadTile, isWaterTile, TileType,
} from "@colony/shared/protocol";
import { unitRole } from "@colony/shared/protocol";
import { planOrderFormation } from "@colony/shared/formation";
import { StrategyCamera, TACTICAL_ZOOM, WHEEL_ZOOM_STEP } from "./strategy/camera";
import { AdventureCamera, readAdventurePrefs } from "./adventure";
import { StrategyBanners, StrategyFog } from "./strategy/lod";
import type { LodBand } from "./strategy/lod";
import { ORDER_COLORS } from "./strategy/orders";
import {
  MAX_CHUNKS_PER_REQUEST, decodeByteRuns,
} from "@colony/shared/streaming";

import { inCategory, type ToolCategory, TOOL_CATEGORIES, TOOLS, TOOL_NONE } from "./tools";
import {
  WORKER_KINDS, GARRISON_TILES, SELECTION_COLOR,
  DRAG_THRESHOLD_PX, UNIT_HIT_RADIUS, STANCE_HOTKEYS, COMMANDABLE_KINDS, MOB_VISUALS, MOB_KINDS, MOB_SPRITE_URL_OVERRIDES, MOB_TINT,
  artUrl, COLONIST_ANIM_URLS, COLONIST_OPTIONAL_ANIM_URLS, TIER_ART_KINDS, COLONIST_TIER_ANIM_URLS,
  CAVALRY_CHARGE_URL, CHARGE_DUST_URL, SIEGE_WRECK_URLS, COLONIST_STANDIN_TINT, COLONIST_KIND_HEIGHT, COLONIST_STATIC_URL_OVERRIDES, PLAYER_ANIM_URLS,
  MOB_VARIANT_URLS, MOB_OPTIONAL_VARIANT_URLS,
  GOBLIN_RIDER_VET_URLS, SUMMONED_URLS, WARLORD_URLS, WARLORD_ANIM_SIZE, MOB_ANIM_FIT_LONGER_SIDE, stableHash,
  MOB_SPRITE_SIZE_PER_RADIUS, mobHitRadius,
} from "./unitVisuals";
import {
  HERO_VISUAL_KIND, ORCHARD_TREE_URLS, TILE_SPRITE_FILES, TILE_OPTIONAL_ART, SITE_VARIANT_ART_NAMES, TILE_OPTIONAL_ALT_ART, WALL_PIECE_SETS, type WallPieceSet, wallPieceUrl, moatPieceUrl, MOAT_ART_URLS,
  WALL_ART_URLS, TILE_STANDIN_TINT, TILE_ANIM, FIRE_FLAME_WIDTH, BUILDING_FLAME_URLS, BUILDING_FLAME_MS,
  MAX_FIRE_OVERLAYS, FARM_STAGE_ART, TILE_LEVEL_ART, WAGON_ART_URLS, BLACKSMITH_FORGE_URLS, BLACKSMITH_FORGE_FRAME_MS, TOWN_CENTER_LEVEL_FIT,
  TOWN_CENTER_MARKER_URL, DEER_FALLEN_URL, GRAVESTONE_URLS,
  GRAVESTONE_HEIGHT, WILDLIFE, DEER_WALK_URLS, DEER_GRAZE_URLS, WILDLIFE_OPTIONAL_URLS,
  BLOOD_URLS, BLOOD_DEATH_VARIANTS, BLOOD_DEATH_SIZE, BLOOD_ALPHA, BLOOD_MAX, FX_URLS, FX_ANIM_URLS, BOULDER_URLS,
  BOULDER_IMPACT_URLS, WOUND_URLS, WOUND_LARGE_URLS, COBBLE_FILL, ROAD_ART_URLS,
  HUNGER_SIGIL_URLS, HUNGER_AURA_URLS, mobRenderScale, BATTERED_POSE_URLS,
  BUILDING_VISUAL_SCALE,
  TILE_SPRITE_MAX_WIDTH_TILES, TILE_SPRITE_MAX_HEIGHT_TILES, type EntityVisual, COLONIST_KINDS, COLONIST_SPRITE_HEIGHT, PLAYER_SPRITE_HEIGHT, HUMAN_CHAR_PX,
  NATURE_DECOR, PLAYER_RECOLOR_FRAG,
} from "./worldVisuals";
import {
  sound,
} from "./soundTriggers";
import type {
  AnimSet, FacingMap, MobVariant, AnimMode, AnimState, SiteView, FireOverlay, CritterKind, LeftPress, OrderPress,
} from "./game/types";
import { setupHudLayout } from "./game/hudLayout";
import { createHeroPick } from "./strategy/heroPick";
import { encounterKind } from "@colony/shared/encounters";
import { trimmed } from "./game/portrait";
import { npcVariantFrame } from "./npcVariants";
import { createSavePanel } from "./game/savePanel";
import { createGameOver } from "./game/gameOver";
import { createHudStatus } from "./game/hudStatus";
import { refreshTownCard } from "./game/townCard";
import { createSoundHooks, setMusicFestival, setMusicInside } from "./game/soundHooks";
import { createFightArrows } from "./game/fightArrows";
import { createMinimap } from "./game/minimap";
import { createHeroSheet } from "./game/heroSheet";
import { createSpellBar } from "./game/spellBar";
import { createHudPanels } from "./game/hudPanels";
import { createTimeControls } from "./game/timeControls";
import { createBuildingPanel } from "./game/buildingPanel";
import { isTradeTile, openCraftWindow, setCraftHeroInside } from "./craftWindow";
import { buildProblem, inOrderRange } from "./strategy/buildCheck";
import { manageStyles } from "./strategy/manage";
import { setupKeyStrip } from "./keyStrip";
import { closeWindows, setMenuCount, setupMenus, windowsOpen } from "./game/menus";
import { createBoundPrisoners } from "./game/boundPrisoners";
import { setupTownsWindow } from "./strategy/towns";
import { setupArmyWindow } from "./strategy/army";
import { setupWorldMap } from "./strategy/worldMap";
import { createStrategyView } from "./game/strategyView";
import { createSelection } from "./game/selection";
import { createToolbar } from "./game/toolbar";
import { createEffects } from "./game/effects";
import { createUnitSprites } from "./game/unitSprites";
import { createWildlife } from "./game/wildlife";
import { createBoats } from "./game/boats";
import { createSeaBeasts } from "./game/seaBeasts";
import { createTileSprites } from "./game/tileSprites";

// ?server=ws://127.0.0.1:<port> overrides the built-in address (the desktop app runs its server on a free port).
const SERVER_URL = new URLSearchParams(location.search).get("server") || import.meta.env.VITE_SERVER_URL || "ws://localhost:8080";
// The same server answers plain HTTP: GET /saves lists the save slots (the menu has no socket yet).
// Main menu Continue / Load Game: the slot to load right after the first welcome (else null).
// The startup choice separates a new world, saved-game loading and a side-effect-free match join.
// Village life phase 5: the close adventure camera (on unless ?camera=classic / the setting) and whether a game
// starts in strategy view (?view=strategy / the setting). Read once; the settings apply from the next page load.
const adventurePrefs = readAdventurePrefs(location.search, (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
});





async function main() {
  let bloodBannerId:string|undefined;
  const app = new Application();
  // roundPixels: sprites land on whole screen pixels (no shimmer while panning); the adventure zoom is whole-number too.
  await app.init({ background: "#1a1a1a", resizeTo: window, roundPixels: true, resolution: uiScale(), autoDensity: true,
    // Tab is the strategy mode key here: to Pixi it means "a screen reader is in use", and it then walks the whole scene every frame for good.
    accessibilityOptions: { activateOnTab: false } });
  scaleCanvas(app);
  const perf = initPerfOverlay(app);
  document.getElementById("app")!.appendChild(app.canvas);

  const colonistUrls = COLONIST_KINDS.map((kind) => COLONIST_STATIC_URL_OVERRIDES[kind] ?? `/sprites/${kind}.png`);
  const mobUrls = MOB_KINDS.map((kind) => MOB_SPRITE_URL_OVERRIDES[kind] ?? `/sprites/${kind}.png`);
  const tileSpriteEntries = Object.entries(TILE_SPRITE_FILES).map(
    ([tile, file]) => [Number(tile), `/sprites/${file}.png`] as const
  );
  // Extra variants not tied 1:1 to a TileType: extra Iron Ore looks and two grass-floor
  // textures, picked per-tile-position for visual variety instead of one fixed art per type.
  const EXTRA_URLS = [
    "/sprites/ironOre2.png",
    "/sprites/ironOre3.png",
    "/sprites/gateWoodOpen.png",
    "/sprites/grassFloor1.png",
    "/sprites/grassFloor2.png",
    "/sprites/hillsFloor.png",
    "/sprites/swampFloor.png",
    "/sprites/sandFloor.png",
    "/sprites/dirtFloor.png",
    ...NATURE_DECOR.map((d) => d.url),
    ...GRAVESTONE_URLS,
    ...BLOOD_URLS,
    ...DEER_WALK_URLS,
    ...DEER_GRAZE_URLS,
    ...WILDLIFE.crow.frames,
    ...WILDLIFE.frog.frames,
    ...Object.values(FX_URLS),
    ...BUILDING_FLAME_URLS,
    ...Object.values(FX_ANIM_URLS).flat(),
    ...WOUND_URLS,
    ...WOUND_LARGE_URLS,
    ...Object.values(TILE_ANIM).flatMap((a) => a!.urls),
    ...ROAD_ART_URLS,
    ...HUNGER_SIGIL_URLS.filter(Boolean),
    ...HUNGER_AURA_URLS.filter(Boolean),
    ...Object.values(BATTERED_POSE_URLS),
  ];
  const ANIM_URLS = [
    ...Object.values(COLONIST_ANIM_URLS).flatMap((a) => [...a.walk, ...a.action]),
    ...PLAYER_ANIM_URLS.walk,
    ...PLAYER_ANIM_URLS.action,
    ...Object.values(MOB_VARIANT_URLS).flatMap((variants) =>
      variants.flatMap((v) => [...(v.idle ? [v.idle] : []), ...(v.walk ?? []), ...(v.action ?? [])])
    ),
  ];
  // Art that may not exist yet (stand-ins cover it). Loaded one by one so a missing file can't fail
  // the main load below, which throws on any missing URL.
  async function loadOptionalTextures(urls: string[]): Promise<Record<string, Texture>> {
    const out: Record<string, Texture> = {};
    await Promise.all(
      urls.map(async (url) => {
        try {
          const texture = await loadTexture(url);
          if (texture) {
            texture.source.scaleMode = "nearest";
            out[url] = texture;
          }
        } catch {
          // Not delivered yet: keep the stand-in.
        }
      })
    );
    return out;
  }
  const optionalTexturesPromise = loadOptionalTextures([
    ...deathUrls, ...idleUrls,
    ...Object.values(COLONIST_OPTIONAL_ANIM_URLS).flatMap((a) => [...a!.walk, ...a!.action, ...a!.carry]),
    ...Object.values(COLONIST_TIER_ANIM_URLS).flatMap((tiers) => tiers.flatMap((a) => [...a.walk, ...a.action])),
    ...BLACKSMITH_FORGE_URLS, ...chimneyUrls,
    ...WAGON_ART_URLS.flatMap((u) => [...u.walk, u.idle, ...u.hit]),
    ...[...Object.values(TILE_OPTIONAL_ART), ...Object.values(TILE_OPTIONAL_ALT_ART)].map((name) => `/sprites/${name}.png`),
    ...Object.values(FARM_STAGE_ART).flatMap((stages) => Object.values(stages!).map(artUrl)),
    ...Object.values(TILE_LEVEL_ART).flatMap((names) => names!.map(artUrl)),
    ...SITE_VARIANT_ART_NAMES.map(artUrl),
    ...ORCHARD_TREE_URLS,
    TOWN_CENTER_MARKER_URL,
    DEER_FALLEN_URL,
    ...Object.values(WILDLIFE_OPTIONAL_URLS).flatMap((a) => [...a.walk, ...a.idle, ...a.run]),
    CAVALRY_CHARGE_URL,
    CHARGE_DUST_URL,
    ...Object.values(SIEGE_WRECK_URLS).flatMap((byKind) => Object.values(byKind) as string[]),
    ...Object.values(MOB_OPTIONAL_VARIANT_URLS).flatMap((v) => [...v!.walk, ...v!.action]),
    ...GOBLIN_RIDER_VET_URLS.walk,
    ...GOBLIN_RIDER_VET_URLS.action,
    ...SUMMONED_URLS.walk,
    ...SUMMONED_URLS.action,
    ...WARLORD_URLS.walk,
    ...WARLORD_URLS.action,
    ...WARLORD_URLS.roar,
    WARLORD_URLS.idle,
    ...BOULDER_URLS,
    ...BOULDER_IMPACT_URLS,
    ...WALL_ART_URLS,
    ...MOAT_ART_URLS, ...COMPLETED_ART_URLS,
    ...STRUCTURE_ART_URLS,
    ...Array.from({length:16},(_,i)=>`/sprites/fortifications/rampart_${String(i).padStart(2,"0")}.png`),
    ...TOWN_HOUSE_URLS, ...TOWN_ROAD_URLS, ...TOWN_INDUSTRY_URLS, ...REGION_NATURE_URLS, ...LANDMARK_ART_URLS, ...['cave-entrance','ruin-entrance','rock-block','rock-ridge'].map(n=>`/sprites/regions-v3/${n}.png`),
    ...["blacksmith-v3","charcoal-v3","quest-board"].map(n=>`/sprites/towns-v2/${n}.png`),
    ...PLAYER_BASES.map(b=>`/sprites/player-bases/${b.id}.png`),
    ...["bed","chair","chest","table","hearth","shelf","wardrobe"].flatMap(p=>["n","e","s","w"].map(f=>`/sprites/interiors-v2/${p}_${f}.png`)),
    ...["gate_h_closed","gate_h_open","gate_v_closed","gate_v_open","bridge_h_closed","bridge_h_open","bridge_v_closed","bridge_v_open","ladder_h","ladder_v","fence_h","fence_v"].map(n=>`/sprites/fortifications/${n}.png`),
    ...["grain", "meat", "fruit", "wood", "rock", "iron", "wool", "cotton", "clothes", "tools", "luxuryItems", "gold", "alcohol"].map(res => `/sprites/icon-${res}.png`),
  ]);
  // De-duplicated: some images appear in more than one list (e.g. a frame reused across cycles),
  // and each URL should be requested once and resolve to one shared Texture.
  const loadedTextures = await loadTextures(
    Array.from(
      new Set([
        ...colonistUrls,
        "/sprites/player.png",
        ...mobUrls,
        ...tileSpriteEntries.map(([, url]) => url),
        ...EXTRA_URLS,
        ...ANIM_URLS,
      ])
    )
  );
  for (const texture of Object.values(loadedTextures)) texture.source.scaleMode = "nearest";
  const optionalTextures = await optionalTexturesPromise;
  loadDeaths(optionalTextures);
  loadIdles(optionalTextures);
  const deaths = deathLayer();
  app.ticker.add(() => deaths.tick(performance.now()));
  await Promise.all([loadAutumnPeople(), loadAutumnBuildings()]);
  const COLONIST_TEXTURES = Object.fromEntries(
    COLONIST_KINDS.map((kind, i) => [kind, loadedTextures[colonistUrls[i]]])
  ) as Record<ColonistKind, Texture>;
  const PLAYER_TEXTURE = loadedTextures["/sprites/player.png"];
  await Promise.all([loadHeroAppearanceArt(), loadHeroArt()]);
  const MOB_TEXTURES = Object.fromEntries(
    MOB_KINDS.map((kind, i) => [kind, loadedTextures[mobUrls[i]]])
  ) as Partial<Record<MobKind, Texture>>;
  // Keyed by TileType value; only types with sourced art have an entry.
  const TILE_TEXTURES = new Map<number, Texture>(
    tileSpriteEntries.map(([tile, url]) => [tile, loadedTextures[url]])
  );
  const TILE_TINT = new Map<number, number>(Object.entries(TILE_STANDIN_TINT).map(([tile, tint]) => [Number(tile), tint!]));
  for (const [tile, name] of Object.entries(TILE_OPTIONAL_ART)) {
    const texture = optionalTextures[`/sprites/${name}.png`];
    if (!texture) continue;
    TILE_TEXTURES.set(Number(tile), texture);
    TILE_TINT.delete(Number(tile));
  }
  // Only used where the tile's own optional art loaded too (an alt next to a tinted stand-in would clash).
  const TILE_ALT_TEXTURES = new Map<number, Texture>();
  for (const [tile, name] of Object.entries(TILE_OPTIONAL_ALT_ART)) {
    const texture = optionalTextures[`/sprites/${name}.png`];
    if (texture && !TILE_TINT.has(Number(tile))) TILE_ALT_TEXTURES.set(Number(tile), texture);
  }
  // Building tiers were generated as separate images and don't necessarily share proportions —
  // a busier/larger-canvas upgrade art can end up box-fit SMALLER than the tier before it, which
  // reads as the building shrinking when it upgrades. Force each tier's rendered height to be at
  // least as tall as the previous tier's (exceeding the normal max-box cap if it has to), so
  // upgrades only ever look the same size or bigger, never smaller.
  const TILE_TIER_FAMILIES: TileType[][] = [
    [TileType.House, TileType.BigHouse, TileType.HouseLevel2],
    [TileType.KnightPost, TileType.CastleLevel2, TileType.CastleLevel3],
    [TileType.MilitiaPost, TileType.MilitiaCamp2, TileType.MilitiaCamp3],
  ];
  const TILE_MIN_RENDER_HEIGHT = new Map<number, number>();
  for (const family of TILE_TIER_FAMILIES) {
    let runningMinHeight = 0;
    for (const tile of family) {
      const texture = TILE_TEXTURES.get(tile);
      if (!texture) continue;
      // tileSize isn't assigned yet this early in setup (it's only ever 32 regardless, set from
      // the same default `let tileSize = 32` declared below), so use the literal here.
      const naturalScale = Math.min(
        (32 * TILE_SPRITE_MAX_WIDTH_TILES) / texture.width,
        (32 * TILE_SPRITE_MAX_HEIGHT_TILES) / texture.height
      ) * (BUILDING_VISUAL_SCALE[tile] ?? 1);
      const renderHeight = Math.max(naturalScale * texture.height, runningMinHeight);
      TILE_MIN_RENDER_HEIGHT.set(tile, renderHeight);
      runningMinHeight = renderHeight;
    }
  }
  const IRON_ORE_VARIANTS = [
    TILE_TEXTURES.get(TileType.IronOre)!,
    loadedTextures["/sprites/ironOre2.png"],
    loadedTextures["/sprites/ironOre3.png"],
  ];
  const GRASS_FLOOR_VARIANTS = [
    loadedTextures["/sprites/grassFloor1.png"],
    loadedTextures["/sprites/grassFloor2.png"],
  ];
  const HILLS_FLOOR_TEXTURE = loadedTextures["/sprites/hillsFloor.png"];
  const GATE_OPEN_TEXTURE = loadedTextures["/sprites/gateWoodOpen.png"];
  // Modular building: atlas art for doors, windows, floors, furniture and roofs (spriteRegistry.ts), each falling
  // back to its procedural stand-in (structureArt.ts) when the png is missing.
  const STRUCTURE_TEXTURES = makeStructureTextures(optionalTextures);
  // Only complete 16-piece sets (see WALL_PIECE_SETS).
  const WALL_PIECE_TEXTURES = new Map<WallPieceSet, Texture[]>();
  for (const set of WALL_PIECE_SETS) {
    const pieces = Array.from({ length: 16 }, (_, mask) => optionalTextures[wallPieceUrl(set, mask)]);
    if (pieces.every(Boolean)) WALL_PIECE_TEXTURES.set(set, pieces);
  }
  const MOAT_PIECES = Array.from({ length: 16 }, (_, mask) => optionalTextures[moatPieceUrl(mask)]);
  const MOAT_PIECE_TEXTURES = MOAT_PIECES.every(Boolean) ? MOAT_PIECES : undefined;
  const SWAMP_FLOOR_TEXTURE = loadedTextures["/sprites/swampFloor.png"];
  const NATURE_DECOR_TEXTURES = NATURE_DECOR.map((d) => ({ texture: loadedTextures[d.url], height: d.height }));
  // tile -> FarmStage -> texture, only for stage art that loaded.
  const FARM_STAGE_TEXTURES = new Map<number, Map<number, Texture>>();
  for (const [tile, stages] of Object.entries(FARM_STAGE_ART)) {
    const byStage = new Map<number, Texture>();
    for (const [stage, name] of Object.entries(stages!)) {
      const texture = optionalTextures[artUrl(name!)];
      if (texture) byStage.set(Number(stage), texture);
    }
    FARM_STAGE_TEXTURES.set(Number(tile), byStage);
  }
  // tile -> [lv1, lv2, lv3] tier textures (undefined where the file is missing).
  const TILE_LEVEL_TEXTURES = new Map<number, (Texture | undefined)[]>(
    Object.entries(TILE_LEVEL_ART).map(([tile, names]) => [Number(tile), names!.map((n) => optionalTextures[artUrl(n)])])
  );
  // Same "never shrink on upgrade" rule as TILE_TIER_FAMILIES, per level of a leveled building.
  const TILE_LEVEL_MIN_HEIGHT = new Map<string, number>();
  for (const [tile, textures] of TILE_LEVEL_TEXTURES) {
    if (tile === TileType.TownCenter) continue;
    let runningMinHeight = 0;
    textures.forEach((texture, i) => {
      if (!texture) return;
      const naturalScale =
        Math.min((32 * TILE_SPRITE_MAX_WIDTH_TILES) / texture.width, (32 * TILE_SPRITE_MAX_HEIGHT_TILES) / texture.height) *
        (BUILDING_VISUAL_SCALE[tile as TileType] ?? 1);
      runningMinHeight = Math.max(naturalScale * texture.height, runningMinHeight);
      TILE_LEVEL_MIN_HEIGHT.set(`${tile}:${i + 1}`, runningMinHeight);
    });
  }
  const TOWN_CENTER_MARKER_TEXTURE = optionalTextures[TOWN_CENTER_MARKER_URL];
  // Forts phase E: a level's wagon art only when its walk + idle frames all loaded (hit frames optional).
  const WAGON_TEXTURES = WAGON_ART_URLS.map((u) => {
    const walk = u.walk.map((x) => optionalTextures[x]);
    const idle = optionalTextures[u.idle];
    if (!idle || !walk.every(Boolean)) return null;
    const hit = u.hit.map((x) => optionalTextures[x]);
    return { walk, idle, hit: hit.every(Boolean) ? hit : null };
  });
  const DEER_FALLEN_TEXTURE = optionalTextures[DEER_FALLEN_URL];
  const TILE_ANIM_TEXTURES = new Map<number, { frames: Texture[]; frameMs: number; phased: boolean }>(
    Object.entries(TILE_ANIM).map(([tile, a]) => [
      Number(tile),
      { frames: a!.urls.map((u) => loadedTextures[u]), frameMs: a!.frameMs, phased: a!.phased },
    ])
  );
  const FIRE_FRAMES = BUILDING_FLAME_URLS.map((url) => loadedTextures[url]);
  const FIRE_FRAME_MS = BUILDING_FLAME_MS;
  const GRAVESTONE_TEXTURES = GRAVESTONE_URLS.map((url) => loadedTextures[url]);
  const BLOOD_TEXTURES = BLOOD_URLS.map((url) => loadedTextures[url]);
  const FX_TEXTURES = {
    slash: loadedTextures[FX_URLS.slash],
    spark: loadedTextures[FX_URLS.spark],
    poof: loadedTextures[FX_URLS.poof],
    arrow: loadedTextures[FX_URLS.arrow],
  };
  const FX_ANIM_TEXTURES = Object.fromEntries(
    Object.entries(FX_ANIM_URLS).map(([k, urls]) => [k, urls.map((u) => loadedTextures[u])])
  ) as Record<keyof typeof FX_ANIM_URLS, Texture[]>;
  const WOUND_TEXTURES = WOUND_URLS.map((u) => loadedTextures[u]);
  const WOUND_LARGE_TEXTURES = WOUND_LARGE_URLS.map((u) => loadedTextures[u]);
  const roadTexture = (name: string) => loadedTextures[`/sprites/${name}.png`];
  const HUNGER_SIGIL_TEXTURES = HUNGER_SIGIL_URLS.map((u) => (u ? loadedTextures[u] : undefined));
  const HUNGER_AURA_TEXTURES = HUNGER_AURA_URLS.map((u) => (u ? loadedTextures[u] : undefined));
  const BATTERED_POSE_TEXTURES = new Map<string, Texture>(
    Object.entries(BATTERED_POSE_URLS).flatMap(([kind, url]) => (loadedTextures[url] ? [[kind, loadedTextures[url]] as const] : []))
  );
  // `renderSize` is the first walk frame's rendered height, or its longer side with `fitLongerSide`.
  function opaqueWidthPx(tex: Texture): number {
    try {
      const src = (tex.source as unknown as { resource?: CanvasImageSource }).resource;
      const w = Math.round(tex.frame.width), h = Math.round(tex.frame.height);
      if (!src || !w || !h) return tex.width;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(src, tex.frame.x, tex.frame.y, w, h, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data;
      let l = w, r = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) { if (x < l) l = x; if (x > r) r = x; }
      return r >= l ? r - l + 1 : tex.width;
    } catch {
      return tex.width;
    }
  }
  function buildAnimSet(
    urls: { walk: string[]; action: string[] },
    renderSize: number,
    fitLongerSide = false,
    textures: Record<string, Texture> = loadedTextures
  ): AnimSet {
    const walk = urls.walk.map((u) => textures[u]);
    const refHeight = walk[0].height;
    // Long beasts fit their drawn length (opaque width), not the padded canvas width.
    const refSize = fitLongerSide ? Math.max(opaqueWidthPx(walk[0]), refHeight) : refHeight;
    return { walk, action: urls.action.map((u) => textures[u]), scale: renderSize / refSize, refHeight };
  }
  // Feet sit on each frame's bottom edge; pin them to where the first walk frame's feet land when
  // that frame is center-anchored, so switching between rows of different heights doesn't hop.
  function showAnimFrame(sprite: Sprite, set: AnimSet, texture: Texture) {
    sprite.texture = texture;
    sprite.scale.set(set.scale);
    sprite.anchor.set(0.5, 1 - set.refHeight / (2 * texture.height));
  }
  // All art is drawn facing right; flip horizontally (negate scale.x, since every sprite is
  // center-anchored) when net horizontal movement is leftward. Tracked per entity id in one of
  // three category maps (colonist/mob/player ids aren't guaranteed disjoint, so a single shared
  // map risks one category's prune deleting another's live entry), independent of any animation
  // state so it applies equally to animated and single-pose sprites. A small dead zone (the same
  // >0.5px threshold used for walk-vs-idle elsewhere) avoids flicker from sub-pixel jitter while
  // genuinely stationary; moving purely vertically keeps the last facing instead of snapping back
  // to a default.
  const colonistFacing: FacingMap = new Map();
  const mobFacing: FacingMap = new Map();
  const playerFacing: FacingMap = new Map();
  const autumnDirections = new Map<string, Cardinal>();
  let heroToolPose: {tool:HeroTool;row?:number;facing:Cardinal;started:number;duration:number}|null=null;
  function getFacing(map: FacingMap, id: string, x: number): boolean {
    const prev = map.get(id);
    if (!prev) {
      map.set(id, { lastX: x, facingRight: true });
      return true;
    }
    const dx = x - prev.lastX;
    prev.lastX = x;
    if (Math.abs(dx) > 0.5) prev.facingRight = dx > 0;
    return prev.facingRight;
  }
  function applyFacing(sprite: Sprite, facingRight: boolean) {
    sprite.scale.x = Math.abs(sprite.scale.x) * (facingRight ? 1 : -1);
  }
  function pruneFacing(map: FacingMap, seenIds: Set<string>) {
    for (const id of Array.from(map.keys())) {
      if (!seenIds.has(id)) map.delete(id);
    }
  }
  const COLONIST_ANIMS = Object.fromEntries(
    Object.entries(COLONIST_ANIM_URLS).map(([kind, urls]) => [
      kind,
      buildAnimSet(urls, COLONIST_KIND_HEIGHT[kind as ColonistKind] ?? COLONIST_SPRITE_HEIGHT),
    ])
  ) as Record<ColonistKind, AnimSet>;
  // Tint per kind while it still renders a stand-in set (cleared below when its own art loaded).
  const COLONIST_TINT = new Map<string, number>(Object.entries(COLONIST_STANDIN_TINT).map(([k, t]) => [k, t!]));
  for (const [kind, urls] of Object.entries(COLONIST_OPTIONAL_ANIM_URLS)) {
    if (![...urls!.walk, ...urls!.action].every((u) => optionalTextures[u])) continue;
    const walk = urls!.walk.map((u) => optionalTextures[u]);
    const action = urls!.action.map((u) => optionalTextures[u]);
    const carry = urls!.carry.every((u) => optionalTextures[u]) ? urls!.carry.map((u) => optionalTextures[u]) : undefined;
    COLONIST_ANIMS[kind as ColonistKind] = {
      walk,
      action,
      carry: carry && carry.length > 0 ? carry : undefined,
      scale: (urls!.height ?? COLONIST_KIND_HEIGHT[kind as ColonistKind] ?? COLONIST_SPRITE_HEIGHT) / walk[0].height,
      refHeight: walk[0].height,
    };
    COLONIST_TINT.delete(kind);
  }
  // The charge pose only goes with the rider's own set (not the player stand-in).
  const CAVALRY_CHARGE_TEXTURE = COLONIST_TINT.has("cavalry") ? undefined : optionalTextures[CAVALRY_CHARGE_URL];
  const CHARGE_DUST_TEXTURE = optionalTextures[CHARGE_DUST_URL];
  // Militia/Spearman/Pikeman were generated together on one shared sheet at one consistent body
  // scale, but Spearman/Pikeman's raised polearm pushes their own walk canvas well past their
  // actual body height (Pikeman's canvas is 254px tall - genuine pike art, not padding - versus
  // ~180px for Militia, who holds nothing overhead). Deriving `scale` from each kind's own canvas
  // height (buildAnimSet's normal behavior) under-scales those two kinds' bodies badly. Reuse
  // Militia's canvas height - the only un-inflated reference in the trio - for all three, so their
  // bodies render at a consistent size and the polearms are free to extend further above that
  // without shrinking the character holding them. `refHeight` (used for the feet-anchor math
  // across rows) is left untouched; only `scale` changes.
  const militiaRefHeight = COLONIST_ANIMS.militia.refHeight;
  for (const kind of ["militia", "spearman", "pikeman"] as ColonistKind[]) {
    COLONIST_ANIMS[kind].scale = COLONIST_SPRITE_HEIGHT / militiaRefHeight;
  }
  // Height in px of the drawn body (alpha bounding box) of a frame; falls back to the frame height.
  const charHeightCache = new WeakMap<Texture, number>();
  function charHeightPx(tex: Texture): number {
    const hit = charHeightCache.get(tex);
    if (hit) return hit;
    let h = tex.frame.height;
    try {
      const src = (tex.source as unknown as { resource?: CanvasImageSource }).resource;
      if (src) {
        const w = Math.max(1, Math.round(tex.frame.width));
        const fh = Math.max(1, Math.round(tex.frame.height));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = fh;
        const g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(src, tex.frame.x, tex.frame.y, w, fh, 0, 0, w, fh);
        const d = g.getImageData(0, 0, w, fh).data;
        // Body = the largest blob after a 1 px erosion: thin spear / pike shafts, bow strings and plumes fall away,
        // so a raised weapon does not shrink the person holding it. Its top to the lowest opaque row (the feet).
        const op = new Uint8Array(w * fh);
        let bot = -1;
        for (let i = 0; i < w * fh; i++) if (d[i * 4 + 3] > 20) { op[i] = 1; bot = Math.floor(i / w); }
        const er = new Uint8Array(w * fh);
        for (let y = 1; y < fh - 1; y++) for (let x = 1; x < w - 1; x++) {
          let all = 1;
          for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1; dx++) if (!op[(y + dy) * w + x + dx]) { all = 0; break; }
          er[y * w + x] = all;
        }
        const seen = new Uint8Array(w * fh);
        let bestN = 0, bestTop = -1;
        for (let s = 0; s < w * fh; s++) {
          if (!er[s] || seen[s]) continue;
          const stack = [s];
          seen[s] = 1;
          let n = 0, topY = fh;
          while (stack.length) {
            const i = stack.pop()!;
            n++;
            const y = Math.floor(i / w), x = i % w;
            if (y < topY) topY = y;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const yy = y + dy, xx = x + dx;
              if (yy < 0 || xx < 0 || yy >= fh || xx >= w) continue;
              const j = yy * w + xx;
              if (er[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
            }
          }
          if (n > bestN) { bestN = n; bestTop = topY - 1; }
        }
        if (bestTop >= 0 && bot >= bestTop) h = bot - bestTop + 1;
      }
    } catch { /* keep the frame height */ }
    charHeightCache.set(tex, h);
    return h;
  }
  // All humans share one drawn body height (HUMAN_CHAR_PX), measured from each set's first walk frame.
  const NON_HUMAN_COLONISTS = new Set(["cavalry", "batteringRam", "catapult", "wagon"]);
  for (const [kind, set] of Object.entries(COLONIST_ANIMS)) {
    if (NON_HUMAN_COLONISTS.has(kind) || !set.walk[0]) continue;
    set.scale = HUMAN_CHAR_PX / charHeightPx(set.walk[0]);
  }
  // Scale for a human frame from an autumn library sheet (task / tool / life directions, hero classes, village
  // life): the sheet's tallest standing body among the first four frames of `row`, so every frame of that sheet
  // (all rows share one export scale) draws the body at HUMAN_CHAR_PX like the walk sets.
  const autumnHumanScaleCache = new Map<string, number>();
  function autumnHumanScale(sheet: string, row = 0): number | undefined {
    const k = `${sheet}/${row}`;
    const hit = autumnHumanScaleCache.get(k);
    if (hit) return hit;
    const frames = [0, 1, 2, 3].map((c) => autumnFrame(sheet, row, c)).filter((t): t is Texture => !!t);
    if (!frames.length) return undefined;
    const s = HUMAN_CHAR_PX / Math.max(...frames.map(charHeightPx));
    autumnHumanScaleCache.set(k, s);
    return s;
  }
  // kind -> [T1, T2, T3] armour-tier sets (undefined where a file is missing, or the base set is a stand-in).
  const COLONIST_TIER_ANIMS = new Map<string, (AnimSet | undefined)[]>(
    TIER_ART_KINDS.map((kind) => {
      const base = COLONIST_ANIMS[kind];
      return [
        kind,
        COLONIST_TIER_ANIM_URLS[kind].map((urls) => {
          if (COLONIST_TINT.has(kind) || ![...urls.walk, ...urls.action].every((u) => optionalTextures[u])) return undefined;
          const walk = urls.walk.map((u) => optionalTextures[u]);
          // Humans: each tier's own measured body (a plumed T3 helm must not shrink the body); riders keep the base scale.
          const scale = NON_HUMAN_COLONISTS.has(kind) ? base.scale : HUMAN_CHAR_PX / charHeightPx(walk[0]);
          return { walk, action: urls.action.map((u) => optionalTextures[u]), scale, refHeight: walk[0].height };
        }),
      ];
    })
  );
  // Gear tiers 2026-12-10: the art sets are bronze / iron / steel = armour tiers 2-4; tier-1 leather keeps the base set
  // (and the armour-tier ring).
  const summonedWalk = SUMMONED_URLS.walk.map((u) => optionalTextures[u]), summonedAction = SUMMONED_URLS.action.map((u) => optionalTextures[u]);
  const SUMMONED_ANIM: AnimSet | undefined = [...summonedWalk, ...summonedAction].every(Boolean)
    ? { walk: summonedWalk, action: summonedAction, scale: HUMAN_CHAR_PX / charHeightPx(summonedWalk[0]), refHeight: summonedWalk[0].height }
    : undefined;
  const colonistTierSet = (c: ColonistSnapshot): AnimSet | undefined =>
    c.summoned && SUMMONED_ANIM ? SUMMONED_ANIM :
    c.kind === "hero" || !c.armourTier || c.armourTier < 2 ? undefined : COLONIST_TIER_ANIMS.get(c.kind)?.[c.armourTier - 2];
  const BLACKSMITH_FORGE_TEXTURES = BLACKSMITH_FORGE_URLS.every((u) => optionalTextures[u])
    ? BLACKSMITH_FORGE_URLS.map((u) => optionalTextures[u])
    : undefined;
  const MOB_VARIANTS = Object.fromEntries(
    Object.entries(MOB_VARIANT_URLS).map(([kind, variants]) => {
      const size = MOB_VISUALS[kind as MobKind].radius * MOB_SPRITE_SIZE_PER_RADIUS;
      return [
        kind,
        variants.map((v): MobVariant => {
          const anim =
            v.walk && v.action
              ? buildAnimSet({ walk: v.walk, action: v.action }, size, MOB_ANIM_FIT_LONGER_SIDE.has(kind as MobKind))
              : null;
          const idle = v.idle ? loadedTextures[v.idle] : anim!.walk[0];
          const idleScale = v.idle ? size / Math.max(idle.width, idle.height) : anim!.scale;
          return { idle, idleScale, anim };
        }),
      ];
    })
  ) as Partial<Record<MobKind, MobVariant[]>>;
  // Kinds whose MOB_OPTIONAL_VARIANT_URLS set loaded (they get their wreck art; stand-ins don't).
  const MOB_OWN_ART = new Set<string>();
  for (const [kind, urls] of Object.entries(MOB_OPTIONAL_VARIANT_URLS)) {
    if (![...urls!.walk, ...urls!.action].every((u) => optionalTextures[u])) continue;
    const size = MOB_VISUALS[kind as MobKind].radius * MOB_SPRITE_SIZE_PER_RADIUS;
    const anim = buildAnimSet(urls!, size, MOB_ANIM_FIT_LONGER_SIDE.has(kind as MobKind), optionalTextures);
    MOB_VARIANTS[kind as MobKind] = [{ idle: anim.walk[0], idleScale: anim.scale, anim }];
    MOB_OWN_ART.add(kind);
  }
  // Human mobs (bandits, settlement folk) share the colonists' drawn body height, scaled by their radius
  // (radius 8 = a colonist; the bandit elite stays a head taller); the idle pose uses the walk scale.
  for (const kind of ["banditClubman", "banditArcher", "banditElite", "townGuard", "townArcher", "townKnight", "townFarmer", "townMiner", "townPriest", "townHerald"] as MobKind[]) {
    for (const v of MOB_VARIANTS[kind] ?? []) {
      if (!v.anim?.walk[0]) continue;
      v.anim.scale = (HUMAN_CHAR_PX * (MOB_VISUALS[kind].radius / 8)) / charHeightPx(v.anim.walk[0]);
      if (v.idle.height === v.anim.walk[0].height) v.idleScale = v.anim.scale;
    }
  }
  const GOBLIN_RIDER_VET: MobVariant | null =
    MOB_OWN_ART.has("goblinRider") && [...GOBLIN_RIDER_VET_URLS.walk, ...GOBLIN_RIDER_VET_URLS.action].every((u) => optionalTextures[u])
      ? (() => {
          const anim = buildAnimSet(GOBLIN_RIDER_VET_URLS, MOB_VISUALS.goblinRider.radius * MOB_SPRITE_SIZE_PER_RADIUS, true, optionalTextures);
          return { idle: anim.walk[0], idleScale: anim.scale, anim };
        })()
      : null;
  const SIEGE_WRECK_TEXTURES = {
    colonist: Object.fromEntries(Object.entries(SIEGE_WRECK_URLS.colonist).map(([k, u]) => [k, optionalTextures[u!]])),
    mob: Object.fromEntries(Object.entries(SIEGE_WRECK_URLS.mob).map(([k, u]) => [k, optionalTextures[u!]])),
  } as Record<"colonist" | "mob", Partial<Record<string, Texture>>>;
  const WARLORD_VARIANT: MobVariant | null = [...WARLORD_URLS.walk, ...WARLORD_URLS.action, ...WARLORD_URLS.roar, WARLORD_URLS.idle].every(
    (u) => optionalTextures[u]
  )
    ? (() => {
        const anim = buildAnimSet(WARLORD_URLS, WARLORD_ANIM_SIZE, false, optionalTextures);
        return {
          idle: anim.walk[0],
          idleScale: anim.scale,
          anim,
          idlePose: optionalTextures[WARLORD_URLS.idle],
          roar: WARLORD_URLS.roar.map((u) => optionalTextures[u]),
        };
      })()
    : null;
  // Per Warlord: when the current roar ends and when the next may start (performance.now() ms).
  const warlordRoar = new Map<string, { until: number; next: number; startedAt: number }>();
  const BOULDER_TEXTURES = BOULDER_URLS.map((u) => optionalTextures[u]).filter((t): t is Texture => !!t);
  const BOULDER_IMPACT_TEXTURES = BOULDER_IMPACT_URLS.every((u) => optionalTextures[u])
    ? BOULDER_IMPACT_URLS.map((u) => optionalTextures[u])
    : null;
  // Ticks (snapshots, ~20/s) each animation frame holds before advancing.
  const ANIM_TICKS_PER_FRAME = 4;
  // Advances `anim` one snapshot tick; returns the frame to show, or null for the static pose.
  function stepAnim(anim: AnimState, set: AnimSet, mode: AnimMode): Texture | null {
    if (mode !== anim.mode) {
      anim.mode = mode;
      anim.frame = 0;
      anim.ticksInFrame = 0;
    }
    if (!mode) return null;
    const sequence = mode === "walk" ? set.walk : mode === "carry" ? (set.carry ?? set.walk) : set.action;
    anim.ticksInFrame++;
    if (anim.ticksInFrame >= ANIM_TICKS_PER_FRAME) {
      anim.ticksInFrame = 0;
      anim.frame = (anim.frame + 1) % sequence.length;
    }
    return sequence[anim.frame];
  }
  const colonistAnim = new Map<string, AnimState>();
  const mobAnim = new Map<string, AnimState>();
  // Null (static player.png fallback) if any player frame failed to load.
  const PLAYER_ANIM: AnimSet | null = [...PLAYER_ANIM_URLS.walk, ...PLAYER_ANIM_URLS.action].every(
    (u) => loadedTextures[u]
  )
    ? buildAnimSet(PLAYER_ANIM_URLS, PLAYER_SPRITE_HEIGHT)
    : null;
  if (PLAYER_ANIM) PLAYER_ANIM.scale = HUMAN_CHAR_PX / charHeightPx(PLAYER_ANIM.walk[0]);
  // The lance thrust plays once per attack (each frame held ANIM_TICKS_PER_FRAME snapshots).
  const PLAYER_ATTACK_ANIM_TICKS = 3 * ANIM_TICKS_PER_FRAME;
  const playerAnim = new Map<string, AnimState & { attackTicks: number; attackDuration: number }>();
  const heroVisuals = new Map<string, HeroVisual>();
  const heroTravel = new Map<string, number>();
  const heroInteriorTravel = new Map<string, number>();
  function triggerPlayerAttackAnim(id: string) {
    const anim = playerAnim.get(id);
    // Local keypress and the server's hit effect both trigger it; don't restart a thrust that's
    // still on its first frame.
    if (!anim || anim.attackTicks > anim.attackDuration - ANIM_TICKS_PER_FRAME) return;
    anim.attackDuration = Math.round(PLAYER_ATTACK_ANIM_TICKS * (heroVisuals.get(id)?.weapon === "axe" ? 1.25 : 1));
    anim.attackTicks = anim.attackDuration;
    anim.mode = null; // restart the thrust from frame 0 even mid-swing
  }
  // Shared (stateless) program; each player sprite gets its own Filter + uniforms.
  // highp: the HSV helpers' 1e-10 epsilon underflows to 0 at mediump on some GPUs -> NaN on greys.
  const playerRecolorProgram = GlProgram.from({
    vertex: defaultFilterVert,
    fragment: PLAYER_RECOLOR_FRAG,
    name: "player-recolor-filter",
    preferredFragmentPrecision: "highp",
  });

  const buildRequirementsEl = document.getElementById("build-requirements")!;
  const buildPanel = document.getElementById("build-panel")!;
  const buildPanelToggle = document.getElementById("build-panel-toggle")!;
  buildPanelToggle.addEventListener("click", () => {
    buildPanel.classList.toggle("collapsed");
    buildPanelToggle.classList.toggle("panel-open", !buildPanel.classList.contains("collapsed"));
    buildPanelToggle.blur();
  });

  // Strategy mode phase 1: the zoom is variable (TACTICAL_ZOOM unless the strategy camera is active).
  let camZoom = TACTICAL_ZOOM;
  const strategyCam = new StrategyCamera();
  // Village life phase 5: the adventure camera (adventure.ts) while the strategy camera is off; a start in strategy
  // view waits for the first frame with the rider.
  const advCam = new AdventureCamera();
  let pendingStartStrategy = false;
  const homeZoom = () => (adventurePrefs.on ? advCam.zoom : TACTICAL_ZOOM) / uiScale(); // the interface size leaves the world as it is
  // LOD band drawn this frame ("tactical" whenever the strategy camera is inactive).
  let strategyBand: LodBand = "tactical";
  // Map band unit dots and the regiment banners (strategy mode only; see strategy/lod.ts).
  const strategyDots = new Graphics();
  const strategyBanners = new StrategyBanners();
  const worldLayer = new Container();
  worldLayer.scale.set(camZoom);
  app.stage.addChild(worldLayer);

  let myId: string | null = null;
  // Gap closure G6: the own hero rides a horse (snapshot `mounted`), and how far the sprite sits up.
  let myMounted = false;
  const MOUNTED_LIFT_PX = 11;
  let tileSize = 32;
  let worldTilesX = 25;
  let worldTilesY = 25;
  // Every standing Town Center, from the latest snapshot (minimap markers, HP bars, game over).
  let latestTownCenters: TownCenterSnapshot[] = [];
  // Camp hearths: tile indices of the standing ones (snapshot `hearths`), for right-click attack orders
  // and minimap markers (explored tiles only).
  let latestHearths = new Set<number>();
  // This world's Castle Ruin centre (welcome); the minimap marks it once that tile is explored.
  let castleRuinTile: { x: number; y: number } | null = null;
  let tiles: number[] = [];
  // Biome per tile from `welcome`; static for the life of a world.
  let biomes: number[] = [];
  // World streaming phase 4: a chunked welcome (streamed world) sends tiles / biomes per 32x32 chunk on
  // request; until a chunk arrives its tiles read Empty / Plains, its floor is not built and the minimap shows
  // the welcome's downscaled summary (cells = one MinimapClass per f x f tiles, cellSeen = any tile explored).
  let streamed: { chunkTiles: number; chunksX: number; chunksY: number; f: number; cw: number; ch: number; cells: Uint8Array; cellSeen: Uint8Array } | null = null;
  let chunkLoaded = new Uint8Array(0);
  const chunkRequestedAt = new Map<number, number>();
  const chunkInbox=new ChunkInbox();
  let chunkRequestAt = 0;
  // False from a welcome until its first snapshot: the hero's sprite still stands where it was in the world before, and
  // map asked for around there would all be drawn ahead of the map the player is waiting for.
  let heroPlaced = false;
  const chunkOfTile = (tx: number, ty: number) =>
    streamed ? Math.floor(ty / streamed.chunkTiles) * streamed.chunksX + Math.floor(tx / streamed.chunkTiles) : 0;

  const playerSprites = new Map<string, EntityVisual>();
  const colonistSprites = new Map<string, EntityVisual>();
  const mobSprites = new Map<string, EntityVisual>();
  // Gap closure G7: quest givers with a quest for you (from the snapshot's `life`).
  let questMarkIds = new Set<string>();
  // Village people: "!" and greeting bubbles over your named villagers (game/villageMarks.ts).
  const villageMarks = createVillageMarks(worldLayer);
  // Starts the hero's swing with a tool at a tile; how long it takes.
  const swingTool = (tool: HeroTool, tx: number, ty: number): number => {
    const row = ({ axe: 0, pick: 1, hoe: 2, scythe: 3, wateringCan: 4 } as Record<string, number>)[tool];
    const player = latestPlayersForSpells.find((p) => p.id === myId);
    if (!player || player.mounted) return 600;
    const duration = heroToolDuration(player.visual ?? heroVisuals.get(player.id), tool);
    heroToolPose = { tool, row, facing: movementFacing((tx + .5) * tileSize - player.x, (ty + .5) * tileSize - player.y), started: performance.now(), duration };
    return duration;
  };
  const heroWork = createHeroWork({ worldLayer, tileSize: () => tileSize, spriteAt: (tx, ty) => tileSprites.get(ty * worldTilesX + tx), swing: swingTool });

  // Grass floor art, one Sprite per tile, alternating two textures for visual variety. Bottom of
  // the stack: everything else (Town Center, buildings, entities) draws over it.
  const floorSpriteLayer = new Container();
  worldLayer.addChild(floorSpriteLayer);
  // Q4c.3 boats: their bars and the E prompt (the hulls lie in tileSpriteLayer, just over the water).
  const boatLayer = new Container();
  let myAfloat = false, stormy = false;
  const floorSprites: Sprite[] = [];
  // Strategy mode Map band: the minimap's 1 px/tile static canvas stretched over the world (nearest
  // scaling) stands in for the floor, decor and tile layers, which are hidden at that zoom.
  const strategicMapSprite = new Sprite(Texture.EMPTY);
  strategicMapSprite.visible = false;
  worldLayer.addChild(strategicMapSprite);

  // Cosmetic nature scatter (tall grass / flowers / bushes), keyed by tile index: over the floor,
  // under Town Center / buildings / entities. Hidden whenever its tile isn't Empty.
  const decorSpriteLayer = new Container();
  worldLayer.addChild(decorSpriteLayer);
  // Modular building phase 3: growing-zone crops and loose goods (ground), then the zone overlay, under buildings.
  // Worker shops phase B: the store panel.
  let townsRef: ReturnType<typeof setupTownsWindow> | undefined;
  let worldMapRef: ReturnType<typeof setupWorldMap> | undefined;
  let armyRef: ReturnType<typeof setupArmyWindow> | undefined;
  const storeUi = setupStorePanel({ send: (m) => sendMessage(m) });
  const tavernUi = setupTavernPanel({ send: (m) => sendMessage(m) });
  const lootUi = setupLootPanel({ send: (m) => sendMessage(m), count: (n) => setMenuCount("Party pack", n) });
  // Phase 7b mini games.
  const miniUi = setupMiniOverlay({
    send: (m) => sendMessage(m), sound: (key) => sound.play(key), tileAt: (tx, ty) => tileAt(tx, ty),
    order: (tile, recipeId) => { if (isTradeTile(tile)) sendMessage({ type: "setTradeOrder", tile, recipeId, mode: "make", amount: 1, add: true }); },
  });
  const zonesUi = setupZones({ tileSize: () => tileSize, worldTilesX: () => worldTilesX, send: (m) => sendMessage(m), orchardTrees: (tiles) => setOrchardTrees(tiles), fields: () => { for (const [i, s] of decorSprites) s.visible = tiles[i] === TileType.Empty && !fieldTiles.has(i); } });
  worldLayer.addChild(zonesUi.ground);
  worldLayer.addChild(zonesUi.overlay);
  // Inventory 2026-11-26: stacks dropped on the ground (snapshot `ground`), over the floor and zone goods.
  const groundUi = createGroundItems(() => tileSize);
  worldLayer.addChild(groundUi.layer);
  // Building templates: the Blueprints tab's panel and ghost (blueprints.ts).
  const blueprintsUi = setupBlueprints({
    send: (m) => sendMessage(m),
    tileSize: () => tileSize,
    tileAt: (x, y) => (x < 0 || y < 0 || x >= worldTilesX || y >= worldTilesY ? -1 : tiles[y * worldTilesX + x]),
    textures: STRUCTURE_TEXTURES,
    arm: () => {
      if (currentTool !== BLUEPRINT_TOOL) selectTool(BLUEPRINT_TOOL, true);
    },
  });
  const decorSprites = new Map<number, Sprite>();
  // Also in decorSpriteLayer (over the floor, under buildings and every unit), keyed by position +
  // variant since the server sends no id.
  const gravestoneSprites = new Map<string, Sprite>();

  // Blood stains: in decorSpriteLayer's bottom slot (under nature scatter and gravestones), oldest
  // first. A death stain is stamped whenever a new gravestone appears (the server drops one for
  // every death), except for the stones already standing when we join.
  const bloodSprites: Sprite[] = [];
  let bloodOnNewGravestones = false;
  function stampBlood(x: number, y: number, variants: number[], size: number) {
    const texture = BLOOD_TEXTURES[variants[Math.floor(Math.random() * variants.length)]];
    if (!texture) return;
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    const scale = size / Math.max(texture.width, texture.height);
    sprite.scale.set(Math.random() < 0.5 ? -scale : scale, scale);
    sprite.position.set(x + (Math.random() - 0.5) * 6, y + 6 + (Math.random() - 0.5) * 4);
    sprite.alpha = BLOOD_ALPHA;
    decorSpriteLayer.addChildAt(sprite, 0);
    bloodSprites.push(sprite);
    if (bloodSprites.length > BLOOD_MAX) bloodSprites.shift()!.destroy();
  }
  function clearBlood() {
    for (const sprite of bloodSprites) sprite.destroy();
    bloodSprites.length = 0;
  }

  function syncGravestones(snapshot: GravestoneSnapshot[]) {
    const seen = new Set<string>();
    for (const g of snapshot) {
      const key = `${g.x},${g.y},${g.variant}`;
      seen.add(key);
      if (gravestoneSprites.has(key)) continue;
      if (bloodOnNewGravestones) stampBlood(g.x, g.y, BLOOD_DEATH_VARIANTS, BLOOD_DEATH_SIZE);
      const texture = GRAVESTONE_TEXTURES[g.variant];
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5, 1);
      sprite.scale.set(GRAVESTONE_HEIGHT / texture.height);
      sprite.position.set(g.x, g.y + GRAVESTONE_HEIGHT / 2);
      decorSpriteLayer.addChild(sprite);
      gravestoneSprites.set(key, sprite);
    }
    bloodOnNewGravestones = true;
    for (const [key, sprite] of Array.from(gravestoneSprites)) {
      if (seen.has(key)) continue;
      sprite.destroy();
      gravestoneSprites.delete(key);
    }
  }

  // Building/environment art (Town Center included), one Sprite per occupied tile (keyed by tile
  // index). Sits over the floor and under the night overlay and every entity layer.
  const tileSpriteLayer = new Container();
  tileSpriteLayer.sortableChildren = true;
  // Its own draw list: a spark or a label added elsewhere does not make Pixi go through all the scenery again.
  tileSpriteLayer.enableRenderGroup();
  worldLayer.addChild(tileSpriteLayer);
  worldLayer.addChild(boatLayer);
  const putInOrder = createDepthOrder(tileSpriteLayer);
  const tileSprites = new Map<number, Sprite>();
  const scenery=new SceneryIndex();
  const hiddenHeroLayer=new Container();worldLayer.addChild(hiddenHeroLayer);
  const hiddenHero=createHiddenHeroOutline(hiddenHeroLayer);
  // Tile index -> tile type, for slots currently showing a looping TILE_ANIM.
  const animatedTiles = new Map<number, number>();
  function tileAnimTexture(index: number, tile: number, now: number): Texture | undefined {
    if (tile === TileType.Blacksmith) {
      if (!BLACKSMITH_FORGE_TEXTURES || !forgeBusy.has(index)) return undefined;
      const frames = BLACKSMITH_FORGE_TEXTURES;
      return frames[(Math.floor(now / BLACKSMITH_FORGE_FRAME_MS) + stableHash(String(index))) % frames.length];
    }
    const anim = TILE_ANIM_TEXTURES.get(tile);
    if (!anim) return undefined;
    const phase = anim.phased ? stableHash(String(index)) : 0;
    return anim.frames[(Math.floor(now / anim.frameMs) + phase) % anim.frames.length];
  }
  // A welcome (join or world restart) wipes every entity at once; that isn't a mass death.
  let suppressDeathPoofs = true;
  // Server art state per tile index, from the snapshot: farm stage (FarmStage), building level (>1
  // only), and construction sites. Each sync re-draws only the tiles whose value changed.
  let farmStages = new Map<number, number>();
  let buildingLevels = new Map<number, number>();
  // Blacksmith tile indices forging right now (snapshot `forgeBusy`).
  let forgeBusy = new Set<number>();
  const chimneyFrames = chimneyUrls.map(url => optionalTextures[url]);
  const chimneys = new Map<number, Sprite>();
  // The painted forge chimney is at 21% across, 17% down. Only active forges smoke.
  if (chimneyFrames.every(Boolean)) {
    let lastFrame = -1;
    app.ticker.add(() => {
      const step = Math.floor(performance.now() / 155);
      if (step === lastFrame) return;
      lastFrame = step;
      for (const [index, puff] of chimneys) {
        if (forgeBusy.has(index) && tileSprites.has(index) && !puff.destroyed) continue;
        if (!puff.destroyed) puff.destroy();
        chimneys.delete(index);
      }
      for (const index of forgeBusy) {
        const art = tileSprites.get(index);
        if (!art || art.destroyed) continue;
        let puff = chimneys.get(index);
        if (!puff) {
          puff = new Sprite(chimneyFrames[0]);
          puff.anchor.set(.5,1);
          tileSpriteLayer.addChild(puff);
          chimneys.set(index,puff);
        }
        puff.visible = art.visible && (damagedBuildings.get(index) ?? 1000) >= 750;
        puff.texture = chimneyFrames[(step + stableHash(String(index))) % chimneyFrames.length];
        puff.scale.set(art.height * .48 / 96);
        puff.position.set(art.x + (.21-art.anchor.x)*art.width, art.y + (.18-art.anchor.y)*art.height);
        puff.zIndex = art.zIndex + .05;
      }
    });
  }
  // Q3.0e: the welcome's water summary (river flow, white water), for the water's look.
  let worldWater: WaterSummary | null = null;
  let constructionSites = new Map<number, SiteView>();
  // Damaged buildings (snapshot `damagedBuildings`): tile index -> HP permille. See syncDamagedBuildings.
  let damagedBuildings = new Map<number, number>();
  // Walls & gates: snapshot `gates`, tile index -> GATE_FLAG_* bits (see syncGates).
  let gateFlags = new Map<number, number>();
  // Modular building phase 1: the roofs need recomputing (a tile changed / the map or a chunk arrived).
  let roofDirty = true;
  // Forts phase A: NPC-owned tiles (snapshot `siteTiles`, only sent when it changed): tile index -> site
  // number. Drawn tinted (FOREIGN_TINT), red on the minimap; right-click with soldiers = attack it.
  let siteOwners = new Map<number, number>();
  const FOREIGN_TINT = 0xffa090;
  // Forts phase B: explored forts (snapshot `sites`, sent with siteTiles): minimap flags by faction.
  let fortMarkers: SiteSnapshot[] = [];
  const townArtStyles=new Map<number,string>();
  // Forts phase C: owner-map numbers of sighted human settlements, and their (pale, friendlier) tile tint.
  const humanSiteNums = new Set<number>();
  const HUMAN_SITE_TINT = 0xdfe6f5;
  // Forts phase C: neutral human settlements fly a white flag (red while hostile).
  const FORT_FLAG_COLOR: Record<SiteFaction, string> = { bandit: "#d35400", orc: "#6b8e23", human: "#f4f4f0" };
  // Forts phase D: this clan's relation to each sighted settlement (snapshot `relations`, by site number);
  // a settlement's minimap flag takes its tier's colour.
  let siteRelations = new Map<number, SiteRelationSnapshot>();
  const RELATION_TIER_COLOR: Record<RelationTier, string> = {
    hostile: "#c0392b", wary: "#e67e22", neutral: "#f4f4f0", friendly: "#8fd18a", allied: "#4a9bd8", vassal: "#f1c40f",
  };
  // Clans (snapshot clanId / clans / clanTiles, only while 2+ clans play): this player's clan, every clan's
  // colour, and the clan of every player building. Another clan's buildings are tinted with its colour
  // and its units get a ring in it; neither can be selected or ordered.
  let myClan = 0;
  let clanColors = new Map<number, number>();
  let clanNames = new Map<number, string>();
  let clanTiles = new Map<number, number>();
  const isForeignClanIndex = (index: number) => {
    const owner = clanTiles.get(index);
    return owner !== undefined && owner !== myClan;
  };
  // Halfway between the clan colour and white, so the building art still reads.
  const clanTint = (clan: number) => {
    const c = clanColors.get(clan) ?? 0xffffff;
    const mix = (shift: number) => Math.round((((c >> shift) & 0xff) + 0xff) / 2) << shift;
    return mix(16) | mix(8) | mix(0);
  };
  // True from a welcome until its first snapshot has been applied: state diffs then are a world
  // load, not events, so they make no sound.
  let soundSuppressed = true;

  const indexToTile = (index: number) => ({ tx: index % worldTilesX, ty: Math.floor(index / worldTilesX) });

  function syncFarmStages(flat: number[]) {
    const next = new Map<number, number>();
    for (let i = 0; i + FARM_STAGE_SNAPSHOT_STRIDE <= flat.length; i += FARM_STAGE_SNAPSHOT_STRIDE) next.set(flat[i], flat[i + 1]);
    const changed = new Set<number>();
    for (const [i, stage] of farmStages) if (next.get(i) !== stage) changed.add(i);
    for (const [i, stage] of next) if (farmStages.get(i) !== stage) changed.add(i);
    const prev = farmStages;
    farmStages = next;
    for (const index of changed) {
      const tile = tiles[index];
      if (FARM_STAGE_ART[tile as TileType] === undefined) continue;
      // Ripe or harvested grain. Not on the first snapshot after a welcome (that's every ripe plot at once).
      const ripeChanged = (prev.get(index) === FarmStage.Ripe) !== (next.get(index) === FarmStage.Ripe);
      if (tile === TileType.FarmPlot && !soundSuppressed && ripeChanged) {
        const c = indexToTile(index);
        sound.play("farm_work", { x: c.tx * tileSize + tileSize / 2, y: c.ty * tileSize + tileSize / 2 });
      }
      const { tx, ty } = indexToTile(index);
      setTileSprite(tx, ty, tile);
    }
  }

  function syncBuildingLevels(flat: number[]) {
    const next = new Map<number, number>();
    for (let i = 0; i + BUILDING_LEVEL_SNAPSHOT_STRIDE <= flat.length; i += BUILDING_LEVEL_SNAPSHOT_STRIDE) next.set(flat[i], flat[i + 1]);
    const changed = new Set<number>();
    for (const [i, level] of buildingLevels) if (next.get(i) !== level) changed.add(i);
    for (const [i, level] of next) if (buildingLevels.get(i) !== level) changed.add(i);
    buildingLevels = next;
    for (const index of changed) {
      if (TILE_LEVEL_ART[tiles[index] as TileType] === undefined) continue;
      const { tx, ty } = indexToTile(index);
      setTileSprite(tx, ty, tiles[index]);
    }
  }

  function syncForgeBusy(flat: number[] | undefined) {
    const next = new Set(flat ?? []);
    const changed = [...[...forgeBusy].filter((i) => !next.has(i)), ...[...next].filter((i) => !forgeBusy.has(i))];
    forgeBusy = next;
    for (const index of changed) {
      if (tiles[index] !== TileType.Blacksmith) continue;
      const { tx, ty } = indexToTile(index);
      setTileSprite(tx, ty, tiles[index]);
    }
  }

  // Scaffolding + progress bars over every site (and a small marker over buildings being upgraded).
  const siteOverlay = new Graphics();
  function syncConstructionSites(flat: number[]) {
    const next = new Map<number, SiteView>();
    for (let i = 0; i + CONSTRUCTION_SNAPSHOT_STRIDE <= flat.length; i += CONSTRUCTION_SNAPSHOT_STRIDE) {
      next.set(flat[i], { target: flat[i + 1], progress: flat[i + 2] / 1000, upgrade: flat[i + 3] === 1, builders: flat[i + 4] });
    }
    const prev = constructionSites;
    constructionSites = next;
    for (const [index, site] of next) {
      const old = prev.get(index);
      if (!old || old.target !== site.target) {
        const { tx, ty } = indexToTile(index);
        if (tiles[index] === TileType.ConstructionSite) setTileSprite(tx, ty, tiles[index]);
      }
    }
    for (const [index, site] of prev) {
      if (next.has(index) || !site.upgrade || soundSuppressed) continue;
      // An in-place upgrade finished (or was dropped): the upgrade sparkle, if the building still stands.
      if (tiles[index] === TileType.Empty) continue;
      const { tx, ty } = indexToTile(index);
      const c = tileCenter(tx, ty);
      spawnFxAnim("upgrade", c.x, c.y + tileSize / 2, 700);
    }
    siteOverlay.clear();
    for (const [index, site] of next) {
      const { tx, ty } = indexToTile(index);
      const x = tx * tileSize;
      const y = ty * tileSize;
      if (!site.upgrade) {
        // Scaffold: two poles and cross braces over the faded building.
        const top = y - tileSize * 0.6;
        siteOverlay
          .moveTo(x + 4, y + tileSize - 2).lineTo(x + 4, top)
          .moveTo(x + tileSize - 4, y + tileSize - 2).lineTo(x + tileSize - 4, top)
          .moveTo(x + 4, top + 6).lineTo(x + tileSize - 4, top + 6)
          .moveTo(x + 4, y + tileSize * 0.45).lineTo(x + tileSize - 4, y + tileSize * 0.45)
          .moveTo(x + 4, top + 6).lineTo(x + tileSize - 4, y + tileSize * 0.45)
          .stroke({ width: 2, color: 0x6b4423, alpha: 0.9 });
      } else {
        // "Upgrading" marker: a small up-arrow badge.
        const cx = x + tileSize - 6;
        const cy = y - 4;
        siteOverlay.circle(cx, cy, 6).fill({ color: 0x2b1a0c, alpha: 0.85 });
        siteOverlay.poly([cx, cy - 4, cx + 4, cy + 1, cx + 1.5, cy + 1, cx + 1.5, cy + 4, cx - 1.5, cy + 4, cx - 1.5, cy + 1, cx - 4, cy + 1]).fill(0xf1c40f);
      }
      const barY = y + tileSize + 2;
      siteOverlay.rect(x + 2, barY, tileSize - 4, 4).fill({ color: 0x2b1a0c, alpha: 0.8 });
      siteOverlay.rect(x + 2, barY, (tileSize - 4) * site.progress, 4).fill(site.upgrade ? 0xf1c40f : 0xe0b468);
    }
  }

  // Walls & gates: redraw a gate whose open / overrun look changed.
  function syncSiteTiles(flat: number[] | undefined) {
    if (!flat) return;
    const next = new Map<number, number>();
    for (let i = 0; i + SITE_TILE_SNAPSHOT_STRIDE <= flat.length; i += SITE_TILE_SNAPSHOT_STRIDE) next.set(flat[i], flat[i + 1]);
    const prev = siteOwners;
    siteOwners = next;
    for (const index of new Set([...prev.keys(), ...next.keys()])) {
      if (prev.get(index) === next.get(index)) continue;
      const { tx, ty } = indexToTile(index);
      setTileSprite(tx, ty, tiles[index]);
      paintMinimapTile(index);
    }
  }

  // Forts phase C: remember which site numbers are human settlements (their tiles get HUMAN_SITE_TINT);
  // repaint the tiles of a settlement the first time it shows up.
  let fortMarkersKey = "";
  function syncFortMarkers(list: SiteSnapshot[]) {
    fortMarkers = list;
    townArtStyles.clear();
    for(const f of list)if(f.num!==undefined&&f.townStyle&&!f.captured&&!f.cleared)townArtStyles.set(f.num,f.townStyle);
    // Batch 2: faction-dependent fort art (siteVariantTexture) redraws once the site list is known / changes.
    const key = list.map((f) => `${f.num}:${f.faction}:${f.keepX},${f.keepY}:${f.townStyle}:${f.captured}:${f.cleared}`).join("|");
    if (key !== fortMarkersKey) {
      fortMarkersKey = key;
      if (tiles.length > 0) {
        for (const f of list) setTileSprite(f.keepX, f.keepY, tiles[f.keepY * worldTilesX + f.keepX]);
        for (const index of siteOwners.keys()) {
          const t = tiles[index];
          if ([TileType.Tent,TileType.Rubble,TileType.RuinedKeep,TileType.House,TileType.HouseLevel2,TileType.BigHouse,TileType.Road,TileType.CobbleRoad,TileType.Blacksmith,TileType.Bloomery,TileType.BuildersGuild,TileType.TailorShop,TileType.Bakery,TileType.Brewery,TileType.BarnPost].includes(t)) {
            const { tx, ty } = indexToTile(index);
            setTileSprite(tx, ty, t);
          }
        }
      }
    }
    const fresh = new Set<number>();
    for (const f of list) if (f.faction === "human" && f.num !== undefined && !humanSiteNums.has(f.num)) fresh.add(f.num);
    if (fresh.size === 0) return;
    for (const n of fresh) humanSiteNums.add(n);
    for (const [index, num] of siteOwners) {
      if (!fresh.has(num)) continue;
      const { tx, ty } = indexToTile(index);
      setTileSprite(tx, ty, tiles[index]);
    }
  }

  function syncClanTiles(flat: number[] | undefined) {
    if (!flat) return;
    const next = new Map<number, number>();
    for (let i = 0; i + CLAN_TILE_SNAPSHOT_STRIDE <= flat.length; i += CLAN_TILE_SNAPSHOT_STRIDE) next.set(flat[i], flat[i + 1]);
    const prev = clanTiles;
    clanTiles = next;
    for (const index of new Set([...prev.keys(), ...next.keys()])) {
      if (prev.get(index) === next.get(index)) continue;
      const { tx, ty } = indexToTile(index);
      setTileSprite(tx, ty, tiles[index]);
    }
  }

  function syncGates(flat: number[] | undefined) {
    const next = new Map<number, number>();
    const list = flat ?? [];
    for (let i = 0; i + GATE_SNAPSHOT_STRIDE <= list.length; i += GATE_SNAPSHOT_STRIDE) next.set(list[i], list[i + 1]);
    const shown = (f: number | undefined) => (f ?? 0) & (GATE_FLAG_OPEN | GATE_FLAG_OVERRUN);
    const prev = gateFlags;
    gateFlags = next;
    for (const index of new Set([...prev.keys(), ...next.keys()])) {
      if (shown(prev.get(index)) === shown(next.get(index)) || (tiles[index] !== TileType.Gate && tiles[index] !== TileType.FenceGate && tiles[index] !== TileType.Drawbridge && !isDoorTile(tiles[index]) && !isLargeGate(tiles[index]) && !isWideBridge(tiles[index]))) continue;
      const { tx, ty } = indexToTile(index);
      setTileSprite(tx, ty, tiles[index]);
    }
  }

  // ---- Damaged buildings: flames, soot and an HP bar ----
  // Fire tier by HP permille: 1 below 75% (small flames + soot), 2 below 50% (medium flames + smoke
  // puffs), 3 below 25% (large flames). Overlays are pooled (one flame sprite + one HP bar per damaged
  // building, at most MAX_FIRE_OVERLAYS) and animated by the shared tile clock below.
  function fireTier(permille: number): number {
    return permille < 250 ? 3 : permille < 500 ? 2 : permille < 750 ? 1 : 0;
  }
  const fireOverlays = new Map<number, FireOverlay>();
  const firePool: FireOverlay[] = [];
  function releaseFire(index: number, o: FireOverlay, restoreArt: boolean) {
    o.flame.visible = false;
    o.bar.visible = false;
    fireOverlays.delete(index);
    firePool.push(o);
    if (restoreArt && index < tiles.length) {
      const { tx, ty } = indexToTile(index);
      setTileSprite(tx, ty, tiles[index]);
    }
  }
  function syncDamagedBuildings(flat: number[]) {
    const next = new Map<number, number>();
    for (let i = 0; i + DAMAGED_BUILDING_SNAPSHOT_STRIDE <= flat.length; i += DAMAGED_BUILDING_SNAPSHOT_STRIDE) next.set(flat[i], flat[i + 1]);
    const prev = damagedBuildings;
    damagedBuildings = next;
    for (const [index, o] of fireOverlays) if (!next.has(index)) releaseFire(index, o, true);
    for (const [index, permille] of next) {
      let o = fireOverlays.get(index);
      if (o && prev.get(index) === permille) continue;
      if (!o) {
        if (fireOverlays.size >= MAX_FIRE_OVERLAYS) continue;
        o = firePool.pop();
        if (!o) {
          const flame = new Sprite(FIRE_FRAMES[0]);
          flame.anchor.set(0.5, 1);
          tileSpriteLayer.addChild(flame);
          const bar = new Graphics();
          worldLayer.addChild(bar);
          o = { flame, bar, tier: -1, phase: 0, nextSmokeAt: 0 };
        }
        o.tier = -1;
        o.phase = index % FIRE_FRAMES.length;
        fireOverlays.set(index, o);
      }
      const { tx, ty } = indexToTile(index);
      const tier = fireTier(permille);
      if (tier !== o.tier) {
        o.tier = tier;
        // A camp hearth is already a fire: its damage shows on the HP bar only (no second flame growing on top).
        o.flame.visible = tier > 0 && tiles[index] !== TileType.PropCampfire;
        o.flame.scale.set(FIRE_FLAME_WIDTH[tier] / FIRE_FRAMES[0].width);
        o.flame.position.set(tx * tileSize + tileSize / 2, (ty + 1) * tileSize - tileSize * 0.3);
        o.flame.zIndex = staticDepth(index + 0.5,worldTilesX);
        // Soot tint on (or off) the building art.
        setTileSprite(tx, ty, tiles[index]);
        // In front of the building: large art is sorted by its front row, which hid the flame behind it.
        const art = tileSprites.get(index);
        if (art) o.flame.zIndex = Math.max(o.flame.zIndex, art.zIndex + 0.1);
      }
      // Town Centers keep their own always-on bar (syncTownCenterBars).
      o.bar.visible = tiles[index] !== TileType.TownCenter;
      o.bar.position.set(tx * tileSize + tileSize / 2, ty * tileSize - 8);
      drawHpBar(o.bar, permille, 1000);
    }
  }
  // Welcome: drop every overlay (the world's tile art is redrawn from scratch anyway).
  function clearFires() {
    for (const [index, o] of fireOverlays) releaseFire(index, o, false);
    damagedBuildings = new Map();
  }

  const nightOverlay = new Graphics();
  nightOverlay.alpha = 0;
  worldLayer.addChild(nightOverlay);

  // ---- Modular building phase 1: roofs ----
  // Every room (shared findRooms over the client's tiles, the same rule the server counts beds by) gets roof
  // tiles, kept on top of the world (units inside are covered); the hero's own room fades out, and every roof is
  // see-through while a Structure tool is in hand.
  const roofLayer = new Container();
  let roofRooms: Container[] = [];
  let roofTileRoom = new Map<number, number>();
  let roofComputedAt = -Infinity;
  function rebuildRoofs() {
    for (const c of roofRooms) c.destroy({ children: true });
    roofRooms = [];
    roofTileRoom = new Map();
    const boundary:number[]=[];
    // Loaded art is already indexed. A sparse streamed world need not scan a million empty cells.
    for(const i of tileSprites.keys())if((siteOwners.get(i)??0)===0&&isRoomBoundaryTile(tiles[i]))boundary.push(i);
    const rooms: Room[] = findRooms(worldTilesX, worldTilesY, (i) => tiles[i] ?? TileType.Empty, boundary);
    rooms.forEach((room, n) => {
      const c = new Container();
      const texture = STRUCTURE_TEXTURES.roof(room.stone);
      // One tiling strip per horizontal run of roof tiles, the pattern anchored to the world origin at 1 texel per
      // world px (a 64 px roof texture spans 2x2 tiles), so the courses run on across tiles instead of repeating
      // their shading on every tile.
      for (const i of room.tiles) roofTileRoom.set(i, n);
      const sorted = [...room.tiles].sort((a, b) => a - b);
      for (let k = 0; k < sorted.length; ) {
        let end = k;
        while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1 && sorted[end + 1] % worldTilesX !== 0) end++;
        const x = (sorted[k] % worldTilesX) * tileSize, y = Math.floor(sorted[k] / worldTilesX) * tileSize;
        const strip = new TilingSprite({ texture, width: (end - k + 1) * tileSize, height: tileSize });
        strip.position.set(x, y);
        strip.tilePosition.set(-x, -y);
        c.addChild(strip);
        k = end + 1;
      }
      // Eaves: a dark line round the roof's box (rooms are mostly rectangles).
      const eaves = new Graphics();
      eaves
        .rect(room.x0 * tileSize, room.y0 * tileSize, (room.x1 - room.x0 + 1) * tileSize, (room.y1 - room.y0 + 1) * tileSize)
        .stroke({ width: 2, color: 0x3a2410, alpha: 0.8 });
      c.addChild(eaves);
      roofLayer.addChild(c);
      roofRooms.push(c);
    });
  }
  // Modular building phase 3: zone tools drag like structure tools (a rectangle), but send zoneEdit.
  const isStructureTool = (t: number) => isStructureTile(t) || t === ROOM_TOOL_WOOD || t === ROOM_TOOL_STONE || isZoneTool(t) || t === BLUEPRINT_TOOL;
  app.ticker.add(() => {
    const now = performance.now();
    if (roofDirty && now - roofComputedAt > 300 && tiles.length > 0) {
      roofDirty = false;
      roofComputedAt = now;
      rebuildRoofs();
    }
    roofLayer.visible = strategyBand !== "map";
    const me = latestPlayersForSpells.find((pl) => pl.id === myId && !pl.dead);
    const heroRoom = me ? roofTileRoom.get(Math.floor(me.y / tileSize) * worldTilesX + Math.floor(me.x / tileSize)) : undefined;
    // Only while the Build panel is open: currentTool keeps its last pick (Wall at startup) when the panel is shut,
    // which used to leave every roof see-through all the time.
    const building = !buildPanel.classList.contains("collapsed") && isStructureTool(currentTool);
    roofRooms.forEach((c, n) => {
      const want = n === heroRoom ? 0.12 : building ? 0.45 : 1;
      c.alpha += (want - c.alpha) * 0.2;
    });
    // Units are added to the world as they appear: keep the roofs over them, and the cursor / selection over the roofs.
    if (roofRooms.length > 0 && worldLayer.children[worldLayer.children.length - 4] !== roofLayer) {
      worldLayer.addChild(roofLayer);
      worldLayer.addChild(cursorHighlight);
      worldLayer.addChild(selectionRings);
      worldLayer.addChild(dragBox);
    }
  });
  // Strategy mode fog (only while the strategy camera is active; the tactical view stays unfogged).
  const strategyFog = new StrategyFog();
  worldLayer.addChild(strategyFog.sprite);

  // One HP bar per standing Town Center, keyed by tile index, just above its art.
  const townCenterHpBars = new Map<number, Graphics>();
  function syncTownCenterBars(list: TownCenterSnapshot[]) {
    const seen = new Set<number>();
    for (const tc of list) {
      const index = tc.y * worldTilesX + tc.x;
      seen.add(index);
      let bar = townCenterHpBars.get(index);
      if (!bar) {
        bar = new Graphics();
        worldLayer.addChild(bar);
        townCenterHpBars.set(index, bar);
      }
      bar.position.set(tc.x * tileSize + tileSize / 2, tc.y * tileSize + tileSize / 2 - townCenterArtAbove(tc.level) - 6);
      drawHpBar(bar, tc.hp, tc.maxHp);
    }
    for (const [index, bar] of Array.from(townCenterHpBars)) {
      if (seen.has(index)) continue;
      bar.destroy();
      townCenterHpBars.delete(index);
    }
  }

  const cursorHighlight = new Graphics();
  // Pale plaza ghost under the cursor while the Town Center tool is selected.
  const placementGhost = new Sprite(TOWN_CENTER_MARKER_TEXTURE ?? Texture.EMPTY);
  placementGhost.visible = false;
  placementGhost.alpha = 0.85;
  // Town Center: the plaza marker. Road tools: a faded road piece filling the hovered tile.
  function configurePlacementGhost(tool: TileType) {
    if (isRoadTile(tool)) {
      const texture = roadTexture(tool === TileType.Road ? "road-isolated" : COBBLE_FILL);
      placementGhost.texture = texture;
      placementGhost.anchor.set(0.5);
      placementGhost.scale.set(32 / texture.width);
      placementGhost.alpha = 0.55;
    } else if (TOWN_CENTER_MARKER_TEXTURE) {
      placementGhost.texture = TOWN_CENTER_MARKER_TEXTURE;
      placementGhost.anchor.set(TOWN_CENTER_LEVEL_FIT[0].anchor.x, TOWN_CENTER_LEVEL_FIT[0].anchor.y);
      placementGhost.scale.set((32 * TOWN_CENTER_LEVEL_FIT[0].widthTiles) / TOWN_CENTER_MARKER_TEXTURE.width);
      placementGhost.alpha = 0.85;
    }
  }
  configurePlacementGhost(TileType.TownCenter);

  // World-space overlays: parented to worldLayer so they follow the camera automatically.
  const selectionRings = new Graphics();
  const roleRings = new Graphics();
  roleRings.enableRenderGroup(); // its own draw list, as the tile layer
  // Forts phase E: the own clan's trader wagons' remaining routes, coloured by danger.
  const wagonRoutes = new Graphics();
  const dragBox = new Graphics();

  const {
    setTileSprite, townCenterArtAbove, footTile, footSize, anchorOfClient, applySeason, setOrchardTrees, showOrchardTree, playerHomeDesigns,
    fenceJoins, tileAt, isMoatTile, isRoadAt, FLOOR_CHUNK_TILES, floorChunks, setFloorSprites, updateFloorChunks,
    setDecorSprites, addDecorIn, WILDLIFE_TEXTURES, critters, critterTileOk, refreshWaterAround,
  } = createTileSprites({
    app, loadedTextures, optionalTextures, TILE_TEXTURES, TILE_ALT_TEXTURES, TILE_MIN_RENDER_HEIGHT,
    IRON_ORE_VARIANTS, GRASS_FLOOR_VARIANTS, HILLS_FLOOR_TEXTURE, GATE_OPEN_TEXTURE, STRUCTURE_TEXTURES,
    WALL_PIECE_TEXTURES, MOAT_PIECE_TEXTURES, SWAMP_FLOOR_TEXTURE, NATURE_DECOR_TEXTURES, FARM_STAGE_TEXTURES,
    TILE_LEVEL_TEXTURES, TILE_LEVEL_MIN_HEIGHT, TILE_ANIM_TEXTURES, roadTexture, BLACKSMITH_FORGE_TEXTURES,
    worldLayer, chunkOfTile, floorSpriteLayer, floorSprites, decorSpriteLayer, decorSprites, tileSpriteLayer,
    tileSprites, scenery, animatedTiles, tileAnimTexture, townArtStyles, get camZoom() { return camZoom; },
    get strategyBand() { return strategyBand; }, get tileSize() { return tileSize; },
    get worldTilesX() { return worldTilesX; }, get worldTilesY() { return worldTilesY; },
    get tiles() { return tiles; }, get biomes() { return biomes; }, get streamed() { return streamed; },
    get chunkLoaded() { return chunkLoaded; }, get forgeBusy() { return forgeBusy; }, get water() { return worldWater; },
    get farmStages() { return farmStages; }, get buildingLevels() { return buildingLevels; },
    get constructionSites() { return constructionSites; }, get damagedBuildings() { return damagedBuildings; },
    get gateFlags() { return gateFlags; }, get siteOwners() { return siteOwners; },
    get fortMarkers() { return fortMarkers; },
  });
  // A random eligible tile within `radius` tiles of (cx, cy), or null after a few misses.
  function pickCritterSpot(kind: CritterKind, cx: number, cy: number, radius: number): { x: number; y: number } | null {
    for (let attempt = 0; attempt < 8; attempt++) {
      const tx = Math.floor(cx / tileSize + (Math.random() * 2 - 1) * radius);
      const ty = Math.floor(cy / tileSize + (Math.random() * 2 - 1) * radius);
      if (!critterTileOk(kind, tx, ty)) continue;
      return { x: (tx + 0.2 + Math.random() * 0.6) * tileSize, y: (ty + 0.3 + Math.random() * 0.6) * tileSize };
    }
    return null;
  }

  const {
    livestock, spawnWildlife, wildlifeSprites, syncCaptives, syncWildlife, clearWildlifeSprites,
  } = createWildlife({
    app, loadedTextures, optionalTextures, COLONIST_TEXTURES, DEER_FALLEN_TEXTURE, worldLayer, decorSpriteLayer,
    sendMessage, stampBlood, tileSpriteLayer, WILDLIFE_TEXTURES, critters, critterTileOk, pickCritterSpot,
    get camZoom() { return camZoom; }, get tileSize() { return tileSize; },
    get worldTilesX() { return worldTilesX; }, get worldTilesY() { return worldTilesY; },
    get streamed() { return streamed; },
    get activeEffects() { return activeEffects; },
  });

  // Full-map path (welcome, incl. restart).
  function redrawGrid() {
    roofDirty = true;
    setFloorSprites();
    setDecorSprites();
    if (streamed) {
      // Every tile reads Empty until its chunk arrives: only clear what the previous world drew.
      for (const index of [...tileSprites.keys()]) {
        if (index < worldTilesX * worldTilesY) setTileSprite(index % worldTilesX, Math.floor(index / worldTilesX), TileType.Empty);
      }
    } else {
      for (let x = 0; x < worldTilesX; x++) {
        for (let y = 0; y < worldTilesY; y++) {
          setTileSprite(x, y, tiles[y * worldTilesX + x] ?? TileType.Empty);
        }
      }
    }
    // Drop slots past the end of the map in case a new welcome shrank it.
    for (const [index, sprite] of tileSprites) {
      if (index >= worldTilesX * worldTilesY) {
        sprite.destroy();
        tileSprites.delete(index);
        animatedTiles.delete(index);
      }
    }
    nightOverlay.clear();
    nightOverlay.rect(0, 0, worldTilesX * tileSize, worldTilesY * tileSize).fill(0x0a0a2a);
    spawnWildlife();
  }

  function setTileLocal(tx: number, ty: number, tile: number) {
    const index = ty * worldTilesX + tx;
    const previous=tiles[index];tiles[index] = tile;chunkInbox.patch(chunkOfTile(tx,ty),index,tile);
    if(isRoomBoundaryTile(previous)||isRoomBoundaryTile(tile))roofDirty=true;
    setTileSprite(tx, ty, tile);
    showOrchardTree(tx, ty);
    if (isWaterTile(previous) !== isWaterTile(tile)) refreshWaterAround(tx, ty);
    const decor = decorSprites.get(index);
    if (decor) decor.visible = tile === TileType.Empty && !fieldTiles.has(index);
    // Neighbouring roads re-pick their autotile piece (this tile may have become / stopped being road),
    // and neighbouring walls / gates their connector piece / orientation.
    for (const [nx, ny] of [[tx, ty - 1], [tx + 1, ty], [tx, ty + 1], [tx - 1, ty]]) {
      if (isWaterTile(tileAt(nx,ny)) || isRoadAt(nx, ny) || fenceJoins(tileAt(nx, ny)) || isMoatTile(tileAt(nx, ny))) setTileSprite(nx, ny, tiles[ny * worldTilesX + nx]);
    }
    // A part tile appearing / going away re-fits the multi-tile art of the anchors up / left of it.
    for(let dy=0;dy<FOOTPRINT_MAX_SIDE;dy++)for(let dx=0;dx<FOOTPRINT_MAX_SIDE;dx++){
      if(!dx&&!dy)continue;const nx=tx-dx,ny=ty-dy;
      if (footSize(nx, ny)) setTileSprite(nx, ny, tiles[ny * worldTilesX + nx]);
    }
    // Gap closure G1: likewise a 2-tile furniture piece's anchor (west / north of a part tile).
    for (const [nx, ny] of [[tx - 1, ty], [tx, ty - 1]]) {
      const t = tileAt(nx, ny);
      if (FURNITURE_FOOTPRINT[t as TileType] || t === TileType.ConstructionSite) setTileSprite(nx, ny, tiles[ny * worldTilesX + nx]);
    }
  }

  // Last ratio drawn per bar: every snapshot (20/s) upserts every entity, and with raid waves that can
  // be hundreds of mobs, so only rebuild a bar's geometry when its fill actually changed.
  const hpBarRatio = new WeakMap<Graphics, number>();
  function drawHpBar(bar: Graphics, hp: number, maxHp: number, fill = 0x3bd16f) {
    const width = 24;
    const height = 4;
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    if (hpBarRatio.get(bar) === ratio) return;
    hpBarRatio.set(bar, ratio);
    bar.clear();
    bar.rect(-width / 2, 0, width, height).fill(0x550000);
    bar.rect(-width / 2, 0, width * ratio, height).fill(fill);
  }

  function ensureVisual(
    map: Map<string, EntityVisual>,
    id: string,
    create: () => Container
  ): EntityVisual {
    let entry = map.get(id);
    if (!entry) {
      const sprite = create();
      const hpBar = new Graphics();
      tileSpriteLayer.addChild(sprite);
      tileSpriteLayer.addChild(hpBar);
      entry = { sprite, hpBar };
      map.set(id, entry);
    }
    return entry;
  }

  function destroyVisual(map: Map<string, EntityVisual>, id: string) {
    const entry = map.get(id);
    if (entry) {
      entry.sprite.destroy();
      entry.hpBar.destroy();
      entry.marker?.destroy();
      entry.wound?.destroy();
      entry.aura?.destroy();
      entry.sigil?.destroy();
      entry.markLabel?.destroy();
      entry.bossLabel?.destroy();
      entry.heroLabel?.destroy();
      entry.load?.destroy();
      entry.questMark?.destroy();
      map.delete(id);
    }
  }

  // ---- Snapshot interpolation (players, colonists, mobs) and own-hero prediction (netSmoothing.ts) ----
  // Each part of a visual is placed by the snapshot syncs at the newest snapshot position; between syncs it is drawn
  // shifted back along the unit's path to where it was INTERP_DELAY_MS ago on the server's timeline (the buffer), so
  // a late snapshot does not stop it. The player's own hero is instead drawn at its predicted position. Undo the
  // shift before the syncs, re-arm after them, shift every frame.
  const INTERP_SNAP_TILES = 3;
  const serverClock = new ServerClock();
  const heroPredictor = new HeroPredictor();
  let lastSnapshotTick = -1;
  let hitStopExtraMs = 0;
  let interpArmed = false;
  let predictionOn = false;
  const interpMaps = [playerSprites, colonistSprites, mobSprites];
  const boundPrisoners = createBoundPrisoners({ app, layer: tileSpriteLayer, mobSprites, playerSprites });
  const interpOut = { x: 0, y: 0 };

  // Show the carried resource sprite, with a simple category fallback if an asset fails to load.
  function drawHaulLoad(g: Graphics, res: string) {
    for (const child of g.removeChildren()) child.destroy();
    const texture = optionalTextures[`/sprites/icon-${res}.png`];
    if (texture) {
      const sprite = new Sprite(texture); sprite.anchor.set(.5); sprite.width = 14; sprite.height = 14;
      g.addChild(sprite); return;
    }
    const cat = RESOURCE_CATEGORY[res] ?? "other";
    if (cat === "wood") {
      g.roundRect(-7, -3, 14, 6, 3).fill(0x8a5a2b).stroke({ width: 1, color: 0x4a2a10 });
      g.circle(6, 0, 2).fill(0xd8b078);
    } else if (cat === "stone" || cat === "ore" || cat === "metal") {
      g.circle(-3, 1, 3.5).fill(cat === "ore" ? 0x8a6a5a : 0x9a9ca1).stroke({ width: 1, color: 0x55575c });
      g.circle(3, 0, 3).fill(cat === "ore" ? 0x7a5a4a : 0xb0b2b6).stroke({ width: 1, color: 0x55575c });
    } else if (cat === "food" || cat === "cloth") {
      g.ellipse(0, 1, 6, 5).fill(cat === "food" ? 0xc8a868 : 0xd8d0c0).stroke({ width: 1, color: 0x6a5030 });
      g.rect(-2, -5, 4, 2).fill(0x6a5030);
    } else {
      g.rect(-5, -5, 10, 10).fill(0xa87038).stroke({ width: 1, color: 0x4a2a10 });
      g.moveTo(-5, -5).lineTo(5, 5).moveTo(5, -5).lineTo(-5, 5).stroke({ width: 1, color: 0x4a2a10 });
    }
  }

  // No per-call array (this runs for every unit every frame; the old array literal was constant GC churn).
  const nudgePart = (part: Container | undefined, dx: number, dy: number) => {
    if (part) part.position.set(part.position.x + dx, part.position.y + dy);
  };
  function shiftVisual(e: EntityVisual, dx: number, dy: number) {
    if (dx === 0 && dy === 0) return;
    nudgePart(e.sprite, dx, dy);
    nudgePart(e.hpBar, dx, dy);
    nudgePart(e.marker, dx, dy);
    nudgePart(e.wound, dx, dy);
    nudgePart(e.aura, dx, dy);
    nudgePart(e.sigil, dx, dy);
    nudgePart(e.markLabel, dx, dy);
    nudgePart(e.bossLabel, dx, dy);
    nudgePart(e.heroLabel, dx, dy);
    nudgePart(e.load, dx, dy);
    nudgePart(e.questMark, dx, dy);
  }
  // Units the culling ticker (below) currently keeps out of the draw; the interpolation loop skips them too. A skipped
  // unit's offset is unchanged, so it catches up in one step when it comes back into view.
  const culledUnits = new WeakSet<EntityVisual>();

  function interpBeforeSnapshot(tick: number | undefined) {
    // Snapshots without a tick (an old server) are placed on the timeline by arrival.
    const now = performance.now();
    if (tick !== undefined && tick < lastSnapshotTick) { serverClock.reset(); for (const map of interpMaps) for (const e of map.values()) if (e.ip) e.ip.s.length = 0; }
    if (tick !== undefined) { serverClock.observe(tick, now); lastSnapshotTick = tick; }
    for (const map of interpMaps) {
      for (const e of map.values()) {
        if (!e.ip) continue;
        // Put the parts back on the snapshot position the syncs expect.
        shiftVisual(e, -e.ip.ox, -e.ip.oy);
        e.ip.ox = 0;
        e.ip.oy = 0;
      }
    }
  }

  function interpAfterSnapshot(tick: number | undefined) {
    const snap = tileSize * INTERP_SNAP_TILES;
    const now = performance.now();
    const t = tick !== undefined ? tick * NET_TICK_MS : serverClock.serverTime(now);
    if (tick === undefined && !serverClock.ready) serverClock.observe(Math.round(now / NET_TICK_MS), now);
    for (const map of interpMaps) {
      for (const e of map.values()) {
        const tx = e.sprite.position.x;
        const ty = e.sprite.position.y;
        if (!e.ip) e.ip = { tx, ty, ox: 0, oy: 0, s: [] };
        e.ip.tx = tx;
        e.ip.ty = ty;
        pushSample(e.ip.s, t, tx, ty, snap);
      }
    }
    interpArmed = true;
  }

  // Before the camera ticker (which follows the rider's drawn sprite).
  app.ticker.add(() => {
    if (!interpArmed || !serverClock.ready) return;
    // shove hit-stop: hold every glide for a few frames (the actors freeze on the impact); the timeline then
    // resumes a little later, eased back to the normal delay.
    if (combatFx.frozen()) { hitStopExtraMs = Math.min(200, hitStopExtraMs + app.ticker.deltaMS); return; }
    if (hitStopExtraMs > 0) hitStopExtraMs = Math.max(0, hitStopExtraMs - app.ticker.deltaMS * 0.5);
    const now = performance.now();
    const rt = serverClock.renderTime(now, hitStopExtraMs);
    const mine = myId ? playerSprites.get(myId) : undefined;
    for (const map of interpMaps) {
      for (const e of map.values()) {
        const ip = e.ip;
        if (!ip || culledUnits.has(e)) continue;
        let px: number, py: number;
        if (e === mine && predictionOn) {
          const p = heroPredictor.predicted(now, app.ticker.deltaMS, tileSize * INTERP_SNAP_TILES);
          if (!p) { if (!sampleAt(ip.s, rt, interpOut)) continue; px = interpOut.x; py = interpOut.y; }
          else { px = p.x; py = p.y; }
        } else {
          if (!sampleAt(ip.s, rt, interpOut)) continue;
          px = interpOut.x; py = interpOut.y;
        }
        const ox = px - ip.tx;
        const oy = py - ip.ty;
        shiftVisual(e, ox - ip.ox, oy - ip.oy);
        ip.ox = ox;
        ip.oy = oy;
      }
    }
  });

  // Battle engine phase 7: dot LOD for huge fights, behind the URL flag ?battleLod=1 (MANUAL-TESTS.md). With more
  // than BATTLE_LOD_UNITS soldiers + mobs drawn and the camera zoomed out below BATTLE_LOD_ZOOM, every soldier /
  // mob is one dot in a single Graphics (its clan's colour; mobs red) and its sprite, hp bar and wound are hidden;
  // zooming back in (or fewer units) shows them again. Off by default until checked in a browser.
  // Perf plan phase 3: on by default (`?battleLod=0` turns it off). Visual check still outstanding (MANUAL-TESTS).
  const BATTLE_LOD = new URLSearchParams(location.search).get("battleLod") !== "0";
  const BATTLE_LOD_UNITS = 400;
  const BATTLE_LOD_ZOOM = 0.6;
  const lodDots = new Graphics();
  // Ids whose visuals the LOD hid (restored when it switches off; workers are never touched, their own
  // hide-at-post / shelter rules stay).
  const lodHidden = new Set<string>();
  if (BATTLE_LOD) worldLayer.addChild(lodDots);
  const lodHide = (e: EntityVisual) => {
    e.sprite.visible = false;
    e.hpBar.visible = false;
    if (e.wound) e.wound.visible = false;
  };
  app.ticker.add(() => {
    if (!BATTLE_LOD) return;
    lodDots.clear();
    const on = colonistSprites.size + mobSprites.size > BATTLE_LOD_UNITS && camZoom < BATTLE_LOD_ZOOM;
    if (!on) {
      for (const id of lodHidden) {
        const e = colonistSprites.get(id) ?? mobSprites.get(id);
        if (!e) continue;
        e.sprite.visible = true;
        e.hpBar.visible = true;
      }
      lodHidden.clear();
      return;
    }
    // One path per colour, one fill each (a fill per unit rebuilt thousands of Graphics instructions every frame).
    const byColour = new Map<number, number[]>();
    const addDot = (colour: number, x: number, y: number) => {
      const list = byColour.get(colour);
      if (list) list.push(x, y);
      else byColour.set(colour, [x, y]);
    };
    for (const c of latestColonists) {
      if (WORKER_KINDS.has(c.kind) || c.kind === "wagon") continue;
      const e = colonistSprites.get(c.id);
      if (!e) continue;
      if (!culledUnits.has(e)) addDot(clanColors.get(c.clan ?? 0) ?? 0x4a90e2, e.sprite.position.x, e.sprite.position.y);
      lodHide(e);
      lodHidden.add(c.id);
    }
    for (const [id, e] of mobSprites) {
      if (!culledUnits.has(e)) addDot(0xd0342c, e.sprite.position.x, e.sprite.position.y);
      lodHide(e);
      lodHidden.add(id);
    }
    for (const [colour, pts] of byColour) {
      for (let i = 0; i < pts.length; i += 2) lodDots.circle(pts[i], pts[i + 1], 6);
      lodDots.fill(colour);
    }
  });

  const {
    syncPlayers, drawWagonRoutes, syncColonists, syncMobs,
  } = createUnitSprites({
    deaths,
    heroToolsRef,
    COLONIST_TEXTURES, PLAYER_TEXTURE, MOB_TEXTURES, WAGON_TEXTURES, WOUND_TEXTURES, WOUND_LARGE_TEXTURES,
    HUNGER_SIGIL_TEXTURES, HUNGER_AURA_TEXTURES, BATTERED_POSE_TEXTURES, showAnimFrame, colonistFacing, mobFacing,
    playerFacing, autumnDirections, getFacing, applyFacing, pruneFacing, COLONIST_ANIMS, COLONIST_TINT,
    CAVALRY_CHARGE_TEXTURE, CHARGE_DUST_TEXTURE, charHeightPx, autumnHumanScale, colonistTierSet, MOB_VARIANTS,
    MOB_OWN_ART, GOBLIN_RIDER_VET, SIEGE_WRECK_TEXTURES, WARLORD_VARIANT, warlordRoar, ANIM_TICKS_PER_FRAME,
    stepAnim, colonistAnim, mobAnim, PLAYER_ANIM, PLAYER_ATTACK_ANIM_TICKS, playerAnim, heroVisuals, heroTravel,
    heroInteriorTravel, playerRecolorProgram, worldLayer, MOUNTED_LIFT_PX, playerSprites, colonistSprites,
    mobSprites, villageMarks, decorSpriteLayer, tileSpriteLayer, drawHpBar, wagonRoutes, tileAt, ensureVisual,
    destroyVisual, drawHaulLoad,
    get heroToolPose() { return heroToolPose; }, set heroToolPose(v) { heroToolPose = v; },
    get myId() { return myId; }, get myMounted() { return myMounted; }, set myMounted(v) { myMounted = v; },
    get tileSize() { return tileSize; }, get questMarkIds() { return questMarkIds; },
    get suppressDeathPoofs() { return suppressDeathPoofs; }, get myClan() { return myClan; },
    get activeEffects() { return activeEffects; }, get spawnDeathPoof() { return spawnDeathPoof; },
    get addFx() { return addFx; }, get stateFxAt() { return stateFxAt; }, get stateFx() { return stateFx; },
    get maybeWardLapseFx() { return maybeWardLapseFx; },
  });

  const {
    tileCenter, spawnFxAnim, activeEffects, spawnDeathPoof, addFx, stateFxAt, stateFx, maybeWardLapseFx, spawnEffect,
  } = createEffects({
    app, TILE_ANIM_TEXTURES, FIRE_FRAMES, FIRE_FRAME_MS, FX_TEXTURES, FX_ANIM_TEXTURES, colonistFacing, mobFacing,
    playerFacing, applyFacing, BOULDER_TEXTURES, BOULDER_IMPACT_TEXTURES, triggerPlayerAttackAnim, worldLayer,
    playerSprites, colonistSprites, mobSprites, stampBlood, tileSpriteLayer, tileSprites, animatedTiles,
    tileAnimTexture, indexToTile, fireOverlays, get myId() { return myId; }, get tileSize() { return tileSize; },
    get worldTilesX() { return worldTilesX; }, get worldTilesY() { return worldTilesY; },
    get tiles() { return tiles; }, get constructionSites() { return constructionSites; },
    get damagedBuildings() { return damagedBuildings; },
    get latestPlayersForSpells() { return latestPlayersForSpells; },
    get latestColonists() { return latestColonists; }, get latestMobs() { return latestMobs; },
  });

  app.ticker.add(() => {
    if (!myId) return;
    const mine = playerSprites.get(myId);
    if (!mine) return;
    if(interiorRef.ui?.active()){hiddenHero.clear();return;}
    if (pendingStartStrategy && !strategyCam.active) {
      pendingStartStrategy = false;
      toggleStrategy();
    }
    const cameraStart=perf.now();
    strategyCam.homeZoom = homeZoom();
    const sv = strategyCameraView(mine.sprite.position.x, mine.sprite.position.y);
    const now = performance.now();
    let focus = sv ?? fightPeekFocus(mine.sprite.position.x, mine.sprite.position.y);
    // Adventure camera: a smooth follow of the rider (or the fight peek); synced to the strategy view while that
    // drives the camera so the hand-back glides.
    if (sv) advCam.sync(sv.x, sv.y, now);
    else if (adventurePrefs.on) focus = advCam.follow(focus.x, focus.y, now);
    camZoom = sv ? sv.zoom : homeZoom();
    weatherUi.setSuppressed(!!sv || !!interiorRef.ui?.active());
    worldLayer.scale.set(camZoom);
    const shoveNudge = sv ? { x: 0, y: 0 } : combatFx.nudge();
    const camX = app.screen.width / 2 - (focus.x + shoveNudge.x) * camZoom;
    const camY = app.screen.height / 2 - (focus.y + shoveNudge.y) * camZoom;
    // Whole screen pixels at close zoom, so the pixel art doesn't shimmer while the camera glides.
    if (adventurePrefs.on && !sv) worldLayer.position.set(Math.round(camX), Math.round(camY));
    else worldLayer.position.set(camX, camY);
    strategyAfterCamera();
    const bounds={left:-camX/camZoom,top:-camY/camZoom,right:(app.screen.width-camX)/camZoom,bottom:(app.screen.height-camY)/camZoom};
    // (Zoomed out to the map the world is hidden behind it: nothing to bring in or put in order.)
    if(strategyBand!=='map'){
      scenery.updateVisible(bounds);
      for(const map of interpMaps)for(const e of map.values())if(!culledUnits.has(e)&&e.sprite.visible)orderUnit(e,tileSpriteLayer,worldTilesX,tileSize);
      putInOrder(now);
    }
    const body=mine.sprite,canOutline=body instanceof Sprite&&body.visible&&!interiorRef.ui?.active()&&strategyBand==='tactical';
    perf.phase('camera/depth',cameraStart);const outlineStart=perf.now();
    const covers=canOutline?scenery.occluders(body as Sprite,depthOf(body)):[];
    hiddenHero.update(body,covers,!!canOutline);perf.setRenderStats(scenery.count,scenery.visibleCount,floorChunks.size,covers.length);
    perf.phase('outline',outlineStart);const floorStart=perf.now();
    updateFloorChunks();perf.phase('floor',floorStart);
    requestStreamChunks();
    if (loadingUi.active()) reportMapProgress(mine.sprite.position.x, mine.sprite.position.y);
  });

  // Perf (client culling): units outside the camera rectangle (plus a margin) stop being drawn. `renderable`, not
  // `visible`: the LOD / shelter / hide-at-post rules own `visible` and must keep working. A WeakSet remembers which
  // entries are currently culled so only changes touch the display objects.
  const CULL_MARGIN_PX = 96;
  const setUnitRenderable = (e: EntityVisual, on: boolean) => {
    for (const part of [e.sprite, e.hpBar, e.marker, e.wound, e.aura, e.sigil, e.markLabel, e.bossLabel, e.heroLabel, e.load, e.questMark]) {
      if (part) part.renderable = on;
    }
  };
  app.ticker.add(() => {
    const left = -worldLayer.position.x / camZoom - CULL_MARGIN_PX;
    const right = (app.screen.width - worldLayer.position.x) / camZoom + CULL_MARGIN_PX;
    const top = -worldLayer.position.y / camZoom - CULL_MARGIN_PX;
    const bottom = (app.screen.height - worldLayer.position.y) / camZoom + CULL_MARGIN_PX;
    for (const map of [colonistSprites, mobSprites]) {
      for (const e of map.values()) {
        const p = e.sprite.position;
        const outside = p.x < left || p.x > right || p.y < top || p.y > bottom;
        if (outside === culledUnits.has(e)) continue;
        if (outside) culledUnits.add(e);
        else culledUnits.delete(e);
        setUnitRenderable(e, !outside);
      }
    }
  });

  // Loading screen "Sending map to your browser": the chunks around the hero (the 5x5 block requestStreamChunks
  // asks for first) loaded so far; a full-welcome world has nothing left to fetch.
  function reportMapProgress(px: number, py: number) {
    const sm = streamed;
    if (!sm) {
      loadingUi.onMapProgress(0, 0, loadingSnapshotSeen);
      return;
    }
    const span = sm.chunkTiles * tileSize;
    const pcx = Math.floor(px / span);
    const pcy = Math.floor(py / span);
    let wanted = 0;
    let loaded = 0;
    for (let cy = Math.max(0, pcy - 2); cy <= Math.min(sm.chunksY - 1, pcy + 2); cy++) {
      for (let cx = Math.max(0, pcx - 2); cx <= Math.min(sm.chunksX - 1, pcx + 2); cx++) {
        wanted++;
        if (chunkLoaded[cy * sm.chunksX + cx]) loaded++;
      }
    }
    loadingUi.onMapProgress(loaded, wanted, loadingSnapshotSeen);
  }

  // World streaming phase 4: ask for the chunks the camera (one chunk margin) and the rider (2 chunks) need,
  // 5 times a second, at most MAX_CHUNKS_PER_REQUEST at a time; an unanswered request is retried after 3 s.
  // The Map band draws the summary minimap instead, so it asks only for the rider's chunks.
  function requestStreamChunks() {
    const sm = streamed;
    if (!sm || !heroPlaced || socket.readyState !== socket.OPEN) return;
    const now = performance.now();
    if (now - chunkRequestAt < 200) return;
    chunkRequestAt = now;
    const span = sm.chunkTiles * tileSize;
    const want: number[] = [];
    const add = (x0: number, x1: number, y0: number, y1: number) => {
      for (let cy = Math.max(0, y0); cy <= Math.min(sm.chunksY - 1, y1); cy++) {
        for (let cx = Math.max(0, x0); cx <= Math.min(sm.chunksX - 1, x1); cx++) {
          const c = cy * sm.chunksX + cx;
          if (chunkLoaded[c] || chunkInbox.has(c) || now - (chunkRequestedAt.get(c) ?? -Infinity) < 3000 || want.includes(c)) continue;
          want.push(c);
        }
      }
    };
    const mine = myId ? playerSprites.get(myId) : undefined;
    if (mine) {
      const pcx = Math.floor(mine.sprite.position.x / span);
      const pcy = Math.floor(mine.sprite.position.y / span);
      add(pcx - 2, pcx + 2, pcy - 2, pcy + 2);
    }
    if (strategyBand !== "map") {
      add(
        Math.floor(-worldLayer.position.x / camZoom / span) - 1,
        Math.floor((app.screen.width - worldLayer.position.x) / camZoom / span) + 1,
        Math.floor(-worldLayer.position.y / camZoom / span) - 1,
        Math.floor((app.screen.height - worldLayer.position.y) / camZoom / span) + 1,
      );
    }
    // Nearest the hero first: that is what the player is looking at when a game opens.
    if (mine) {
      const hx = mine.sprite.position.x / span - 0.5, hy = mine.sprite.position.y / span - 0.5;
      const far = (c: number) => Math.hypot((c % sm.chunksX) - hx, Math.floor(c / sm.chunksX) - hy);
      want.sort((a, b) => far(a) - far(b));
    }
    const batch = want.slice(0, MAX_CHUNKS_PER_REQUEST);
    if (!batch.length) return;
    for (const c of batch) chunkRequestedAt.set(c, now);
    sendMessage({ type: "requestChunks", chunks: batch });
  }

  function applyStreamChunks(list:{c:number;tiles:string;biomes:string}[]){chunkInbox.push(list);}
  const streamChunkJob=(chunk:{c:number;tiles:string;biomes:string},overrides?:Map<number,number>)=>installStreamChunks([chunk],overrides);
  // 2 ms a frame keeps travelling smooth; behind the loading screen, or with the ground on screen still missing, nothing is
  // smooth to look at yet, so the pieces go in much faster.
  const CHUNK_MS=2,CHUNK_MS_BARE=7,CHUNK_MS_OPENING=30;
  function groundMissing(){
    const sm=streamed,mine=myId?playerSprites.get(myId):undefined;if(!sm||!mine)return false;
    const span=sm.chunkTiles*tileSize,x=mine.sprite.position.x,y=mine.sprite.position.y,w=app.screen.width/2/camZoom,h=app.screen.height/2/camZoom;
    for(let cy=Math.max(0,Math.floor((y-h)/span));cy<=Math.min(sm.chunksY-1,Math.floor((y+h)/span));cy++)
      for(let cx=Math.max(0,Math.floor((x-w)/span));cx<=Math.min(sm.chunksX-1,Math.floor((x+w)/span));cx++)if(!chunkLoaded[cy*sm.chunksX+cx])return true;
    return false;
  }
  app.ticker.add(()=>{if(!streamed){chunkInbox.clear();return;}const start=perf.now();chunkInbox.drain(!chunkInbox.size?CHUNK_MS:loadingUi.active()?CHUNK_MS_OPENING:strategyBand==='tactical'&&groundMissing()?CHUNK_MS_BARE:CHUNK_MS,streamChunkJob);perf.phase('chunk art',start);perf.setQueue(chunkInbox.size);});
  function* installStreamChunks(list: { c: number; tiles: string; biomes: string }[],overrides?:Map<number,number>) {
    const sm = streamed;
    if (!sm) return;
    for (const { c, tiles: t64, biomes: b64 } of list) {
      if (c < 0 || c >= chunkLoaded.length) continue;
      const x0 = (c % sm.chunksX) * sm.chunkTiles;
      const y0 = Math.floor(c / sm.chunksX) * sm.chunkTiles;
      const w = Math.min(sm.chunkTiles, worldTilesX - x0);
      const h = Math.min(sm.chunkTiles, worldTilesY - y0);
      const t = atob(t64);
      const b = atob(b64);let roomBoundary=false;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y0 + y) * worldTilesX + x0 + x;
          tiles[i] = overrides?.get(i)??t.charCodeAt(y * w + x);if((siteOwners.get(i)??0)===0&&isRoomBoundaryTile(tiles[i]))roomBoundary=true;
          biomes[i] = b.charCodeAt(y * w + x);
        }
      }
      // Publish readiness only after this chunk's art is complete.
      let artSteps=0;
      // The chunk's sprites, plus a 3-tile band up / left and 1 tile right / down (autotiled roads / walls and
      // multi-tile art reaching across the chunk edge).
      for (let y = Math.max(0, y0 - 3); y < Math.min(worldTilesY, y0 + h + 1); y++) {
        for (let x = Math.max(0, x0 - 3); x < Math.min(worldTilesX, x0 + w + 1); x++) {
          const inside = x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
          if (!inside && !chunkLoaded[chunkOfTile(x, y)]) continue;
          setTileSprite(x, y, tiles[y * worldTilesX + x]);
          if((++artSteps&15)===0)yield;
        }
      }
      for(let x=x0;x<x0+w;x++){addDecorIn(x,y0,1,h);yield;}
      // Floor chunks under it rebuild with the real biomes (built lazily by updateFloorChunks).
      const fcx = Math.ceil(worldTilesX / FLOOR_CHUNK_TILES);
      for (let fy = Math.floor(y0 / FLOOR_CHUNK_TILES); fy * FLOOR_CHUNK_TILES < y0 + h; fy++) {
        for (let fx = Math.floor(x0 / FLOOR_CHUNK_TILES); fx * FLOOR_CHUNK_TILES < x0 + w; fx++) {
          const key = fy * fcx + fx;
          const floor=floorChunks.get(key);if(floor){floor.texture.source.unload();floor.destroy({texture:true,textureSource:true});}
          floorChunks.delete(key);
        }
      }
      chunkLoaded[c]=1;chunkRequestedAt.delete(c);if(roomBoundary)roofDirty=true;
      for (let y = y0; y < y0 + h; y += sm.f) for (let x = x0; x < x0 + w; x += sm.f) paintMinimapTile(y * worldTilesX + x);
    }
  }
  const minimapApi = createMinimap({
    strategyCam, chunkOfTile, strategicMapSprite, worldLayer, app, RELATION_TIER_COLOR, FORT_FLAG_COLOR,
    get worldTilesX() { return worldTilesX; }, get worldTilesY() { return worldTilesY; },
    get siteOwners() { return siteOwners; }, get tiles() { return tiles; }, get biomes() { return biomes; },
    get streamed() { return streamed; }, get chunkLoaded() { return chunkLoaded; },
    get tileSize() { return tileSize; },
    get strategicMapDirty() { return strategicMapDirty; }, set strategicMapDirty(v) { strategicMapDirty = v; },
    get myId() { return myId; }, get camZoom() { return camZoom; }, get fortMarkers() { return fortMarkers; },
    get clanColors() { return clanColors; }, get myClan() { return myClan; },
    get siteRelations() { return siteRelations; }, get latestTownCenters() { return latestTownCenters; },
    get latestQuests() { return latestQuests; }, get latestHearths() { return latestHearths; },
    get castleRuinTile() { return castleRuinTile; }, get drawFightPings() { return drawFightPings; },
  });
  const { paintMinimapTile, resetMinimap, drawMinimap, markExplored, liveVisionSources, minimapTileAt, minimapEl } = minimapApi;
  // The strategic map sprite's texture needs a re-upload from minimapStatic (done only in the Map band).
  let strategicMapDirty = false;
  const fightArrowsApi = createFightArrows({
    currentInput, app, worldLayer, playerSprites, strategyCam, get pushEventToast() { return pushEventToast; },
    get fightPeek() { return fightPeek; }, set fightPeek(v) { fightPeek = v; },
    get fightPeekCam() { return fightPeekCam; }, set fightPeekCam(v) { fightPeekCam = v; },
    get tileSize() { return tileSize; }, get camZoom() { return camZoom; }, get myId() { return myId; },
  });
  const { fightPeekFocus, drawFightPings, clearFightArrows, syncFights, fightIsOnScreen, fightWorldPos } = fightArrowsApi;
  let fightPeek: { x: number; y: number; until: number } | null = null;
  // The eased camera focus while peeking or easing back (null = locked on the player).
  let fightPeekCam: { x: number; y: number } | null = null;
  const { weatherUi, WEATHER_OVERLAY_PREF, pausedBanner, refreshCalendar, refreshFood, refreshWinter, refreshAgri, refreshRaidForecast, refreshThreat, onRaidWarning, onRaidWarningCleared, clearRaidWarnings } = createHudStatus({
    app, applySeason, get pushEventToast() { return pushEventToast; },
  });

  // ---- Economy panel (DOM): goods stockpile + Market / Gold Shop, left side ----
  // The canvas HUD keeps the core numbers (wood/iron/rock/gold/pop/time); everything else lives here.

  const { GOODS_GROUPS, latestStock, setGoodCount, refreshWorkerCounts, refreshEconomyPanel, showModItems } = setupEconomyPanel({
    send: (m) => sendMessage(m),
    tileAt,
    craftPanelHidden: () => progressionUi.craftPanelEl.hidden && !progressionUi.craftWindowOpen(),
    renderCraftPanel: () => progressionUi.renderCraftPanel(),
  });

  // Core colony stats, pinned at the top of the same single menu as the goods/market panel.
  const statPopEl = document.getElementById("stat-pop")!;
  const statTimeEl = document.getElementById("stat-time")!;
  const sundialEl = document.getElementById("sundial")!;
  const sundialHandEl = document.getElementById("sundial-hand")!;
  const sundialNightArcEl = document.getElementById("sundial-night-arc")!;
  let sundialDayFraction = -1;
  const statHappinessEl = document.getElementById("stat-happiness")! as HTMLElement;
  const statArmyEl = document.getElementById("stat-army")!;
  const statSelectedEl = document.getElementById("stat-selected")!;


  function sendMessage(msg: object) {
    if (socket.readyState === socket.OPEN) {
      socket.send(JSON.stringify(msg));
      noteHeroInput(msg);
    }
  }
  // Creative mode panel (shown only in creative worlds).
  const creativeUi = setupCreative({
    send: sendMessage,
    centre: () => ({ x: (app.screen.width / 2 - worldLayer.position.x) / camZoom, y: (app.screen.height / 2 - worldLayer.position.y) / camZoom }),
    toast: (ok, text) => pushEventToast(ok ? "build" : "death", text),
    selectedIds: () => Array.from(selectedIds),
    weatherOverlay: {
      get: () => weatherUi.isEnabled(),
      set: (on) => {
        weatherUi.setEnabled(on);
        try {
          localStorage.setItem(WEATHER_OVERLAY_PREF, on ? "1" : "0");
        } catch {
          // Storage blocked: this session only.
        }
      },
    },
  });


  // ---- Toolbar (real DOM elements, not canvas-drawn) ----

  let currentTool: TileType = TOOL_NONE;
  // Gap closure G1: the turn (0 / 1) of the next 2-tile furniture piece (R).
  let furnitureRot = 0;
  // Phase 3: a creative world shows the retired build tools.
  let creativeWorld = false;
  // Declared before createToolbar: its initial setup reads it.
  let activeCategory: ToolCategory = TOOL_CATEGORIES[0].key;
  const { showModBuildings, pickedMod, selectTool, progressionUi, toolButtonEls, refreshToolbarVisibility, applyProgression, refreshCategoryTabSelection, itemTotal } = createToolbar({
    zonesUi, blueprintsUi, placementGhost, configurePlacementGhost, buildRequirementsEl, sendMessage, GOODS_GROUPS,
    latestStock, setGoodCount,
    get activeCategory() { return activeCategory; }, set activeCategory(v) { activeCategory = v; },
    get creativeWorld() { return creativeWorld; },
    get currentTool() { return currentTool; }, set currentTool(v) { currentTool = v; },
    get selectedIds() { return selectedIds; }, get setSelection() { return setSelection; },
    get strategyOrderKey() { return strategyOrderKey; },
  });

  // ---- Unit selection (client-local; task forces are server-synced) ----

  let latestColonists: ColonistSnapshot[] = [];
  let latestMobs: MobSnapshot[] = [];
  let latestTaskForces: Record<string, string[]> = {};
  let selectedIds = new Set<string>();
  const { setSelection, findNearest, formationMarker, drawRoleRings, isCommandable, redrawSelectionRings, refreshSelectionHud, commandBarEl, computeLineFormationTargets, stampOrder, hideFormationMarker, unitOrder, dispatchPlannedMove, dispatchFormationMove, drawSlot } = createSelection({
    roleRings, colonistTierSet, selectionRings, statSelectedEl, strategyCam, sendMessage, app,
    get myClan() { return myClan; }, get tiles() { return tiles; }, get worldTilesX() { return worldTilesX; },
    get latestColonists() { return latestColonists; }, get clanColors() { return clanColors; },
    get latestMobs() { return latestMobs; }, get strategySeesEnemy() { return strategySeesEnemy; },
    get selectedIds() { return selectedIds; }, set selectedIds(v) { selectedIds = v; },
    get refreshSettingButtons() { return refreshSettingButtons; }, get issueOrder() { return issueOrder; },
    get applyStrategySetting() { return applyStrategySetting; },
    get buildStrategyBanners() { return buildStrategyBanners; },
    get redrawOrderMarkers() { return redrawOrderMarkers; }, get tileSize() { return tileSize; },
  });
  const { resetSoundState, soundOnSnapshot, soundOnTileUpdate, fxOnUpgradeEvent, soundOnEvent, pendingPlacements } = createSoundHooks({
    tileCenter, spawnFxAnim,
    get soundSuppressed() { return soundSuppressed; }, set soundSuppressed(v) { soundSuppressed = v; },
    get tileSize() { return tileSize; }, get myId() { return myId; }, get worldTilesY() { return worldTilesY; },
    get worldTilesX() { return worldTilesX; }, get tiles() { return tiles; },
  });
  const buildingPanelApi = createBuildingPanel({
    sendMessage, strategyCam, worldLayer, app, interiorRef, get selectedIds() { return selectedIds; },
    paintZone: (tool) => {
      if (!strategyCam.inStrategy) toggleStrategy();
      activeCategory = "zones";
      refreshToolbarVisibility();
      refreshCategoryTabSelection();
      selectTool(tool, true);
      // With the Build panel shut and a weapon drawn, a right-drag would select soldiers instead of painting.
      if (buildPanel.classList.contains("collapsed")) buildPanelToggle.click();
    },
    get pushEventToast() { return pushEventToast; },
    get fightPeek() { return fightPeek; }, set fightPeek(v) { fightPeek = v; }, get tileSize() { return tileSize; },
    get questCycleTicks() { return questCycleTicks; }, get latestQuests() { return latestQuests; },
    get questSeen() { return questSeen; }, get bpTrainBatchBtns() { return bpTrainBatchBtns; },
    get bpTrainCancelBtn() { return bpTrainCancelBtn; },
  });
  const { requestBuildingInfo, bpTrainBtn, adventureUi, renderQuests, chronicleUi, workUi, renderBuildingInfo, closeBuildingInfo, INFO_TILES, openBuildingInfo } = buildingPanelApi;
  // Forts phase D2: settlement quests (snapshot `quests`, the clan's open ones): the top-bar Quests button,
  // the parchment Quests panel (accept / abandon / deliver) and minimap markers (drawMinimap).
  let latestQuests: QuestSnapshot[] = [];
  let questCycleTicks = TICK_RATE * 375;
  let questSeen = new Set<number>();
  const { refreshGameOver, refreshBuilderCount, statRespawnEl } = createGameOver({
    sendMessage, creativeUi,
  });

  // ---- Networking ----

  // Hero phases 1-2: a stored per-browser profile id, so this player's gear / XP follow them across sessions.
  let profileId = "";
  try {
    profileId = localStorage.getItem("sworn.profileId") ?? "";
    if (!/^[\w-]{1,64}$/.test(profileId)) {
      profileId = (crypto.randomUUID?.() ?? `p${Date.now()}${Math.floor(Math.random() * 1e9)}`).replace(/[^\w-]/g, "");
      localStorage.setItem("sworn.profileId", profileId);
    }
  } catch {
    profileId = "";
  }
  const bpTrainBatchBtns: [number | "max", HTMLButtonElement][] = ([5, 10, "max"] as const).map((n) => {
    const b = document.createElement("button");
    b.className = "econ-btn";
    b.addEventListener("click", () => {
      b.blur();
      if (!buildingPanelApi.infoTile) return;
      sendMessage({ type: "trainUnit", tileX: buildingPanelApi.infoTile.tx, tileY: buildingPanelApi.infoTile.ty, count: n });
      window.setTimeout(requestBuildingInfo, 150);
    });
    return [n, b];
  });
  const bpTrainCancelBtn = document.createElement("button");
  bpTrainCancelBtn.className = "econ-btn";
  bpTrainCancelBtn.textContent = "Cancel one";
  bpTrainCancelBtn.title = "Send the last-queued trainee home (waiting ones first): the adult and the gear come back";
  bpTrainCancelBtn.addEventListener("click", () => {
    bpTrainCancelBtn.blur();
    if (!buildingPanelApi.infoTile) return;
    sendMessage({ type: "trainUnit", tileX: buildingPanelApi.infoTile.tx, tileY: buildingPanelApi.infoTile.ty, cancel: true });
    window.setTimeout(requestBuildingInfo, 150);
  });
  bpTrainBtn.after(...bpTrainBatchBtns.map(([, b]) => b), bpTrainCancelBtn);
  const wsParams = new URLSearchParams();
  if (profileId) wsParams.set("profile", profileId);
  if (clanParam()) wsParams.set("clan", clanParam());
  // World streaming phase 4: take chunked welcomes on streamed (768+ tile) worlds.
  wsParams.set("chunks", "1");
  // Delta snapshots (shared/src/snapshotDelta.ts): units as per-tick changes, unchanged sections left out.
  // ?delta=0 takes full snapshots (debugging).
  const DELTA_SNAPSHOTS = new URLSearchParams(location.search).get("delta") !== "0";
  if (DELTA_SNAPSHOTS) wsParams.set("delta", "1");
  const deltaState = newDeltaClientState();
  if (menuPrefs.matchPassword) wsParams.set("password", menuPrefs.matchPassword);
  // This page load's token: a dropped connection comes back to the same hero in the same place.
  wsParams.set("session", Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  const showConnection = createConnectionNotice({ onRetry: () => socket.retryNow(), onMenu: () => location.reload() });
  const socket: GameConnection = new GameConnection({
    password: menuPrefs.matchPassword,
    url: (again) => {
      const connectionUrl=new URL(menuPrefs.connectionServerUrl??SERVER_URL);
      for(const [key,value] of wsParams)connectionUrl.searchParams.set(key,value);
      // Back in the clan this player has now: "new" would found another one.
      if (again && myClan) connectionUrl.searchParams.set("clan", String(myClan));
      else if (again) connectionUrl.searchParams.delete("clan");
      return connectionUrl.toString();
    },
    onState: (s) => {
      showConnection(s);
      // The hero stops here too instead of walking on alone.
      if (s.state !== "online") { heroPredictor.reset(); predictionOn = false; }
    },
  });
  const llmSelect=document.getElementById("set-llm") as HTMLSelectElement;
  // Loading screen (loadingScreen.ts): big worlds being made / loaded / sent. Cancel asks the server to stop; the
  // menu is a page reload, as with the in-game Menu button.
  const loadingUi = createLoadingScreen({
    onCancel: () => sendMessage({ type: "cancelLoad" }),
    onBackToMenu: () => location.reload(),
  });
  let loadingSnapshotSeen = false;
  const timeControlsApi = createTimeControls({
    socket, pausedBanner, creativeUi, get myId() { return myId; },
  });
  const { pauseBtn, syncTimeControls } = timeControlsApi;
  // Festivals: the running festival's props around the hall (snapshot `festival`).
  const festivalProps=createFestivalProps(tileSpriteLayer,()=>tileSize,(x,y)=>groundDepth(x,y,worldTilesX,tileSize));
  const townPets=createTownPets(tileSpriteLayer,(x,y)=>groundDepth(x,y,worldTilesX,tileSize));
  app.ticker.add(ticker=>{
    const me=latestPlayersForSpells.find(p=>p.id===myId);
    townPets.update(fortMarkers,worldTilesX,tileSize,ticker.deltaMS/1000,timeControlsApi.currentPaused,!interiorRef.ui?.active()&&!strategyCam.inStrategy,me?.x??0,me?.y??0);
    festivalProps.tick(performance.now());
  });
  const hudPanelsApi = createHudPanels({
    setGoodCount, toolButtonEls,
    get lastGoalIndex() { return lastGoalIndex; }, set lastGoalIndex(v) { lastGoalIndex = v; },
    get myId() { return myId; }, get tileSize() { return tileSize; },
  });
  const { pushEventToast, updateEventToast, refreshEquipmentLine, refreshSettlementPanel, syncGoal, syncBossBar, syncPlayerBar } = hudPanelsApi;
  const heroSheetApi = createHeroSheet({
    sendMessage, get renderSpellBar() { return renderSpellBar; }, heroToolsRef, get latestColonists() { return latestColonists; },
    get selectedIds() { return selectedIds; },
    get spellCdAt() { return spellCdAt; }, set spellCdAt(v) { spellCdAt = v; },
    get atStore() { return lifeAtStore; },
  });
  const { spellIcon, showSpellTip, hideItemTip, syncHeroProfile, setHeroSheetOpen, heroModal, itemIcon } = heroSheetApi;
  const spellBarApi = createSpellBar({
    heroSheetApi, spellIcon, showSpellTip, hideItemTip, app, sendMessage, pushEventToast, findNearest, worldLayer,
    interiorRef, get spellCdAt() { return spellCdAt; }, get latestMobs() { return latestMobs; },
    get latestColonists() { return latestColonists; },
    get latestPlayersForSpells() { return latestPlayersForSpells; }, get myId() { return myId; },
  });
  const { renderSpellBar, castSlot, setSpellAim, spellAimClick } = spellBarApi;
  let spellCdAt = performance.now();
  let latestPlayersForSpells: PlayerSnapshot[] = [];
  // -1 until the first snapshot after a welcome, so a load / restart never flashes.
  let lastGoalIndex = -1;

  const partyUi=setupPartyUi(sendMessage);
  let modeTips: ReturnType<typeof setupModeTips> | undefined, coach: ReturnType<typeof setupCoach> | undefined;
  let wasNight = false;
  let minimapTurn = false;
  socket.addEventListener("message", (event) => {
    const parseStart = performance.now();
    const message: ServerMessage = JSON.parse(event.data);
    const snapshotStart=message.type==="snapshot"?perf.now():0;
    try {
    if(message.type==='partyState'){partyUi.update(message.party);return;}
    // Rebuild a delta snapshot into a full one before anything reads it; on a sequence gap ask for a keyframe
    // (meanwhile it carries the last known units).
    if(message.type==='homeDesigns'){const changed=new Set([...playerHomeDesigns.keys(),...message.homes.map(h=>h[0])]);playerHomeDesigns.clear();for(const [i,b]of message.homes)playerHomeDesigns.set(i,b);for(const i of changed)if(tiles[i]!==undefined)setTileSprite(i%worldTilesX,Math.floor(i/worldTilesX),tiles[i]);return;}
    if (message.type === "snapshot" && message.ud && applySnapshotDelta(deltaState, message as unknown as Record<string, unknown>)) {
      sendMessage({ type: "resync" });
    }
    if (message.type === "snapshot") {
      perf.onSnapshot(typeof event.data === "string" ? event.data.length : 0, performance.now() - parseStart);
      perf.setScene(colonistSprites.size+mobSprites.size+playerSprites.size,tileSpriteLayer.children.length+decorSpriteLayer.children.length+floorChunks.size);
    }
    if (message.type === "welcome") {
      socket.welcomed(message.run);
      useMods(message.mods ?? []); showModItems(); showModBuildings();
      heroPredictor.reset(); serverClock.reset(); lastSnapshotTick = -1; predictionOn = false;
      partyUi.reset();
      modeTips?.reset();
      coach?.reset();
      heroWork.reset();
      clearRaidWarnings();
      groundUi.clear();
      festivalProps.clear();
      scenery.clear();hiddenHero.clear();chunkInbox.clear();
      myId = message.id;
      adventureUi.onWelcome();
      // A new / loaded world: everyone starts outside.
      interiorRef.ui?.reset();
      // Joining is side-effect free; New Game and Continue each consume their explicit action once.
      for(const action of startupMessages(menuPrefs))sendMessage(action);
      creativeUi.onWelcome(message.creative === true);
      creativeWorld = message.creative === true;
      refreshToolbarVisibility();
      zonesUi.reset();
      sendMessage({ type: "listSaves" });
      setActiveDifficulty(message.difficulty);
      setActiveRules(message.rules ?? {});
      tileSize = message.tileSize;
      worldWater = message.water ?? null;
      worldTilesX = message.worldTilesX;
      worldTilesY = message.worldTilesY;
      const ck = message.chunked;
      chunkRequestedAt.clear();
      chunkRequestAt = 0;
      heroPlaced = false;
      if (ck) {
        const f = ck.minimapFactor;
        const cw = Math.ceil(worldTilesX / f);
        const ch = Math.ceil(worldTilesY / f);
        streamed = {
          chunkTiles: ck.chunkTiles, chunksX: Math.ceil(worldTilesX / ck.chunkTiles), chunksY: Math.ceil(worldTilesY / ck.chunkTiles),
          f, cw, ch, cells: decodeByteRuns(ck.minimap, cw * ch), cellSeen: new Uint8Array(cw * ch),
        };
        chunkLoaded = new Uint8Array(streamed.chunksX * streamed.chunksY);
        tiles = new Array(worldTilesX * worldTilesY).fill(TileType.Empty);
        biomes = new Array(worldTilesX * worldTilesY).fill(Biome.Plains);
      } else {
        streamed = null;
        chunkLoaded = new Uint8Array(0);
        tiles = message.tiles;
        biomes = message.biomes;
      }
      if (loadingUi.onWelcome(worldTilesX, !!ck)) loadingSnapshotSeen = false;
      castleRuinTile = message.castleRuin ?? null;
      lastGoalIndex = -1;
      clearFightArrows();
      resetMinimap(ck ? ck.exploredRuns : message.explored);
      suppressDeathPoofs = true;
      deaths.clear();
      resetHeroActions();
      resetSoundState();
      bloodOnNewGravestones = false;
      clearBlood();
      farmStages = new Map();
      buildingLevels = new Map();
      for (const puff of chimneys.values()) if (!puff.destroyed) puff.destroy();
      chimneys.clear();
      forgeBusy = new Set();
      constructionSites = new Map();
      clearFires();
      siteOverlay.clear();
      clearWildlifeSprites();
      redrawGrid();
      latestTownCenters = [];
      latestHearths = new Set();
      syncTownCenterBars([]);
      worldLayer.addChild(siteOverlay);
      worldLayer.addChild(placementGhost);
      worldLayer.addChild(blueprintsUi.overlay);
      worldLayer.addChild(cursorHighlight);
      worldLayer.addChild(formationMarker);
      worldLayer.addChild(lineGuide);
      worldLayer.addChild(wagonRoutes);
      worldLayer.addChild(selectionRings);
      worldLayer.addChild(roleRings);
      worldLayer.addChild(dragBox);
      worldLayer.addChild(groundUi.overlay);
      strategyOnWelcome();
    } else if (message.type === "snapshot") {
      loadingSnapshotSeen = true;
      heroPlaced = true;
      creativeUi.onSnapshot(message);
      applyProgression(message.progression);
      modeTips?.update(message.progression);
      interpBeforeSnapshot(message.tick);
      updateHeroActions(message.players, heroToolPose ? undefined : message.life?.gather?.p);
      syncPlayers(message.players);
      interiorRef.ui?.onPlayers(message.players);
      latestPlayersForSpells = message.players;
      if (message.life) {
        questMarkIds = new Set(message.life.questMarks ?? []);
        villageMarks.onLife(message.life);
        lifeAtStore = !!message.life.atStore;
        heroLifeRef.ui?.onLife(message.life);
        heroToolsRef.ui?.onLife(message.life);
        heroWork.onLife(message.life);
        coach?.onLife(message.life);
      }
      const falls = message.falls?.length ? new Set(message.falls) : undefined;
      syncColonists(message.colonists, message.isNight, falls);
      syncMobs(boundPrisoners.withMobs(message.mobs, message.bound), falls);
      const meSnap = myId ? message.players.find((pl) => pl.id === myId) : undefined;
      predictionOn = !!meSnap && !meSnap.dead && !meSnap.inside && !strategyCam.inStrategy && meSnap.seq !== undefined;
      if (meSnap) heroPredictor.onServer(meSnap.x, meSnap.y, predictionOn ? meSnap.seq : undefined, meSnap.sa, meSnap.spd, performance.now());
      interpAfterSnapshot(message.tick);
      suppressDeathPoofs = false;
      syncBuildingLevels(message.buildingLevels);
      syncForgeBusy(message.forgeBusy);
      syncFarmStages(message.farmStages);
      syncConstructionSites(message.constructionSites);
      syncDamagedBuildings(message.damagedBuildings);
      syncGates(message.gates);
      zonesUi.apply(message.zones);
      // Interior fixes 2026-11-27: stacks inside a hostile interior (`in`) are drawn by the interior view.
      if (message.ground) {
        groundUi.sync(message.ground.filter((s) => !s.in));
        interiorRef.ui?.onGround(message.ground.filter((s) => s.in));
      }
      festivalProps.sync(message.festival);
      setMusicFestival(!!message.festival);
      const meNow = message.players.find((pl) => pl.id === myId);
      // Q3b.2: bodies that still hold gear (E loots them by hand).
      groundUi.bodies(message.gravestones);
      if (meNow && !meNow.inside) groundUi.near(meNow.x, meNow.y);
      if (message.sites) syncFortMarkers(message.sites);
      if (message.relations) siteRelations = new Map(message.relations.map((r) => [r.num, r]));
      if (message.respawn) questCycleTicks = message.respawn.dayTicks + message.respawn.nightTicks;
      if (message.quests) {
        latestQuests = message.quests;
        const ids = new Set(latestQuests.map((q) => q.id));
        questSeen = new Set([...questSeen].filter((id) => ids.has(id)));
        renderQuests();
      }
      syncSiteTiles(message.siteTiles);
      if (message.clans) {
        clanColors = new Map(message.clans.map((c) => [c.id, c.color]));
        clanNames = new Map(message.clans.map((c) => [c.id, c.name]));
      }
      const clanNow = message.clanId ?? 0;
      if (clanNow !== myClan) {
        myClan = clanNow;
        pushEventToast("milestone", `You play for ${clanNames.get(myClan) ?? `clan ${myClan}`}`);
        for (const index of clanTiles.keys()) {
          const { tx, ty } = indexToTile(index);
          setTileSprite(tx, ty, tiles[index]);
        }
      }
      // Back to one clan (a restart / load): nothing is foreign any more.
      syncClanTiles(message.clanId === undefined && clanTiles.size > 0 ? [] : message.clanTiles);
      latestTownCenters = message.townCenters;
      latestHearths = new Set();
      const hearthFlat = message.hearths ?? [];
      for (let i = 0; i + HEARTH_SNAPSHOT_STRIDE <= hearthFlat.length; i += HEARTH_SNAPSHOT_STRIDE) if (hearthFlat[i + 1] >= 0) latestHearths.add(hearthFlat[i]);
      syncCaptives(hearthFlat);
      syncTownCenterBars(message.townCenters);
      syncWildlife(message.wildlife, deaths, falls);
      // Stardew phase 5d: livestock outdoors and the clan's animal-house need icons.
      livestock.sync(message.livestock);
      boats.sync(message.boats);
      seaBeasts.sync(message.beasts);
      myAfloat = !!meSnap?.afloat;
      for (const index of syncAutumnHouses(message.livestock?.h)) {
        if (index >= 0 && index < tiles.length) setTileSprite(index % worldTilesX, Math.floor(index / worldTilesX), tiles[index]);
      }
      // Dawn wipes the blood, the same boundary at which the server clears the gravestones.
      if (wasNight && !message.isNight) clearBlood();
      wasNight = message.isNight;
      syncGravestones(message.gravestones);
      latestColonists = message.colonists;
      latestMobs = message.mobs;
      drawRoleRings();
      drawWagonRoutes(message.colonists);
      latestTaskForces = message.taskForces;
      const counts = { knight: 0, archer: 0, militia: 0, bishop: 0, cavalry: 0, siege: 0, hero: 0 };
      const alive = new Set<string>();
      for (const c of message.colonists) {
        if (!isCommandable(c)) continue;
        if (c.kind === "knight" || c.kind === "archer" || c.kind === "bishop" || c.kind === "cavalry") {
          counts[c.kind]++;
        } else if (c.kind === "militia" || c.kind === "spearman" || c.kind === "pikeman") {
          counts.militia++;
        } else if (c.kind === "batteringRam" || c.kind === "catapult") {
          counts.siege++;
        } else if (c.kind === "hero") {
          counts.hero++;
        }
        alive.add(c.id);
      }
      refreshWorkerCounts(myClan === 0 && clanTiles.size === 0 ? message.colonists : message.colonists.filter((c) => (c.clan ?? 0) === myClan), message.isNight);
      statArmyEl.textContent =
        `Knights ${counts.knight}  Cavalry ${counts.cavalry}  Archers ${counts.archer}  Militia ${counts.militia}` +
        `${counts.siege > 0 ? `  Siege ${counts.siege}` : ""}${counts.hero > 0 ? `  Heroes ${counts.hero}` : ""}  Bishops ${counts.bishop}`;
      // Drop dead units from the selection so the count and commands stay accurate.
      const stillSelected = Array.from(selectedIds).filter((id) => alive.has(id));
      if (stillSelected.length !== selectedIds.size) {
        setSelection(stillSelected);
      } else {
        redrawSelectionRings();
        // Stance changes arrive by snapshot, not through setSelection.
        refreshSelectionHud();
      }
      refreshEconomyPanel(message);
      refreshEquipmentLine(message.equipment);
      syncHeroProfile(message.profile, message.equipment, message.players.find((p) => p.id === myId), message.heroes);
      statPopEl.textContent = `${message.population}/${message.populationCap}`;
      refreshSettlementPanel(message.townCenters);
      setActiveDifficulty(message.difficulty);
      statTimeEl.textContent = message.isNight ? "Night" : "Day";
      refreshCalendar(message.calendar);
      if (message.calendar) stormy = message.calendar.weather === "storm";
      refreshFood(message.foodDays);
      refreshWinter(message.winter);
      refreshAgri(message.agri);
      refreshTownCard(message, myClan);
      bloodBannerId=message.bloodBanner;refreshRaidForecast(message.raidForecast,message.isNight?message.bloodTheme:undefined);
      refreshThreat(message.threat);
      sundialEl.classList.toggle("night", message.isNight);
      sundialHandEl.setAttribute("transform", `rotate(${Math.round(message.cycleProgress * 360)})`);
      if (message.dayFraction !== sundialDayFraction) {
        sundialDayFraction = message.dayFraction;
        // Pie slice over the night part of the cycle; 0 (dawn) is at 12 o'clock, clockwise.
        const a = sundialDayFraction * 2 * Math.PI;
        const r = 15;
        const largeArc = 1 - sundialDayFraction > 0.5 ? 1 : 0;
        sundialNightArcEl.setAttribute(
          "d",
          `M0 0 L${r * Math.sin(a)} ${-r * Math.cos(a)} A${r} ${r} 0 ${largeArc} 1 0 ${-r} Z`
        );
      }
      statHappinessEl.textContent = `Happiness: ${message.happiness}%`;
      // Thresholds mirror the server's desertion (35) and mutiny (15) lines. Colors are the
      // parchment-contrast tokens in index.html's :root.
      statHappinessEl.style.color =
        message.happiness < 15 ? "var(--mood-bad)" : message.happiness < 35 ? "var(--mood-warn)" : "var(--mood-good)";
      pausedBanner.visible = message.isPaused;
      pauseBtn.textContent = message.isPaused ? "Resume" : "Pause";
      nightOverlay.alpha = message.isNight ? 0.35 : 0;
      refreshGameOver(message.players.find((p) => p.id === myId));
      refreshBuilderCount(message.colonists, message.isNight);
      for (const effect of message.effects) spawnEffect(effect);
      syncFights(message.fights);
      if (message.enemyDots) minimapApi.setEnemyDots(message.enemyDots);
      minimapApi.setTowers(message.towers ?? []);
      // With an army on the map the dots are drawn at every other snapshot (10 times a second).
      if (message.colonists.length + message.mobs.length < 300 || (minimapTurn = !minimapTurn)) drawMinimap(message.players, message.colonists, message.mobs);
      const journalMe=message.players.find(p=>p.id===myId);if(journalMe)adventureUi.onPlayer(journalMe.x,journalMe.y,tileSize);
      strategyOnSnapshot(message.players, message.armyRegiments, message.orderGroups, message.enemyRegiments);
      syncTimeControls(message.isPaused, message.pausedBy, message.timeScale ?? 1, message.timeScaleBy, message.players);
      syncGoal(message.goal);
      // Long days: dawn/dusk respawn windows (cycle lengths come from the server, never hard-coded).
      if (message.people) {
        // Village life: nobody respawns; open posts wait for free villagers (soldier posts for training).
        const p = message.people;
        statRespawnEl.textContent = `Villagers: ${p.free} free · ${p.children} children · ${p.training} training · ${p.vacancies} posts open`;
      } else if (message.respawn) {
        const r = message.respawn;
        const secs = Math.ceil(r.ticksToWindow / TICK_RATE);
        const eta = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
        statRespawnEl.textContent =
          r.waiting > 0
            ? `Reinforcements: ${r.waiting} waiting · ${r.nextWindow} in ${eta}`
            : `Next respawn window: ${r.nextWindow} in ${eta}`;
      }
      syncBossBar(message.mobs, message.players);
      syncPlayerBar(message.players);
      soundOnSnapshot(message);
    } else if (message.type === "tileUpdate") {
      soundOnTileUpdate(message.tileX, message.tileY, message.tile);
      setTileLocal(message.tileX, message.tileY, message.tile);
      paintMinimapTile(message.tileY * worldTilesX + message.tileX);
    } else if (message.type === "event") {
      if(message.llmUpdate){if(message.category==='crier'&&message.llmId)updateEventToast(message.llmId,message.text);return;}
      adventureUi.onEvent(message.text);
      pushEventToast(message.category, message.text,message.llmId);
      if (message.category === "upgrade") fxOnUpgradeEvent();
      soundOnEvent(message.category, message.text);
    } else if (message.type === "raidWarning") {
      onRaidWarning(message.warning);
    } else if (message.type === "raidWarningCleared") {
      onRaidWarningCleared(message.cleared);
    } else if (message.type === "explored") {
      markExplored(message.tiles);
    } else if (message.type === "loadProgress") {
      loadingUi.onProgress(message);
    } else if (message.type === "chunks") {
      applyStreamChunks(message.chunks);
    } else if (message.type === "achievements") {
      onAchievements(message.got);
    } else if (message.type === "reignEnd") {
      onReignEnd(message.reign);
    } else if (message.type === "chronicle") {
      chronicleUi.onChronicle(message);
    } else if (message.type === "workTab") {
      workUi.onTab(message.tab);
    } else if (message.type === "workPosts") {
      workUi.onPosts(message.id, message.posts);
    } else if(message.type==='adventureJournal'){
      adventureUi.onJournal(message.journal);
    } else if(message.type==='interiorSpell'){
      interiorRef.ui?.onSpell(message.effect);
    } else if(message.type==='interiorPanel'){
      if((message.panel==='watch'||message.panel==='building')&&message.tileX!==undefined&&message.tileY!==undefined)openBuildingInfo(message.tileX,message.tileY);else if(message.panel==='craft'&&message.tileX!==undefined&&message.tileY!==undefined)openCraftWindow(tileAt(message.tileX,message.tileY));else if(message.panel==='craft')progressionUi.setCraftPanelOpen(true);else if(message.panel==='inventory')setHeroSheetOpen(true);else{document.body.classList.add('interior-stockpile');const panel=document.getElementById('economy-panel')!;if(panel.classList.contains('collapsed'))document.getElementById('economy-panel-toggle')?.click();}
    } else if (message.type === "interior") {
      // Door creak on entering / leaving a building (or walking from one into another), not on storey changes.
      const interiorKey = message.view?.key ?? null;
      if (interiorKey !== lastInteriorKey) sound.play("door");
      lastInteriorKey = interiorKey;
      setMusicInside(message.view ? (message.view.map.underground || message.view.map.templateId === "mine" ? "" : message.view.map.templateId) : null);
      setCraftHeroInside(message.view ? tileAt(message.view.tx, message.view.ty) : null);
      interiorRef.ui?.onMessage(message.view);
    } else if (message.type === "interiorNpcs") {
      interiorRef.ui?.onNpcs(message.key, message.storey, message.npcs);
    } else if (message.type === "interiorMobs") {
      interiorRef.ui?.onMobs(message.key, message.mobs, message.falls);
    } else if (message.type === "llmSetting") {
      llmSelect.disabled=false;llmSelect.value=message.mode;
      heroLifeRef.ui?.onMessage(message);
    } else if (message.type === "dialogue" || message.type === "interactNone") {
      heroLifeRef.ui?.onMessage(message);
      if (message.type === "dialogue" && message.close) storeUi.closeWorker();
    } else if (message.type === "towns") {
      townsRef?.onMessage(message);
    } else if (message.type === "army") {
      armyRef?.onMessage(message);
    } else if (message.type === "worldMap") {
      worldMapRef?.onMessage(message);
    } else if (message.type === "overlay") {
      strategyApi.overlays.onMessage(message.overlay);
    } else if (message.type === "caravanRoutes") {
      strategyApi.setCaravanRoutes(message.routes);
    } else if (message.type === "loot") {
      lootUi.onLoot(message);
    } else if (message.type === "tavern") {
      tavernUi.onView(message.view);
    } else if (message.type === "miniGame") {
      miniUi.onMessage(message);
    } else if (message.type === "store") {
      storeUi.onStore(message);
    } else if (message.type === "buildingInfo") {
      if (!buildingPanelApi.infoTile || buildingPanelApi.infoTile.tx !== message.tileX || buildingPanelApi.infoTile.ty !== message.tileY) return;
      if (message.info) renderBuildingInfo(message.info);
      else closeBuildingInfo();
    } else if (message.type === "creativeResult") {
      creativeUi.onResult(message);
    } else if (message.type === "blueprintList") {
      blueprintsUi.setList(message.templates);
    } else if (message.type === "saveList") {
      renderSavePanel(message.saves);
    } else if (message.type === "saveResult") {
      const name = saveSlotLabel(message.slot);
      if (message.ok && message.action === "save") pushEventToast("build", `Game saved to ${name}`);
      else if (!message.ok) pushEventToast("death", message.error ?? `Could not ${message.action} ${name}`);
    }
    } finally { if(message.type==="snapshot")perf.phase("snapshot apply",snapshotStart); }
  });
  const { renderSavePanel } = createSavePanel({
    sendMessage, creativeUi,
  });
  // Refresh the list whenever the Settings modal opens (another player may have saved meanwhile).
  document.getElementById("settings-btn")!.addEventListener("click", () => sendMessage({ type: "listSaves" }));

  // Gap closure G6: X dismounts a mounted hero (before the X build-tool hotkey; only while riding).
  window.addEventListener("keydown", (e) => {
    if (!myMounted || e.code !== "KeyX" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    sendMessage({ type: "heroAction", action: "dismount" });
  }, true);
  const seaBeasts = createSeaBeasts({ app, water: tileSpriteLayer, layer: boatLayer });
  const boats = createBoats({ app, water: tileSpriteLayer, layer: boatLayer, storm: () => stormy, hero: () => {
    const at = myId ? playerSprites.get(myId)?.sprite.position : undefined;
    return at ? { x: at.x, y: at.y, afloat: myAfloat, clan: myClan } : null;
  } });
  const keys = new Set<string>();
  // A key released over the chat input must not leave the last movement key latched.
  window.addEventListener('focusin',event=>{if(event.target instanceof HTMLElement&&event.target.closest('input, textarea, select'))keys.clear();});
  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    keys.add(key);
    // Ctrl/Alt + digit is reserved for task forces; never let it change the build tool. Nor does a plain
    // digit that recalls a control group in strategy mode.
    if (e.ctrlKey || e.altKey || isStrategyGroupRecall(e) || strategyOrderKey(e) || strategySettingKey(e)) return;
    // Shift+C opens the Crafting panel (not the C build tool), Shift+P the party screen (strategy/army.ts), Shift+M the world map.
    if (e.shiftKey && (e.code === "KeyC" || e.code === "KeyP" || e.code === "KeyM")) return;
    // F5: building belongs to strategy mode; in adventure mode the letters are the hero's.
    const match = key && strategyCam.inStrategy ? TOOLS.find((t) => t.key === key && (!t.legacy || creativeWorld)) : undefined;
    if (match) {
      if (match.tile !== TileType.Empty && !inCategory(match, activeCategory)) {
        activeCategory = match.category;
        refreshToolbarVisibility();
        refreshCategoryTabSelection();
      }
      selectTool(match.tile, true);
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  // Gap closure G1: R turns an armed 2-tile furniture piece (before the R build-tool hotkey).
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.key.toLowerCase() !== "r" || !FURNITURE_FOOTPRINT[currentTool] || buildPanel.classList.contains("collapsed")) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
    furnitureRot = furnitureRot === 0 ? 1 : 0;
    e.stopImmediatePropagation();
  }, true);
  // Building templates: R / M turn / mirror the armed blueprint ghost (before the R / M build-tool hotkeys).
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || currentTool !== BLUEPRINT_TOOL || buildPanel.classList.contains("collapsed")) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
    if (blueprintsUi.key(e.key.toLowerCase())) e.stopImmediatePropagation();
  }, true);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setSelection([]);
      cancelLeftPress();
      cancelOrderPress();
      closeBuildingInfo();
      return;
    }
    const stance = STANCE_HOTKEYS[e.key.toLowerCase()];
    if (stance && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
      if (selectedIds.size > 0) sendMessage({ type: "commandStance", unitIds: Array.from(selectedIds), stance });
      return;
    }
    // Strategy mode: plain 1-9 recalls an assigned group (double-tap centres on it).
    const recall = isStrategyGroupRecall(e);
    if (recall) {
      e.preventDefault();
      if (!e.repeat) recallControlGroup(recall);
      return;
    }
    // e.code is layout/modifier independent (Alt+1 can produce other e.key values on some OSes).
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (!digit || !(e.ctrlKey || e.altKey) || !strategyCam.inStrategy) return;
    e.preventDefault();
    if (e.repeat) return;
    const slot = Number(digit[1]);
    if (e.ctrlKey) {
      // A task force is also a manual regiment: assigning merges / splits the selection into it, and
      // Ctrl+N with nothing selected disbands it (its units go back to their auto regiments).
      if (socket.readyState === socket.OPEN) {
        socket.send(
          JSON.stringify({ type: "assignTaskForce", slot, unitIds: Array.from(selectedIds) })
        );
      }
    } else {
      recallControlGroup(slot);
    }
  });

  window.addEventListener("keydown", (e) => {
    // Shift+Space is the global pause (phase 5), not an attack.
    if (e.key === " " && !e.repeat && !e.shiftKey) {
      e.preventDefault();
      // The rider stands idle in strategy mode.
      if (strategyCam.inStrategy || !heroModal.hidden || e.target instanceof HTMLElement && !!e.target.closest("input,textarea,select,[contenteditable=true]")) return;
      // Stardew phase 5a: with a hotbar tool in hand, Space uses it on the faced tile (the swing stands in for the
      // tool animations, SPRITES.md).
      if (heroToolsRef.ui?.useKey()) {
        if (myId) triggerPlayerAttackAnim(myId);
        return;
      }
      combatControls?.press();
    }
  });

  function currentInput(): { dx: number; dy: number } {
    let dx = 0;
    let dy = 0;
    if (keys.has("w") || keys.has("arrowup")) dy -= 1;
    if (keys.has("s") || keys.has("arrowdown")) dy += 1;
    if (keys.has("a") || keys.has("arrowleft")) dx -= 1;
    if (keys.has("d") || keys.has("arrowright")) dx += 1;
    return { dx, dy };
  }

  // Sent every 50 ms and at once when the direction changes (the server and the predictor then see the same walk).
  let lastSentDx = 0;
  let lastSentDy = 0;
  function sendInput() {
    if (socket.readyState !== socket.OPEN) return;
    // Strategy mode: WASD pans the camera, the rider stands under orders (heroPick).
    const { dx, dy } = strategyCam.inStrategy ? { dx: 0, dy: 0 } : currentInput();
    lastSentDx = dx;
    lastSentDy = dy;
    const seq = heroPredictor.record(dx, dy, performance.now());
    socket.send(JSON.stringify({ type: "input", dx, dy, seq, ...(strategyCam.inStrategy ? { away: true } : {}) }));
  }
  setInterval(sendInput, 50);
  app.ticker.add(() => {
    const { dx, dy } = strategyCam.inStrategy ? { dx: 0, dy: 0 } : currentInput();
    if (dx !== lastSentDx || dy !== lastSentDy) sendInput();
  });
  // F8: the stockpile list is for planning; with the hero it is folded up (its tab stays, to hand goods in or take some).
  let stockpilePlanned = false; // the strip along the top shows the main stores
  function stockpileFor(strategy: boolean) {
    const panel = document.getElementById("economy-panel")!, open = !panel.classList.contains("collapsed");
    if (!strategy && strategyCam.inStrategy) stockpilePlanned = open;
    if (open !== (strategy && stockpilePlanned)) document.getElementById("economy-panel-toggle")!.click();
  }
  stockpileFor(false);
  const strategyApi = createStrategyView({
    // F5: leaving strategy mode puts the build tool away and folds the Build panel up.
    onMode: (strategy) => {
      stockpileFor(strategy);
      if (strategy) return;
      if (currentTool !== TOOL_NONE) selectTool(TOOL_NONE);
      structDrag = null;
      moatDrag = null;
      cursorHighlight.clear();
      closeWindows();
      if (!buildPanel.classList.contains("collapsed")) buildPanelToggle.click();
    },
    setSelection, app, commandBarEl, sendMessage, computeLineFormationTargets, findNearest, strategyCam,
    isCommandable, pushEventToast, worldLayer, cancelLeftPress, cancelOrderPress, placementGhost, cursorHighlight,
    currentInput, decorSpriteLayer, tileSpriteLayer, strategicMapSprite, roleRings, strategyDots, strategyFog,
    strategyBanners, minimapApi, liveVisionSources, mobSprites, wildlifeSprites, colonistSprites, playerSprites,
    hudPanelsApi, fightArrowsApi, fightIsOnScreen, fightWorldPos, advCam, interiorRef, adventurePrefs,
    get selectedIds() { return selectedIds; }, get panDrag() { return panDrag; }, set panDrag(v) { panDrag = v; },
    get canvasPointer() { return canvasPointer; }, set canvasPointer(v) { canvasPointer = v; },
    get tileSize() { return tileSize; }, get latestColonists() { return latestColonists; },
    get camZoom() { return camZoom; }, get latestPlayersForSpells() { return latestPlayersForSpells; },
    get latestMobs() { return latestMobs; },
    get fightPeek() { return fightPeek; }, set fightPeek(v) { fightPeek = v; },
    get fightPeekCam() { return fightPeekCam; }, set fightPeekCam(v) { fightPeekCam = v; },
    get worldTilesX() { return worldTilesX; }, get worldTilesY() { return worldTilesY; },
    get strategyBand() { return strategyBand; }, set strategyBand(v) { strategyBand = v; },
    get strategicMapDirty() { return strategicMapDirty; }, set strategicMapDirty(v) { strategicMapDirty = v; },
    get latestTownCenters() { return latestTownCenters; }, get myId() { return myId; },
    get castleRuinTile() { return castleRuinTile; }, get latestHearths() { return latestHearths; },
    get latestTaskForces() { return latestTaskForces; },
    get pendingStartStrategy() { return pendingStartStrategy; }, set pendingStartStrategy(v) { pendingStartStrategy = v; },
  });
  const { toggleStrategy, strategyCameraView, strategyAfterCamera, strategyOrderKey, strategySeesEnemy, refreshSettingButtons, issueOrder, applyStrategySetting, buildStrategyBanners, redrawOrderMarkers, strategyOnWelcome, strategyOnSnapshot, isStrategyGroupRecall, strategySettingKey, recallControlGroup, selectedCommandable, sendRegimentOrder, strategyBtn, STRATEGY_HIT_SCREEN_PX, enemyBanners, armOrder, followTargetAt, strategyLine, keptFormation, cancelPanDrag, wholeRegiments, intel, STRATEGY_CLASH_ZOOM } = strategyApi;
  let panDrag: { pointerId: number; lastX: number; lastY: number } | null = null;
  let canvasPointer: { x: number; y: number } | null = null;

  // ---- Village life phase 5: adventure view (close camera, adventure.ts). Compact hero bar (HP, XP, Attack / Interact),
  // Enter interacts with the building next to the rider. Soldiers are commanded in strategy mode (F2).
  const heroBarName = document.getElementById("hb-name")!;
  const heroBarHp = document.getElementById("hb-hp")!;
  const heroBarHpText = document.getElementById("hb-hp-text")!;
  const heroBarXp = document.getElementById("hb-xp")!;
  const heroBarStam = document.getElementById("hb-stam")!;
  const INTERACT_RANGE_TILES = 2;
  const followMeBtn = document.querySelector<HTMLButtonElement>('#command-bar [data-party="followMe"]');
  function refreshAdventureHud() {
    const hudStart=perf.now();
    const units = selectedCommandable();
    // Companions: "Join hero" reads "Leave hero" when everyone selected already follows you.
    const followText = units.length > 0 && units.every((u) => u.follow === myId) ? "Leave hero" : "Join hero";
    const followLabel = Array.from(followMeBtn?.childNodes ?? []).find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
    if (followLabel && followLabel.textContent !== followText) followLabel.textContent = followText;
    const me = latestPlayersForSpells.find((p) => p.id === myId);
    if (!me) return;
    const hpFrac = me.maxHp > 0 ? Math.max(0, Math.min(1, me.hp / me.maxHp)) : 0;
    const hpWidth=`${hpFrac * 100}%`;if(heroBarHp.style.width!==hpWidth)heroBarHp.style.width=hpWidth;
    updateVitals("health",hpFrac*100,me.dead&&!me.road?"Fallen":`${Math.ceil(me.hp)} / ${me.maxHp}`);
    const hpText=me.dead && !me.road ? "Fallen" : `${Math.ceil(me.hp)} / ${me.maxHp}`;if(heroBarHpText.textContent!==hpText)heroBarHpText.textContent=hpText;
    const st = me.stamina, stamWidth = `${st ? Math.max(0, Math.min(1, st.cur / st.max)) * 100 : 100}%`;
    if (heroBarStam.style.width !== stamWidth) heroBarStam.style.width = stamWidth;
    heroBarStam.classList.toggle("exhausted", !!st?.exhausted); heroBarStam.classList.toggle("wounded", !!st?.wounded);
    const prof = heroSheetApi.heroProfile;
    const next = prof?.nextLevelXp ?? null;
    const xpFrac = prof && next !== null && next > prof.levelXp ? (prof.xp - prof.levelXp) / (next - prof.levelXp) : 1;
    const xpWidth=`${Math.max(0, Math.min(1, xpFrac)) * 100}%`;if(heroBarXp.style.width!==xpWidth)heroBarXp.style.width=xpWidth;
    const name = `Hero, level ${prof?.level ?? 1}`;
    if (heroBarName.textContent !== name) heroBarName.textContent = name;
    perf.phase("HUD",hudStart);
  }
  window.setInterval(refreshAdventureHud, 150);
  function adventureInteract() {
    const me = latestPlayersForSpells.find((p) => p.id === myId);
    if (!me || me.dead) return;
    const mx = Math.floor(me.x / tileSize);
    const my = Math.floor(me.y / tileSize);
    let best: { tx: number; ty: number; d: number } | null = null;
    for (let ty = my - INTERACT_RANGE_TILES; ty <= my + INTERACT_RANGE_TILES; ty++) {
      for (let tx = mx - INTERACT_RANGE_TILES; tx <= mx + INTERACT_RANGE_TILES; tx++) {
        if (tx < 0 || ty < 0 || tx >= worldTilesX || ty >= worldTilesY) continue;
        const i = ty * worldTilesX + tx;
        if (!INFO_TILES.has(tiles[i]) && !siteOwners.has(i)) continue;
        const d = Math.hypot((tx + 0.5) * tileSize - me.x, (ty + 0.5) * tileSize - me.y);
        if (!best || d < best.d) best = { tx, ty, d };
      }
    }
    if (best) openBuildingInfo(best.tx, best.ty);
    else pushEventToast("build", "Nothing to interact with nearby");
  }
  // Stardew phase 5a (herotools.ts): the tool hotbar, the faced-tile highlight and the energy bar.
  const heroTools = setupHeroTools({
    onUse: (tool, tx, ty) => void swingTool(tool, tx, ty),
    send: sendMessage,
    active: () => !strategyCam.inStrategy && !!myId && heroModal.hidden && !!latestPlayersForSpells.find((pl) => pl.id === myId && !pl.dead),
    buildOpen: () => !buildPanel.classList.contains("collapsed"),
    talking: () => !(document.getElementById("hl-dialogue")?.hidden ?? true),
    // Stardew phase 5c: indoors the hotbar still selects, but there is no faced world tile.
    hero: () => (interiorRef.ui?.active() ? null : latestPlayersForSpells.find((pl) => pl.id === myId && !pl.dead) ?? null),
    tileSize: () => tileSize,
    worldTilesX: () => worldTilesX,
    worldTilesY: () => worldTilesY,
    tileAt: (i) => tiles[i] ?? TileType.Empty,
    cropAt: (i) => zonesUi.cropAt(i),
    itemCount: (id) => itemTotal(progressionUi.latest(), id),
    gatesOpen: () => progressionUi.latest()?.open === true,
    // Weapons in the pack plus the wielded one, in id order so slots keep their place when one is swapped in.
    // Only the kinds the player may wield (server handleEquipItem: sword / axe / spear / bow).
    weapons: () => (heroSheetApi.heroProfile ? [heroSheetApi.heroProfile.equipment.weapon, ...heroSheetApi.heroProfile.inventory].filter((i): i is GearItem => !!i && i.slot === "weapon" && (PLAYER_WEAPON_KINDS as readonly string[]).includes(i.kind ?? "")).sort((a, b) => (a.id < b.id ? -1 : 1)) : []),
    equippedWeaponId: () => heroSheetApi.heroProfile?.equipment.weapon?.id ?? null,
    equipWeapon: (id) => sendMessage({ type: "equipItem", itemId: id, slot: "weapon" }),
    weaponIcon: (item) => itemIcon(item),
    offhandWorn: () => !!heroSheetApi.heroProfile?.equipment.offhand,
    weaponTip: (e, item, hint) => heroSheetApi.showItemTip(e, item, null, hint, false),
    hideTip: hideItemTip,
    toolsOff: () => !!interiorRef.ui?.hostile(),
  });
  // Unified hotbar: the spell bar (its buttons, cooldown overlays, tooltips and hotkeys untouched) becomes its SPELLS group.
  heroTools.spellHost.appendChild(document.getElementById("spell-bar")!);
  worldLayer.addChild(heroTools.highlight);
  interiorRef.ui = setupInterior({
    app,
    worldLayer,
    structure: STRUCTURE_TEXTURES,
    spellAim:()=>spellBarApi.spellAim,
    castSpell:target=>{if(spellBarApi.spellAim)castSlot(spellBarApi.spellAim.slot,target);},
    cancelSpell:()=>setSpellAim(null),
    combatAim:(x,y)=>combatControls?.aim(x,y),
    notice:text=>adventureUi.onEvent(text),
    playerTexture: PLAYER_TEXTURE,
    heroTexture: (id, moving, distance=0) => {
      const v=heroVisuals.get(id),now=performance.now(),c=combatPose(latestPlayersForSpells.find(p=>p.id===id)?.combat),hurt=playerSprites.get(id)?.hitSplashUntil??0;
      heroInteriorTravel.set(id,(heroInteriorTravel.get(id)??0)+Math.min(distance,12)/11);
      const pose=hurt>now?{state:"hurt" as const,phase:1-(hurt-now)/220}:c??{state:moving?"walk" as const:"idle" as const,phase:moving?heroInteriorTravel.get(id)!:now/3000};
      return v?(heroFrame(v,{...pose,extra:heroAction(latestPlayersForSpells.find(p=>p.id===id),id===myId)})??heroArt(v,false,moving?Math.floor(now/150)%4:0))?.texture:undefined;
    },
    playerHeight: PLAYER_SPRITE_HEIGHT,
    humanScale: (tex) => heroSpriteScale(tex) ?? HUMAN_CHAR_PX / charHeightPx(tex),
    npcTexture: (kind) => COLONIST_TEXTURES[kind as ColonistKind],
    // As units are drawn outside (unitSprites.ts): a Keep hero by class, a soldier in its armour's own art.
    npcAnim: ({ kind, armourTier, heroClass }) => {
      if (heroClass) {
        const row = heroClass === "mage" ? 3 : heroClass === "marksman" ? 2 : 1, frames = [0, 1, 2, 3, 4, 5, 6].map((c) => autumnFrame("heroes", row, c)), scale = autumnHumanScale("heroes", row);
        if (scale && frames.every((f): f is Texture => !!f)) return { walk: frames.slice(0, 4), action: frames.slice(4), scale };
        return COLONIST_ANIMS[HERO_VISUAL_KIND[heroClass]];
      }
      return (armourTier && armourTier >= 2 ? COLONIST_TIER_ANIMS.get(kind)?.[armourTier - 2] : undefined) ?? (COLONIST_TINT.has(kind) ? undefined : COLONIST_ANIMS[kind as ColonistKind]);
    },
    npcHeight: COLONIST_SPRITE_HEIGHT,
    // Deep mines: a cave monster's look (its first variant: idle, walk / attack frames, their scale; stand-in tint).
    mobArt: (kind) => {
      const v = MOB_VARIANTS[kind as MobKind]?.[0];
      const idle = v?.idle ?? MOB_TEXTURES[kind as MobKind];
      if (!idle) return undefined;
      return { idle, scale: v ? v.idleScale : (MOB_VISUALS[kind as MobKind].radius * MOB_SPRITE_SIZE_PER_RADIUS) / Math.max(idle.width, idle.height), walk: v?.anim?.walk ?? [], action: v?.anim?.action ?? [], walkScale: v?.anim?.scale ?? 1, tint: MOB_TINT[kind as MobKind] };
    },
    send: sendMessage,
    myId: () => myId,
    onChange: () => {
      setSelection([]);
      closeBuildingInfo();
    },
  });
  app.ticker.add(() => {
    heroTools.frame(performance.now());
    heroWork.frame(performance.now());
    // Over the ground layers that are added later (they are all at 0), under the labels and cues (1e7). Set once:
    // putting it last again every frame made Pixi rebuild its whole draw list every frame.
    if (heroTools.highlight.parent === worldLayer && heroTools.highlight.zIndex !== 0.5) heroTools.highlight.zIndex = 0.5;
  });
  // Solo hero: E (talk / gather / work), the dialogue panel, needs and the Pack panel.
  setupReignEnd();
  heroLifeRef.ui = setupHeroLife({
    send: sendMessage,
    openBuildingInfo,
    fallbackInteract: adventureInteract,
    blocked: () => strategyCam.inStrategy || !myId || !heroModal.hidden,
    openSheet: () => setHeroSheetOpen(true),
    interactFields: () => heroTools.interactFields(),
    useInterior:()=>interiorRef.ui?.useHighlighted()??false,
    closeShop: () => storeUi.closeWorker(),
    portrait: (id) => {
      const c = latestColonists.find((u) => u.id === id), sprite = (colonistSprites.get(id) ?? mobSprites.get(id))?.sprite;
      const texture = (c?.kind === "villager" && !c.child ? npcVariantFrame(id, "s", 1) : undefined) ?? (sprite instanceof Sprite ? sprite.texture : undefined);
      if (!texture || texture === Texture.EMPTY) return undefined;
      return trimmed(app.renderer.extract.canvas(new Sprite(texture)) as HTMLCanvasElement);
    },
  });
  heroToolsRef.ui = heroTools;
  combatControls=setupPlayerCombat({armed:()=>!!heroSheetApi.heroProfile?.equipment.weapon,send:sendMessage,swing:()=>sound.play("sword_swing"),shield:()=>heroSheetApi.heroProfile?.equipment.offhand?.kind==="shield",context:()=>{
    const me=latestPlayersForSpells.find(p=>p.id===myId),inside=!!interiorRef.ui?.active();
    const menu=document.getElementById("main-menu"),talk=document.getElementById("hl-dialogue");
    return{me,inside,enabled:!!me&&!me.dead&&!strategyCam.inStrategy&&!timeControlsApi.currentPaused&&heroModal.hidden&&!!menu?.hidden&&(talk?.hidden??true)&&(document.getElementById('party-panel')?.hidden??true)&&!spellBarApi.spellAim&&(inside||(buildPanel.classList.contains("collapsed")||currentTool===TOOL_NONE)&&selectedIds.size===0&&(heroToolsRef.ui?.combatReady()??true))};
  },clickThrough:(e)=>{
    // A left click on one of your buildings opens it (main pointerup) instead of striking, unless something the
    // strike could hit (server resolvePlayerStrike: mobs but townsfolk, wildlife) is in the swing's reach or under the cursor.
    const me=latestPlayersForSpells.find(p=>p.id===myId);if(!me||me.dead||interiorRef.ui?.active())return false;
    const rect=app.canvas.getBoundingClientRect(),x=(e.clientX-rect.left-worldLayer.position.x)/camZoom,y=(e.clientY-rect.top-worldLayer.position.y)/camZoom;
    const tile=buildingTileAt(x,y),index=tile?tile.tileY*worldTilesX+tile.tileX:-1;
    if(!tile||!INFO_TILES.has(tiles[index])||siteOwners.has(index))return false;
    const reach=attackSpec(combatWeapon(heroSheetApi.heroProfile?.equipment.weapon?.kind),true,!!me.mounted).reach+24;
    const threat=(t:{x:number;y:number},r:number)=>Math.hypot(t.x-me.x,t.y-me.y)<=reach||Math.hypot(t.x-x,t.y-y)<=r;
    for(const m of latestMobs)if(m.hp>0&&!['townFarmer','townMiner','townPriest','townHerald'].includes(m.kind)&&threat(m,Math.max(24,mobHitRadius(m.kind,mobRenderScale(m)))))return false;
    for(const w of wildlifeSprites.values())if(threat(w.sprite.position,24))return false;
    buildingPressId=e.pointerId;return true;
  }});
  const combatCues=new Graphics();combatCues.zIndex=1e7;worldLayer.addChild(combatCues);
  app.ticker.add(()=>{
    combatControls?.update();combatCues.clear();if(interiorRef.ui?.active()||strategyCam.inStrategy)return;
    for(const p of latestPlayersForSpells)if(!p.dead&&!p.inside){drawPlayerCombat(combatCues,p,p.combat,p.id===myId);
      if(p.stamina&&p.id===myId){const f=Math.max(0,Math.min(1,p.stamina.cur/p.stamina.max));combatCues.rect(p.x-14,p.y+14,28,3).fill({color:0x000000,alpha:.5});combatCues.rect(p.x-14,p.y+14,28*f,3).fill({color:p.stamina.exhausted?0xc4503c:0xe0b43c,alpha:.9});}}
    for(const m of latestMobs){if(m.id===bloodBannerId){combatCues.moveTo(m.x-4,m.y-8).lineTo(m.x-4,m.y-37).stroke({width:2,color:0xc69a61});combatCues.poly([m.x-4,m.y-37,m.x+10,m.y-34,m.x-4,m.y-29]).fill(0xba3038);}
      if(m.duel)drawDuelCue(combatCues,m.duel,0,m.id,()=>sound.play("sword_swing",{x:m.x,y:m.y}));if(m.kind==='darkShaman')combatCues.circle(m.x,m.y,ROLE_RULES.caller.buffRangePx).stroke({width:1,color:0x9a6bd1,alpha:.28});}
  });
  const quickOrders = setupQuickOrders({
    worldLayer, send: sendMessage,
    // Adventure mode, somebody with the hero, and nothing open that wants the keys.
    on: () => !strategyCam.active && !!myId && !!heroModal.hidden && (document.getElementById("hl-dialogue")?.hidden ?? true),
    indoors: () => !!interiorRef.ui?.active(),
    me: () => latestPlayersForSpells.find((p) => p.id === myId && !p.dead),
    at: () => (myId ? playerSprites.get(myId)?.sprite.position : undefined),
  });
  app.ticker.add(quickOrders.frame);
  // Strategy mode: the selected units join the hero's own following, or leave it (server followers.ts).
  commandBarEl.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest<HTMLElement>(".cmd-btn")?.dataset.party !== "followMe" || !strategyCam.inStrategy) return;
    const units = selectedCommandable();
    if (units.length) sendMessage({ type: "follow", unitIds: units.map((u) => u.id), on: !units.every((u) => u.follow === myId) });
  });
  document.getElementById("hb-attack")!.addEventListener("click", (e) => {
    (e.currentTarget as HTMLButtonElement).blur();
    if (strategyCam.inStrategy || socket.readyState !== socket.OPEN) return;
    combatControls?.press();combatControls?.release();
  });
  document.getElementById("hb-interact")!.addEventListener("click", (e) => {
    (e.currentTarget as HTMLButtonElement).blur();
    adventureInteract();
  });
  window.addEventListener("keydown", (e) => {
    if (!adventurePrefs.on || strategyCam.active || !myId || e.repeat) return;
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // Not while a button / field has focus (menus, panels) or a dialog is up.
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, button")) return;
      e.preventDefault();
      adventureInteract();
      return;
    }
  });

  strategyBtn.addEventListener("click", () => {
    strategyBtn.blur();
    if (myId) toggleStrategy();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.repeat || !myId) return;
      // From the world map Tab goes to the strategy view, and on the road the strategy view has no adventure view to go back to.
      if (worldMapRef?.open) {
        worldMapRef.toggle();
        if (!strategyCam.inStrategy) toggleStrategy();
      } else if (strategyCam.inStrategy && latestPlayersForSpells.find((pl) => pl.id === myId)?.road) worldMapRef?.toggle();
      else toggleStrategy();
    } else if (e.key === "Home" && strategyCam.inStrategy && myId) {
      const me = playerSprites.get(myId);
      if (me) strategyCam.jumpTo(me.sprite.position.x, me.sprite.position.y);
    }
  });
  // Esc leaves strategy mode once nothing else would take it (spell aim, a panel or modal, a selection).
  // Capture phase, so this runs before the other Escape handlers have closed anything.
  const settingsModalEl = document.getElementById("settings-modal")!;
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !strategyCam.inStrategy || worldMapRef?.open) return;
      // F7: a building in hand goes first (its panel stays open for the next one).
      if (currentTool !== TOOL_NONE && !spellBarApi.spellAim && settingsModalEl.hidden && heroModal.hidden && demolishConfirmEl.hidden) {
        e.stopImmediatePropagation();
        dropTool();
        return;
      }
      if (spellBarApi.spellAim || buildingPanelApi.infoTile || selectedIds.size > 0 || !settingsModalEl.hidden || !heroModal.hidden) return;
      if (heroPick.picked) { heroPick.picked = false; e.stopImmediatePropagation(); return; }
      // F8: open windows go before the mode does.
      if (windowsOpen().length || document.querySelector(".menu-group-list:not([hidden])")) return;
      e.stopImmediatePropagation();
      strategyCam.exit(performance.now());
    },
    { capture: true }
  );
  app.canvas.addEventListener(
    "wheel",
    (e) => {
      if (!strategyCam.inStrategy) {
        // Stardew phase 5a: Shift+wheel cycles the tool hotbar.
        if (e.shiftKey && heroToolsRef.ui?.wheel(e.deltaY || e.deltaX)) {
          e.preventDefault();
          return;
        }
        // Adventure camera: the wheel nudges the close zoom (no zoom-out to strategy: that is Tab).
        if (!adventurePrefs.on || strategyCam.active) return;
        e.preventDefault();
        advCam.zoomBy(WHEEL_ZOOM_STEP ** -Math.max(-3, Math.min(3, (e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) / 100)));
        return;
      }
      e.preventDefault();
      const rect = app.canvas.getBoundingClientRect();
      const notches = Math.max(-3, Math.min(3, (e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) / 100));
      strategyCam.zoomAt(WHEEL_ZOOM_STEP ** -notches, e.clientX - rect.left, e.clientY - rect.top, app.screen.width, app.screen.height);
    },
    { passive: false }
  );
  // Minimap click / drag moves the strategy view there.
  function minimapJump(e: PointerEvent) {
    const t = minimapTileAt(e.clientX, e.clientY);
    if (!t) return;
    strategyCam.jumpTo(t.x * tileSize, t.y * tileSize);
  }
  minimapEl.addEventListener("pointerdown", (e) => {
    if (!strategyCam.inStrategy || e.button !== 0) return;
    minimapEl.setPointerCapture(e.pointerId);
    minimapJump(e);
  });
  minimapEl.addEventListener("pointermove", (e) => {
    if (strategyCam.inStrategy && minimapEl.hasPointerCapture(e.pointerId)) minimapJump(e);
    // Forts phase D: hovering a fort flag names it (a settlement with your clan's relation tier).
    const at = minimapTileAt(e.clientX, e.clientY);
    if (!at) return;
    const tx = at.x;
    const ty = at.y;
    const reach = 8 / minimapApi.minimapCssPerTile;
    let tip = "";
    let best = Infinity;
    for (const f of fortMarkers) {
      const d = Math.hypot(f.keepX + 0.5 - tx, f.keepY - 2 - ty);
      if (d > reach || d >= best) continue;
      best = d;
      const rel = f.num !== undefined ? siteRelations.get(f.num) : undefined;
      tip = f.faction !== "human"
        ? `${f.name} (${f.faction === "orc" ? "orc stockade" : "bandit palisade"}${f.cleared ? ", razed" : ""})`
        : f.captured || f.cleared ? `${f.name} (${f.captured ? "captured" : "razed"})`
        : `${f.name}: ${f.hostile ? "up in arms" : f.vassalOf === myClan ? "your vassal" : RELATION_TIER_NAMES[rel?.tier ?? "neutral"]} (relation ${rel?.value ?? 0})${f.vassalOf !== undefined && f.vassalOf !== myClan ? `, vassal of ${clanNames.get(f.vassalOf) ?? "another clan"}` : ""}`;
    }
    if (minimapEl.title !== tip) minimapEl.title = tip;
  });

  function pointerTile(clickX: number, clickY: number): { tileX: number; tileY: number } | null {
    const tileX = Math.floor(clickX / tileSize);
    const tileY = Math.floor(clickY / tileSize);
    if (tileX < 0 || tileY < 0 || tileX >= worldTilesX || tileY >= worldTilesY) return null;
    return { tileX, tileY };
  }

  // Scale pass: the tile a click lands on, or the scaled building (BUILDING_VISUAL_SCALE) just below it when
  // the click hits that building's sprite where it overflows into this (non-building) tile.
  function buildingTileAt(clickX: number, clickY: number): { tileX: number; tileY: number } | null {
    const pointed = pointerTile(clickX, clickY);
    // A multi-tile building's part tile opens / demolishes its anchor.
    const anchor = pointed ? anchorOfClient(pointed.tileX, pointed.tileY) : null;
    const tile = pointed && anchor ? { tileX: anchor.x, tileY: anchor.y } : pointed;
    if (!tile || INFO_TILES.has(tiles[tile.tileY * worldTilesX + tile.tileX])) return tile;
    const below = { tileX: tile.tileX, tileY: tile.tileY + 1 };
    if (below.tileY >= worldTilesY) return tile;
    const index = below.tileY * worldTilesX + below.tileX;
    if (!BUILDING_VISUAL_SCALE[tiles[index] as TileType]) return tile;
    const sprite = tileSprites.get(index);
    if (!sprite) return tile;
    // Bottom-centre anchored on the tile's bottom edge (setTileSprite), in world px.
    const halfW = Math.abs(sprite.width) / 2;
    const hit = Math.abs(clickX - sprite.position.x) <= halfW && clickY <= sprite.position.y && clickY >= sprite.position.y - Math.abs(sprite.height);
    return hit ? below : tile;
  }

  // Building from strategy view: the hero and the clan's own Town Centers, which orders reach out from.
  function orderAnchors(): { x: number; y: number }[] {
    const me = latestPlayersForSpells.find((p) => p.id === myId);
    const own = latestTownCenters.filter((tc) => !isForeignClanIndex(tc.y * worldTilesX + tc.x));
    return me ? [{ x: Math.floor(me.x / tileSize), y: Math.floor(me.y / tileSize) }, ...own] : own;
  }
  const buildTip = document.createElement("div");
  buildTip.id = "build-tip";
  buildTip.hidden = true;
  document.body.append(buildTip);
  const openBuild = (category?: string) => {
    if (!strategyCam.inStrategy) toggleStrategy();
    if (buildPanel.classList.contains("collapsed")) buildPanelToggle.click();
    if (category) Array.from(document.querySelectorAll<HTMLButtonElement>("#build-category-tabs .category-tab")).find((b) => b.dataset.cat === category)?.click();
  };
  const townsWindow = setupTownsWindow({
    send: (msg) => sendMessage(msg),
    show: (tx, ty) => strategyCam.jumpTo((tx + 0.5) * tileSize, (ty + 0.5) * tileSize),
  });
  townsRef = townsWindow;
  const armyWindow = setupArmyWindow((msg) => sendMessage(msg));
  armyRef = armyWindow;
  // Q4b.2 campaign mode, the third beside adventure and strategy: closing it goes back to the one it was opened from,
  // or to the strategy view while the host is on the road (there is no hero on the ground to follow).
  const onRoad = () => !!latestPlayersForSpells.find((pl) => pl.id === myId)?.road;
  const campaignBtn = document.getElementById("campaign-btn") as HTMLButtonElement;
  const worldMap = setupWorldMap({
    send: (msg) => sendMessage(msg),
    show: (tx, ty) => {
      if (!strategyCam.inStrategy) toggleStrategy();
      strategyCam.jumpTo((tx + 0.5) * tileSize, (ty + 0.5) * tileSize);
    },
    battle: () => {
      if (strategyCam.inStrategy) toggleStrategy();
    },
    changed: (open) => {
      document.body.classList.toggle("campaign-mode", open);
      campaignBtn.classList.toggle("active", open);
      if (!open && onRoad() && !strategyCam.inStrategy) toggleStrategy();
    },
  });
  const toggleCampaign = () => {
    if (!myId) return;
    if (!worldMap.open && interiorRef.ui?.active()) return pushEventToast("build", "Step outside to see the world map");
    worldMap.toggle();
  };
  campaignBtn.addEventListener("click", () => { campaignBtn.blur(); toggleCampaign(); });
  window.addEventListener("keydown", (e) => {
    if (e.code !== "KeyM" || !e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
    e.preventDefault();
    toggleCampaign();
  });
  worldMapRef = worldMap;
  modeTips = setupModeTips({
    send: (msg) => sendMessage(msg),
    open: { strategy: toggleStrategy, campaign: toggleCampaign },
    inMode: (id) => (id === "strategy" ? strategyCam.inStrategy : worldMap.open),
    busy: () => !!interiorRef.ui?.active() || !document.getElementById("main-menu")!.hidden || !!coach?.on(),
  });
  coach = setupCoach({
    send: (msg) => sendMessage(msg),
    toScreen: (tx, ty) => { const r = app.canvas.getBoundingClientRect(); return { x: r.left + worldLayer.position.x + (tx + 0.5) * tileSize * camZoom, y: r.top + worldLayer.position.y + (ty + 0.5) * tileSize * camZoom }; },
    me: () => { const me = latestPlayersForSpells.find((p) => p.id === myId); return me && { x: me.x / tileSize, y: me.y / tileSize }; },
    toolButton: (t) => toolButtonEls.get(t),
    up: () => strategyCam.inStrategy,
    away: () => !!interiorRef.ui?.active() || worldMap.open || !document.getElementById("main-menu")!.hidden,
    layer: tileSpriteLayer, tile: () => tileSize, zOf: (x, y) => groundDepth(x, y, worldTilesX, tileSize),
  });
  app.ticker.add(() => coach!.tick(performance.now()));
  setShowMe(() => sendMessage({ type: "coach", what: "restart" }));
  // F8: every window from one bar, in groups (game/menus.ts).
  const press = (id: string) => () => document.getElementById(id)!.click();
  manageStyles();
  setupMenus([
    { label: "Hero", title: "Your character, pack, family and tasks", items: [
      { label: "Character and pack", note: "Gear, skills and spells", title: "Equipment, pack, skills and spells (`)", open: () => setHeroSheetOpen(true) },
      { label: "Party pack", note: "Loot and prisoners with you", title: "Gear off the field, carried with the army, and the prisoners with you: deposit it at your Town Center or a storage chest", open: () => lootUi.open() },
      { label: "Journal and quests", note: "What you are asked to do", title: "What you are asked to do, and by whom (J)", open: press("quests-btn") },
      { label: "Your taverns", note: "Prices, menu, staff, a shift", title: "Run a tavern: buy one in a town, or build one by a road", open: () => openTaverns() },
      { label: "Companions", note: "Their health and roles", title: "Those who walk with you, their health and their roles", open: press("party-btn"), like: "#party-btn" },
      { label: "Family", note: "Spouse, children and heirs", title: "Spouse, children, kin and the succession", open: press("hl-family-btn"), like: "#hl-family-btn" },
    ] },
    { label: "Town", title: "Your people, buildings, stores and trade", strategy: true, items: [
      { label: "Build", note: "Houses, workshops, walls", title: "Buildings, walls and furniture (click places, right-click or Esc puts it away)", open: () => openBuild("civic") },
      { label: "Zones", name: "Fields and zones", note: "Crops, stockpiles, patrols", title: "Fields, stockpiles, home and animal areas, patrols", open: () => openBuild("zones") },
      { label: "Work", name: "People and jobs", note: "Who does what", title: "Who does which job", open: press("work-btn") },
      { label: "Crafting", name: "Workshops", note: "What they make", title: "Orders for every workshop (Shift+C)", open: press("craft-btn") },
      { label: "Towns and trade", note: "Recruit, buy, sell, caravans", title: "Recruit, trade, caravans and your hired soldiers", open: () => townsWindow.toggle() },
      { label: "Progression", name: "What to build next", note: "What each building needs first", title: "What each building needs first", open: press("next-bar-toggle") },
    ] },
    { label: "Army", title: "Everyone in your army, where they are, wages and food (Shift+P)", strategy: true, items: [
      { label: "Army", title: "", open: () => armyWindow.toggle() },
    ] },
    { label: "Map", title: "The world and its news", items: [
      { label: "World map", note: "Regions, towns and camps", title: "Every region, the towns and camps you know, and your host (Shift+M)", open: toggleCampaign },
      { label: "Chronicle", note: "News from around you", title: "News from the wider world", open: press("chronicle-btn") },
      ...OVERLAYS.map((o) => ({ label: o.label, name: `Show: ${o.label.toLowerCase()} (${o.key})`, title: "Colours the town by this; pick it again to put it away", open: () => strategyApi.overlays.toggle(o.kind), strategy: true })),
    ] },
  ], {
    busy: () => !!spellBarApi.spellAim || !!strategyApi.armedOrder || worldMap.open || !!interiorRef.ui?.active(),
    toStrategy: () => { if (myId && !strategyCam.inStrategy) toggleStrategy(); },
  });

  app.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  let leftPress: LeftPress | null = null;
  // Adventure view with a weapon drawn: the press the combat controls let through onto your building (clickThrough)
  // only opens that building (no drag box, no unit / garrison selection that would turn the combat controls off).
  let leftPressBuilding = false;
  let buildingPressId = -1;
  // The hero as a unit of strategy mode: a click picks them, a right-click orders them, alone or with the soldiers picked.
  const heroPick = createHeroPick({ worldLayer, hero: () => latestPlayersForSpells.find((pl) => pl.id === myId && !pl.dead && !pl.inside), at: () => (myId ? playerSprites.get(myId)?.sprite.position : undefined),
    enemy: (id) => latestMobs.find((m) => m.id === id), active: () => strategyCam.inStrategy, paused: () => timeControlsApi.currentPaused, zoom: () => camZoom, send: sendMessage });
  app.ticker.add(() => heroPick.draw());
  let orderPress: OrderPress | null = null;
  const lineGuide = new Graphics();
  function cancelOrderPress() {
    if (orderPress && app.canvas.hasPointerCapture(orderPress.pointerId)) {
      app.canvas.releasePointerCapture(orderPress.pointerId);
    }
    orderPress = null;
    lineGuide.clear();
  }

  function cancelLeftPress() {
    if (leftPress && app.canvas.hasPointerCapture(leftPress.pointerId)) {
      app.canvas.releasePointerCapture(leftPress.pointerId);
    }
    leftPress = null;
    dragBox.clear();
  }

  app.canvas.addEventListener("pointerdown", (e) => {
    const viaBuilding = buildingPressId === e.pointerId;
    buildingPressId = -1;
    // Stardew phase 5c: the world is hidden while inside a building (no world clicks).
    if (interiorRef.ui?.active()) return;
    const rect = app.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - worldLayer.position.x) / camZoom;
    const y = (e.clientY - rect.top - worldLayer.position.y) / camZoom;
    // Strategy mode: middle-drag pans the camera.
    if (e.button === 1 && strategyCam.inStrategy) {
      e.preventDefault();
      panDrag = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
      app.canvas.setPointerCapture(e.pointerId);
      return;
    }
    // Creative mode: a spawn / stamp placed "At click" takes the left click.
    if (e.button === 0 && creativeUi.consumeClick(x, y)) return;
    // Hero phase 4: aiming a spell takes the left click; a right click cancels the aim.
    if (spellBarApi.spellAim && e.button === 0 && spellAimClick(x, y)) return;
    if (spellBarApi.spellAim && e.button === 2) {
      setSpellAim(null);
      return;
    }
    // F7: with something to build in hand the left button places it and the right one puts it away.
    if (strategyCam.inStrategy && currentTool !== TOOL_NONE) {
      if (e.button === 2) {
        dropTool();
        return;
      }
      if (e.button === 0 && currentTool !== TileType.Empty) {
        beginPlacing(e, x, y);
        return;
      }
    }
    // Direct conversations take priority over tools and combat on peaceful townsfolk.
    if(e.button===0&&!strategyCam.inStrategy&&buildPanel.classList.contains('collapsed')){
      const bx=Math.floor(x/tileSize),by=Math.floor(y/tileSize);
      if(tiles[by*worldTilesX+bx]===TileType.TownQuestBoard){sendMessage({type:'interact',tx:bx,ty:by});return;}
      // Inventory 2026-11-26: a click on a stack on the ground picks it up (the server checks the reach).
      const stack=selectedIds.size===0?groundUi.hit(x,y):null;
      if(stack){sendMessage({type:'pickupGround',id:stack.id});return;}
      const person=findNearest(latestMobs.filter(m=>['townFarmer','townMiner','townPriest','townHerald'].includes(m.kind)),x,y,18);
      if(person){sendMessage({type:'interact',npcId:person.id});return;}
    }
    // Stardew phase 5a: a left click on a tile next to the hero with a hotbar tool in hand uses it there.
    if (e.button === 0 && !strategyCam.inStrategy && selectedIds.size === 0 && buildPanel.classList.contains("collapsed") && heroToolsRef.ui?.click(x, y)) {
      if (myId) triggerPlayerAttackAnim(myId);
      return;
    }
    if (e.button === 0) {
      leftPress = {
        pointerId: e.pointerId,
        screenX: e.clientX,
        screenY: e.clientY,
        worldX: x,
        worldY: y,
        dragging: false,
      };
      leftPressBuilding = viaBuilding;
      app.canvas.setPointerCapture(e.pointerId);
      return;
    }
    // Creative mode: Ctrl+right-click on another clan's unit or an animal force-attacks it (before Ctrl+right selects).
    if (e.button === 2 && heroPick.picked && strategyCam.inStrategy) {
      const minHit = STRATEGY_HIT_SCREEN_PX / camZoom;
      const foe = findNearest(latestMobs.filter((m) => strategySeesEnemy(m.x, m.y) && (m.x - x) ** 2 + (m.y - y) ** 2 <= Math.max(minHit, mobHitRadius(m.kind, mobRenderScale(m))) ** 2), x, y, Infinity);
      if (foe) heroPick.attack(foe.id); else heroPick.move(x, y);
    }
    if (e.button === 2 && selectedIds.size > 0 && socket.readyState === socket.OPEN) {
      if (e.ctrlKey && creativeUi.forceAttackAt(x, y, latestColonists, myClan, Math.max(STRATEGY_HIT_SCREEN_PX / camZoom, tileSize * 0.6))) return;
    }
    if (e.button === 2 && selectedIds.size > 0) {
      if (socket.readyState !== socket.OPEN) return;
      // latestColonists is replaced wholesale on every snapshot (20/s), so this is the units' live
      // positions at the moment of the order — a redirect mid-march re-faces from where they are.
      const units = latestColonists.filter((c) => selectedIds.has(c.id));
      const unitIds = units.map((u) => u.id);
      const order = stampOrder(unitIds);
      hideFormationMarker();
      // Zoomed out, a unit is a few screen px: keep the hit area at least STRATEGY_HIT_SCREEN_PX wide.
      const minHit = STRATEGY_HIT_SCREEN_PX / camZoom;
      const mobUnder = findNearest(
        latestMobs.filter(
          (m) => strategySeesEnemy(m.x, m.y) && (m.x - x) ** 2 + (m.y - y) ** 2 <= Math.max(minHit, mobHitRadius(m.kind, mobRenderScale(m))) ** 2
        ),
        x,
        y,
        Infinity
      );
      // Phase 5: right-clicking an enemy banner attacks the visible member nearest its centroid.
      const enemyKey = !mobUnder && strategyCam.inStrategy ? enemyBanners.hitTest(x, y, camZoom) : null;
      const enemyReg = enemyKey ? strategyApi.enemyRegiments.find((r) => `e:${r.id}` === enemyKey) : undefined;
      const mob = mobUnder ?? (enemyReg ? findNearest(latestMobs.filter((m) => strategySeesEnemy(m.x, m.y)), enemyReg.x, enemyReg.y, 6 * tileSize) : null);
      const clicked = pointerTile(x, y);
      const hearthIndex = clicked ? clicked.tileY * worldTilesX + clicked.tileX : -1;
      // Strategy mode phase 3: regiment orders (attack, follow, move / attack-move with a line drag).
      const strategic = strategyCam.inStrategy;
      const armed = strategyApi.armedOrder;
      if (strategic) armOrder(null);
      // Phase 4: a charge armed on the ground takes the nearest visible enemy within 3 tiles of the click.
      const chargeMob = strategic && armed === "charge"
        ? mob ?? findNearest(latestMobs.filter((m) => strategySeesEnemy(m.x, m.y)), x, y, 3 * tileSize)
        : null;
      if (strategic && armed === "bombard") {
        sendRegimentOrder({ kind: "bombard", x, y }, e.shiftKey);
      } else if (chargeMob) {
        sendRegimentOrder({ kind: "charge", targetId: chargeMob.id }, e.shiftKey);
      } else if (strategic && armed === "charge") {
        // Nothing to charge there: no order.
      } else if (strategic && armed === "clear") {
        const at = clicked && (entranceNear(clicked) ?? clicked);
        if (at) sendRegimentOrder({ kind: "clear", tileX: at.tileX, tileY: at.tileY }, e.shiftKey);
      } else if (mob) {
        if (strategic) sendRegimentOrder({ kind: "attack", targetId: mob.id }, e.shiftKey);
        else socket.send(JSON.stringify({ type: "commandAttack", unitIds, mobId: mob.id }));
      } else if (strategic && !armed && !e.ctrlKey && watchHouseAt(x, y)) {
        // Your City Watch house: everyone picked joins its patrols (the server answers with who did).
        const at = watchHouseAt(x, y)!;
        sendMessage({ type: "watchAction", tileX: at.tileX, tileY: at.tileY, op: "assign", ids: unitIds });
      } else if (strategic && !armed && !e.ctrlKey && clicked && entranceNear(clicked)) {
        const at = entranceNear(clicked)!;
        sendRegimentOrder({ kind: "clear", tileX: at.tileX, tileY: at.tileY }, e.shiftKey);
      } else if (clicked && (latestHearths.has(hearthIndex) || siteOwners.has(hearthIndex) ||
        // A bandit camp's tent / palisade / prop near a standing hearth (the server checks it is the camp's).
        // A walled camp (no hearth): its entrance stands at (16, 26) of its 32-tile region.
        (CAMP_STRUCTURE_TILES.has(tiles[hearthIndex]) && tiles[(Math.floor(clicked.tileY / 32) * 32 + 26) * worldTilesX + Math.floor(clicked.tileX / 32) * 32 + 16] === TileType.CampEntrance) ||
        (CAMP_STRUCTURE_TILES.has(tiles[hearthIndex]) && [...latestHearths].some((h) => Math.max(Math.abs((h % worldTilesX) - clicked.tileX), Math.abs(Math.floor(h / worldTilesX) - clicked.tileY)) <= CAMP_REACH_TILES)))) {
        // Camp hearths: right-click a standing hearth to send the selection against it (strategy mode: as
        // a regiment order, so the group keeps its queue / settings).
        if (strategic) sendRegimentOrder({ kind: siteOwners.has(hearthIndex) ? "attackHearth" : "clear", tileX: clicked.tileX, tileY: clicked.tileY }, e.shiftKey);
        else socket.send(JSON.stringify({ type: "commandAttackHearth", unitIds, tileX: clicked.tileX, tileY: clicked.tileY }));
      } else if (strategic && armed === "follow") {
        const targetId = followTargetAt(x, y);
        if (targetId) sendRegimentOrder({ kind: "follow", targetId }, e.shiftKey);
      } else if (strategic) {
        // Wait for release: a click moves the formation as it stands, a drag lays out a line.
        const kind = armed === "attackMove" || e.ctrlKey ? "attackMove" : "move";
        orderPress = { pointerId: e.pointerId, screenX: e.clientX, screenY: e.clientY, worldX: x, worldY: y, dragging: false, order, kind, queue: e.shiftKey };
        app.canvas.setPointerCapture(e.pointerId);
      } else if (units.length > 1) {
        // Wait for release: a click orders the normal block, a drag stretches a custom line.
        orderPress = { pointerId: e.pointerId, screenX: e.clientX, screenY: e.clientY, worldX: x, worldY: y, dragging: false, order };
        app.canvas.setPointerCapture(e.pointerId);
      } else {
        socket.send(JSON.stringify({ type: "commandMove", unitIds, x, y }));
      }
      return;
    }
  });

  function watchHouseAt(x: number, y: number) {
    const at = buildingTileAt(x, y), index = at ? at.tileY * worldTilesX + at.tileX : -1;
    return at && tiles[index] === TileType.CityWatch && !siteOwners.has(index) ? at : null;
  }
  // The way into a camp, cave or ruin under the cursor (its picture stands over the tiles round it).
  function entranceNear(t: { tileX: number; tileY: number }) {
    for (const [dx, dy] of [[0, 0], [0, 1], [-1, 0], [1, 0], [-1, 1], [1, 1], [0, 2]]) {
      const tileX = t.tileX + dx, tileY = t.tileY + dy;
      if (tileX >= 0 && tileX < worldTilesX && encounterKind(tiles[tileY * worldTilesX + tileX])) return { tileX, tileY };
    }
    return null;
  }

  // F5 / F7: placing, only from strategy mode, with the left button. One placement ends it unless Shift is held; a spot
  // that will not take the building keeps it in hand (the reason shows). Zone brushes stay until put away.
  function beginPlacing(e: PointerEvent, x: number, y: number) {
    const tile = pointerTile(x, y);
    if (!tile || socket.readyState !== socket.OPEN) return;
    const value = currentTool;
    // Building templates: the picked blueprint, centred on the tile.
    if (value === BLUEPRINT_TOOL) {
      blueprintsUi.place(tile.tileX, tile.tileY);
      return;
    }
    // Modular building phase 1: structure tools order blueprints (placeStructure) on release: one tile, or the
    // dragged line / rectangle / room outline.
    if (isStructureTool(value)) {
      structDrag = { pointerId: e.pointerId, tool: value, x0: tile.tileX, y0: tile.tileY, x1: tile.tileX, y1: tile.tileY };
      app.canvas.setPointerCapture(e.pointerId);
      return;
    }
    const why = placingProblem(tile.tileX, tile.tileY);
    placeTile(tile.tileX, tile.tileY, value);
    if (isLineTile(value)) {
      moatDrag = { pointerId: e.pointerId, x: tile.tileX, y: tile.tileY };
      app.canvas.setPointerCapture(e.pointerId);
    } else if (!why) placed(e);
  }
  // Laid tile by tile under the pointer until the button is let go.
  const isLineTile = (t: number) => t === TileType.Moat || t === TileType.PropFence || isRoadTile(t);
  function placed(e: { shiftKey: boolean }) {
    if (!e.shiftKey) dropTool();
  }
  function dropTool() {
    selectTool(TOOL_NONE);
    structDrag = null;
    moatDrag = null;
    placementGhost.visible = false;
    buildTip.hidden = true;
    cursorHighlight.clear();
  }
  // Why the tool in hand cannot go here ("" = it can, as far as this side knows; the server has the last word).
  function placingProblem(tx: number, ty: number): string {
    const why = buildProblem({
      tool: currentTool, tx, ty,
      tileAt: (bx, by) => (bx < 0 || by < 0 || bx >= worldTilesX || by >= worldTilesY ? -1 : tiles[by * worldTilesX + bx]),
      anchors: orderAnchors(), stock: latestStock, locked: progressionUi.locked()[currentTool], creative: creativeWorld,
      rangeOnly: isZoneTool(currentTool) || isStructureTool(currentTool),
    });
    if (why || isZoneTool(currentTool) || currentTool === TileType.Empty) return why;
    const fp = footprintOf(currentTool), on = (p: { x: number; y: number }) => {
      const px = Math.floor(p.x / tileSize), py = Math.floor(p.y / tileSize);
      return px >= tx && py >= ty && px < tx + fp.w && py < ty + fp.h;
    };
    const standing = latestColonists.find((c) => !c.sheltered && on(c));
    if (standing) return `${standing.name ?? "Someone"} is standing there: try again once they move`;
    return latestPlayersForSpells.some((p) => !p.dead && on(p)) ? "Your hero is standing there" : latestMobs.some(on) ? "Someone is standing there" : "";
  }

  // Demolishing your own building asks first ("Confirm demolish <name>", Cancel / Esc). Instant as before: walls,
  // moats, roads, natural tiles and anything not built from the Build menu (camp hearths are attacked, not demolished).
  // A list (a future batch) gets one confirm with its count.
  const DEMOLISH_INSTANT = new Set<number>([TileType.Wall, TileType.StoneWall, TileType.Moat, TileType.Road, TileType.CobbleRoad, TileType.PropFence, TileType.FenceGate, ...NEW_STRUCTURE_TILES]);
  const demolishConfirmEl = document.getElementById("demolish-confirm")!;
  const demolishConfirmText = document.getElementById("demolish-confirm-text")!;
  const demolishConfirmBtn = document.getElementById("demolish-confirm-ok") as HTMLButtonElement;
  let pendingDemolish: { x: number; y: number }[] = [];
  function demolishLabel(x: number, y: number): string | null {
    const a = anchorOfClient(x, y);
    const index = a.y * worldTilesX + a.x;
    const t = tiles[index];
    if (t === TileType.Empty || DEMOLISH_INSTANT.has(t) || siteOwners.has(index)) return null;
    return TOOLS.find((tool) => tool.tile === t && tool.tile !== TileType.Empty)?.label ?? null;
  }
  function sendDemolish(list: { x: number; y: number }[]) {
    if (socket.readyState !== socket.OPEN) return;
    for (const t of list) socket.send(JSON.stringify({ type: "setTile", tileX: t.x, tileY: t.y, tile: TileType.Empty }));
  }
  function closeDemolishConfirm() {
    pendingDemolish = [];
    demolishConfirmEl.hidden = true;
  }
  function requestDemolish(list: { x: number; y: number }[]) {
    const named = list.map((t) => ({ t, label: demolishLabel(t.x, t.y) }));
    sendDemolish(named.filter((n) => n.label === null).map((n) => n.t));
    const ask = named.filter((n) => n.label !== null);
    if (ask.length === 0) return;
    pendingDemolish = ask.map((n) => n.t);
    const label = ask.length === 1 ? ask[0].label! : `${ask.length} buildings`;
    demolishConfirmText.textContent = `Demolish ${label}?`;
    demolishConfirmBtn.textContent = `Confirm demolish ${label}`;
    demolishConfirmEl.hidden = false;
  }
  demolishConfirmBtn.addEventListener("click", () => {
    demolishConfirmBtn.blur();
    sendDemolish(pendingDemolish);
    closeDemolishConfirm();
  });
  document.getElementById("demolish-confirm-cancel")!.addEventListener("click", (e) => {
    (e.currentTarget as HTMLButtonElement).blur();
    closeDemolishConfirm();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !demolishConfirmEl.hidden) closeDemolishConfirm();
  });

  let lastUnitClick = { id: "", at: 0 };
  function placeTile(tileX: number, tileY: number, value: number) {
    if (value !== TileType.Empty) {
      pendingPlacements.set(tileY * worldTilesX + tileX, { tile: value, at: performance.now() });
    }
    socket.send(JSON.stringify({ type: "setTile", tileX, tileY, tile: value, ...(value !== TileType.Empty && pickedMod() ? { mod: pickedMod() } : {}) }));
  }
  // Modular building phase 3: what each zone tool paints.
  const ZONE_TOOL_KIND: Record<number, { kind: ZoneKind; crop?: "wheat" | "hemp" }> = {
    [ZONE_TOOL_WHEAT]: { kind: "growing", crop: "wheat" }, [ZONE_TOOL_HEMP]: { kind: "growing", crop: "hemp" },
    [ZONE_TOOL_STOCKPILE]: { kind: "stockpile" }, [ZONE_TOOL_HOME]: { kind: "home" }, [ZONE_TOOL_ANIMAL]: { kind: "animal" },
    [ZONE_TOOL_ERASE]: { kind: "growing" },
    [ZONE_TOOL_ORCHARD]:{kind:"orchard"},
    [ZONE_TOOL_WATCH]:{kind:"watch"},
  };
  // Modular building phase 1: a structure tool's right press, until release.
  let structDrag: { pointerId: number; tool: TileType; x0: number; y0: number; x1: number; y1: number } | null = null;
  // The tile a structure tool places (room tools: their wall) and the tiles the drag covers.
  function structDragPlan(d: NonNullable<typeof structDrag>): { tile: TileType; list: { x: number; y: number }[] } {
    const mode = TOOLS.find((t) => t.tile === d.tool)?.drag;
    const tile = d.tool === ROOM_TOOL_WOOD ? TileType.Wall : d.tool === ROOM_TOOL_STONE ? TileType.StoneWall : d.tool;
    const list =
      mode === "line" ? wallLineTiles(d.x0, d.y0, d.x1, d.y1)
      : mode === "rect" ? rectTiles(d.x0, d.y0, d.x1, d.y1)
      : mode === "room" ? rectOutline(d.x0, d.y0, d.x1, d.y1)
      : [{ x: d.x1, y: d.y1 }];
    return { tile, list: list.slice(0, 400) };
  }
  // Phase H: right-dragging the Moat tool digs every tile the pointer crosses, 4-connected (a diagonal
  // step adds the orthogonal tile between), so the line has no corner gaps. Animal paddocks: the Fence tool too.
  let moatDrag: { pointerId: number; x: number; y: number } | null = null;
  function extendMoatDrag(worldX: number, worldY: number) {
    const drag = moatDrag;
    const tile = drag ? pointerTile(worldX, worldY) : null;
    if (!drag || !tile || socket.readyState !== socket.OPEN || !isLineTile(currentTool)) return;
    while (drag.x !== tile.tileX || drag.y !== tile.tileY) {
      if (Math.abs(tile.tileX - drag.x) >= Math.abs(tile.tileY - drag.y)) drag.x += Math.sign(tile.tileX - drag.x);
      else drag.y += Math.sign(tile.tileY - drag.y);
      placeTile(drag.x, drag.y, currentTool);
    }
  }

  // Esc = weapon ready (2026-11-27): once Escape has nothing else to close, it puts the hotbar tool away, drops the
  // build tool (TOOL_NONE) and, with the weapon slot empty, wields a weapon from the pack. Capture phase, so the
  // layers are seen open before their own Escape handlers close them (one press closes one thing).
  const ESCAPE_LAYER_IDS = ["main-menu", "settings-modal", "menu-dropdown-list", "hero-modal", "quest-panel", "work-panel", "person-card", "chronicle-panel", "progression-book", "trade-panel", "family-panel", "hl-dialogue", "party-panel", "demolish-confirm"];
  function isAnyEscapeLayerOpen(): boolean {
    if (strategyCam.inStrategy || spellBarApi.spellAim || strategyApi.armedOrder || buildingPanelApi.infoTile) return true;
    if (document.getElementById("character-creator-modal")) return true;
    if (interiorRef.ui?.active() && !(document.getElementById("int-exit")?.hidden ?? true)) return true;
    return ESCAPE_LAYER_IDS.some((id) => { const el = document.getElementById(id); return !!el && !el.hidden; });
  }
  const WEAPON_TIER_RANK = (i: GearItem) => (i.tier === "relic" ? 4 : i.tier);
  function readyWeapon() {
    const prof = heroSheetApi.heroProfile;
    if (!prof || prof.equipment.weapon) return;
    // The player's weapon slot (server handleEquipItem): sword / axe / spear / bow, and a bow not with a shield.
    const ok = prof.inventory.filter((i) => i.slot === "weapon" && (PLAYER_WEAPON_KINDS as readonly string[]).includes(i.kind ?? "") && !(i.kind === "bow" && prof.equipment.offhand));
    const last = heroToolsRef.ui?.lastWeaponId();
    const pick = ok.find((i) => i.id === last) ?? ok.sort((a, b) => WEAPON_TIER_RANK(b) - WEAPON_TIER_RANK(a) || (a.id < b.id ? -1 : 1))[0];
    if (!pick) return;
    sendMessage({ type: "equipItem", itemId: pick.id, slot: "weapon" });
    pushEventToast("build", `Weapon ready: ${pick.name}`);
  }
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
    if (isAnyEscapeLayerOpen()) return;
    heroToolsRef.ui?.disarm();
    if (currentTool !== TOOL_NONE) selectTool(TOOL_NONE);
    structDrag = null;
    moatDrag = null;
    cursorHighlight.clear();
    readyWeapon();
  }, true);

  app.canvas.addEventListener("pointerup", (e) => {
    if (moatDrag && e.pointerId === moatDrag.pointerId) {
      moatDrag = null;
      placed(e);
      return;
    }
    if (structDrag && e.pointerId === structDrag.pointerId) {
      const plan = structDragPlan(structDrag);
      structDrag = null;
      const flat = plan.list.flatMap((p) => [p.x, p.y]);
      if (isZoneTool(plan.tile)) {
        // Phase 3: paint (extending the selected zone of the same kind / crop) or erase (Shift, or the Erase tool).
        const sel = zonesUi.selected();
        if ((plan.tile as number) === ZONE_TOOL_ERASE || e.shiftKey) {
          sendMessage({ type: "zoneEdit", op: "erase", tiles: flat, ...((plan.tile as number) === ZONE_TOOL_ERASE && sel ? { zoneId: sel.id } : {}) });
        } else {
          const z = ZONE_TOOL_KIND[plan.tile];
          const extend = sel && sel.kind === z.kind && (z.kind !== "growing" || sel.crop === z.crop);
          sendMessage({ type: "zoneEdit", op: "paint", tiles: flat, kind: z.kind, ...(z.crop ? { crop: z.crop } : {}), ...(extend ? { zoneId: sel.id } : {}) });
        }
        return;
      }
      // Gap closure G1: 2-tile furniture goes down turned by furnitureRot (R).
      const rot = FURNITURE_FOOTPRINT[plan.tile] ? { rot: furnitureRot } : {};
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ type: "placeStructure", tile: plan.tile, tiles: flat, ...rot }));
      if (plan.list.length > 1 || !placingProblem(plan.list[0].x, plan.list[0].y)) placed(e);
      return;
    }
    if (e.button === 2 && orderPress && e.pointerId === orderPress.pointerId) {
      const press = orderPress;
      cancelOrderPress();
      // Units may have died or been deselected while the button was held.
      const units = latestColonists.filter((c) => selectedIds.has(c.id));
      if (units.length === 0 || unitOrder.get(units[0].id) !== press.order && !units.some((u) => unitOrder.get(u.id) === press.order)) return;
      const rect = app.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left - worldLayer.position.x) / camZoom;
      const y = (e.clientY - rect.top - worldLayer.position.y) / camZoom;
      if (press.kind) {
        const shape = press.dragging && units.length > 1 ? strategyLine(units, press.worldX, press.worldY, x, y, e.altKey) : { x: press.worldX, y: press.worldY, ...keptFormation(press.queue === true) };
        sendRegimentOrder({ kind: press.kind, ...shape }, press.queue === true);
        return;
      }
      if (press.dragging && units.length > 1) {
        const plan = computeLineFormationTargets(units, press.worldX, press.worldY, x, y);
        dispatchPlannedMove(units, plan, plan.cx, plan.cy, press.order);
      } else if (units.length > 1) {
        dispatchFormationMove(units, press.worldX, press.worldY, press.order);
      }
      return;
    }
    if (e.button === 1 && panDrag && e.pointerId === panDrag.pointerId) {
      cancelPanDrag();
      return;
    }
    if (!leftPress || e.button !== 0 || e.pointerId !== leftPress.pointerId) return;
    const press = leftPress;
    cancelLeftPress();
    const rect = app.canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left - worldLayer.position.x) / camZoom;
    const y = (e.clientY - rect.top - worldLayer.position.y) / camZoom;

    if (leftPressBuilding) {
      leftPressBuilding = false;
      const at = buildingTileAt(press.worldX, press.worldY);
      const atIndex = at ? at.tileY * worldTilesX + at.tileX : -1;
      if (!at || !INFO_TILES.has(tiles[atIndex])) return;
      openBuildingInfo(at.tileX, at.tileY);
      if (isTradeTile(tiles[atIndex]) && !siteOwners.has(atIndex)) openCraftWindow(tiles[atIndex]);
      return;
    }

    const heroWasPicked = heroPick.picked;
    if (!e.shiftKey) heroPick.picked = false;
    if (press.dragging) {
      if (strategyCam.inStrategy) heroPick.box(press.worldX, press.worldY, x, y);
      const minX = Math.min(press.worldX, x);
      const maxX = Math.max(press.worldX, x);
      const minY = Math.min(press.worldY, y);
      const maxY = Math.max(press.worldY, y);
      const boxed = latestColonists
        .filter(
          (c) =>
            isCommandable(c) &&
            c.x >= minX &&
            c.x <= maxX &&
            c.y >= minY &&
            c.y <= maxY
        )
        .map((c) => c.id);
      // Strategy mode: just the boxed units, Shift adds; Alt widens the box to their whole squads.
      const picked = e.altKey ? wholeRegiments(boxed) : boxed;
      setSelection(e.shiftKey ? [...selectedIds, ...picked] : picked);
      return;
    }

    // Strategy mode: a banner selects its regiment.
    const bannerKey = strategyCam.inStrategy ? strategyBanners.hitTest(x, y, camZoom) : null;
    const bannerReg = bannerKey ? strategyApi.armyRegiments.find((r) => r.id === bannerKey) : undefined;
    if (bannerReg) {
      setSelection(e.shiftKey ? [...selectedIds, ...bannerReg.unitIds] : bannerReg.unitIds);
      return;
    }
    // Phase 5: a clash icon (Map band) zooms to the Field band there.
    const clash = strategyCam.inStrategy && strategyBand === "map" ? intel.hitClash(x, y) : null;
    if (clash) {
      strategyCam.zoomAt(STRATEGY_CLASH_ZOOM / strategyCam.target.zoom, app.screen.width / 2, app.screen.height / 2, app.screen.width, app.screen.height);
      strategyCam.jumpTo(clash.x, clash.y);
      return;
    }

    const unit = findNearest(
      latestColonists.filter(isCommandable),
      x,
      y,
      Math.max(UNIT_HIT_RADIUS, STRATEGY_HIT_SCREEN_PX / camZoom)
    );
    // Clicking your own hero (closer than any unit) opens the hero sheet; in strategy mode the first click picks them.
    const meHit = latestPlayersForSpells.find((pl) => pl.id === myId && !pl.dead);
    const heroHitPx = Math.max(UNIT_HIT_RADIUS, STRATEGY_HIT_SCREEN_PX / camZoom);
    if (meHit && Math.hypot(meHit.x - x, meHit.y - y) <= heroHitPx && (!unit || Math.hypot(meHit.x - x, meHit.y - y) < Math.hypot(unit.x - x, unit.y - y))) {
      if (strategyCam.inStrategy && !(heroWasPicked && heroPick.clickedAgain())) {
        heroPick.pick();
        if (!e.shiftKey) setSelection([]);
        return;
      }
      setHeroSheetOpen(true);
      return;
    }
    // Modular building phase 4: a click on one of your villagers / workers (not commandable) opens its person card.
    // (Not on a building: a worker standing at its post must not hide the building's own panel.)
    const underTile = buildingTileAt(x, y);
    const onBuilding = !!underTile && INFO_TILES.has(tiles[underTile.tileY * worldTilesX + underTile.tileX]);
    // F6: from strategy mode, where people are given their work.
    if (!unit && strategyCam.inStrategy && !onBuilding) {
      const person = findNearest(
        latestColonists.filter((c) => c.name !== undefined && (c.clan ?? 0) === myClan && !isCommandable(c) && !c.sheltered),
        x,
        y,
        Math.max(UNIT_HIT_RADIUS, STRATEGY_HIT_SCREEN_PX / camZoom)
      );
      if (person) {
        workUi.showPerson(person.id, person.name ?? "", !!person.child);
        return;
      }
    }
    // F2: adventure mode commands the hero alone; soldiers are picked in strategy mode.
    if (unit && strategyCam.inStrategy) {
      // F6: one click picks that soldier, a second one straight after its whole regiment; Shift adds.
      const again = lastUnitClick.id === unit.id && performance.now() - lastUnitClick.at < 400;
      lastUnitClick = { id: unit.id, at: performance.now() };
      const picked = again ? wholeRegiments([unit.id]) : [unit.id];
      setSelection(e.shiftKey ? [...selectedIds, ...picked] : picked);
      return;
    }

    const tile = buildingTileAt(x, y);
    // Left-click on a building (any build tool but Demolish selected) opens its info panel instead of
    // breaking it; with Demolish selected it breaks as before. Garrison buildings also select their units.
    const tileValue = tile ? tiles[tile.tileY * worldTilesX + tile.tileX] : TileType.Empty;
    // Strategy mode never demolishes, so its clicks always open the panel.
    // Forts phase B: any tile of an NPC fort opens its info ("Grakkar Stockade: Wall").
    const showInfo = tile !== null && currentTool !== TileType.Empty && (INFO_TILES.has(tileValue) || siteOwners.has(tile.tileY * worldTilesX + tile.tileX));
    if (showInfo) openBuildingInfo(tile.tileX, tile.tileY);
    // Crafting window: clicking one of your workshops opens its trade's tab.
    if (showInfo && isTradeTile(tileValue) && !siteOwners.has(tile.tileY * worldTilesX + tile.tileX)) openCraftWindow(tileValue);
    if (tile && strategyCam.inStrategy && GARRISON_TILES.has(tileValue)) {
      setSelection(
        latestColonists
          .filter((c) => unitRole(c.kind, c.heroClass) !== undefined && c.postX === tile.tileX && c.postY === tile.tileY)
          .map((c) => c.id)
      );
      return;
    }

    // Nothing selectable under the cursor: original left-click behaviour (break tile).
    setSelection([]);
    // Modular building phase 2: bare ground / a road inside a room opens the Room panel.
    if (tile && !showInfo && currentTool !== TileType.Empty && roofTileRoom.has(tile.tileY * worldTilesX + tile.tileX)) {
      openBuildingInfo(tile.tileX, tile.tileY);
      return;
    }
    // Only the Demolish tool takes things down, in strategy mode: a stray left click must not.
    if (!tile || showInfo || !strategyCam.inStrategy || currentTool !== TileType.Empty) return;
    requestDemolish([{ x: tile.tileX, y: tile.tileY }]);
  });

  window.addEventListener("blur", cancelLeftPress);
  app.canvas.addEventListener("pointercancel", (e) => {
    if (moatDrag && e.pointerId === moatDrag.pointerId) moatDrag = null;
    if (structDrag && e.pointerId === structDrag.pointerId) structDrag = null;
    if (leftPress && e.pointerId === leftPress.pointerId) cancelLeftPress();
    if (orderPress && e.pointerId === orderPress.pointerId) cancelOrderPress();
    if (panDrag && e.pointerId === panDrag.pointerId) cancelPanDrag();
  });

  app.canvas.addEventListener("pointermove", (e) => {
    const rect = app.canvas.getBoundingClientRect();
    canvasPointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (panDrag && e.pointerId === panDrag.pointerId) {
      strategyCam.pan(-(e.clientX - panDrag.lastX) / camZoom, -(e.clientY - panDrag.lastY) / camZoom);
      panDrag.lastX = e.clientX;
      panDrag.lastY = e.clientY;
      return;
    }
    const x = (e.clientX - rect.left - worldLayer.position.x) / camZoom;
    const y = (e.clientY - rect.top - worldLayer.position.y) / camZoom;
    heroToolsRef.ui?.mouse(x, y);
    if(!interiorRef.ui?.active())groundUi.hover(x,y);
    if(!interiorRef.ui?.active())combatControls?.aim(x,y);
    if (moatDrag && e.pointerId === moatDrag.pointerId) extendMoatDrag(x, y);
    if (orderPress && e.pointerId === orderPress.pointerId) {
      if (
        !orderPress.dragging &&
        Math.hypot(e.clientX - orderPress.screenX, e.clientY - orderPress.screenY) > DRAG_THRESHOLD_PX
      ) {
        orderPress.dragging = true;
      }
      if (orderPress.dragging) {
        const units = latestColonists.filter((c) => selectedIds.has(c.id));
        lineGuide.clear();
        if (units.length > 1 && orderPress.kind) {
          // Strategy mode: the ghost is the very formation the server will form (formation.ts).
          const line = strategyLine(units, orderPress.worldX, orderPress.worldY, x, y, e.altKey);
          const plan = planOrderFormation(units, line.x, line.y, line.facing, line.width);
          for (const pos of plan.targets.values()) drawSlot(lineGuide, pos, 0.7);
          const color = orderPress.kind === "attackMove" ? ORDER_COLORS.attackMove : SELECTION_COLOR;
          lineGuide.moveTo(orderPress.worldX, orderPress.worldY).lineTo(x, y).stroke({ width: 3, color, alpha: 0.85 });
          // Facing arrow off the line's middle.
          const fx = Math.cos(line.facing);
          const fy = Math.sin(line.facing);
          const ex = line.x + fx * 26;
          const ey = line.y + fy * 26;
          lineGuide.moveTo(line.x, line.y).lineTo(ex, ey).stroke({ width: 3, color, alpha: 0.85 });
          lineGuide.poly([ex + fx * 8, ey + fy * 8, ex - fy * 6, ey + fx * 6, ex + fy * 6, ey - fx * 6]).fill({ color, alpha: 0.85 });
        } else if (units.length > 1) {
          const plan = computeLineFormationTargets(units, orderPress.worldX, orderPress.worldY, x, y);
          for (const pos of plan.targets.values()) drawSlot(lineGuide, pos, 0.7);
          lineGuide
            .moveTo(orderPress.worldX, orderPress.worldY)
            .lineTo(x, y)
            .stroke({ width: 3, color: SELECTION_COLOR, alpha: 0.85 });
        }
      }
    }
    // Its button was let go while the other one was down (the browser sends no pointerup for that).
    if (leftPress && e.pointerId === leftPress.pointerId && !(e.buttons & 1)) cancelLeftPress();
    if (leftPress && e.pointerId === leftPress.pointerId) {
      if (
        !leftPress.dragging && !leftPressBuilding && strategyCam.inStrategy &&
        Math.hypot(e.clientX - leftPress.screenX, e.clientY - leftPress.screenY) > DRAG_THRESHOLD_PX
      ) {
        leftPress.dragging = true;
      }
      if (leftPress.dragging) {
        dragBox.clear();
        dragBox
          .rect(
            Math.min(leftPress.worldX, x),
            Math.min(leftPress.worldY, y),
            Math.abs(x - leftPress.worldX),
            Math.abs(y - leftPress.worldY)
          )
          .fill({ color: SELECTION_COLOR, alpha: 0.12 })
          .stroke({ width: 1.5, color: SELECTION_COLOR });
      }
    }
    // F7: the right button during a drag calls it off.
    if ((structDrag || moatDrag) && e.buttons & 2) dropTool();
    cursorHighlight.clear();
    buildTip.hidden = true;
    const tile = pointerTile(x, y);
    blueprintsUi.hover(currentTool === BLUEPRINT_TOOL && tile && !buildPanel.classList.contains("collapsed") ? { x: tile.tileX, y: tile.tileY } : null);
    // Modular building phase 1: the dragged blueprint shape.
    if (structDrag && e.pointerId === structDrag.pointerId && tile) {
      structDrag.x1 = tile.tileX;
      structDrag.y1 = tile.tileY;
      const zt = isZoneTool(structDrag.tool) ? ZONE_TOOL_KIND[structDrag.tool] : undefined;
      const color = !zt ? 0x9fd0ff : (structDrag.tool as number) === ZONE_TOOL_ERASE || e.shiftKey ? 0xff6060 : ZONE_KIND_COLOR[zt.kind];
      const anchors = orderAnchors();
      for (const p of structDragPlan(structDrag).list) {
        const c = inOrderRange(anchors, p.x, p.y) ? color : 0xff5040;
        cursorHighlight.rect(p.x * tileSize, p.y * tileSize, tileSize, tileSize).fill({ color: c, alpha: 0.25 }).stroke({ width: 1, color: c, alpha: 0.7 });
      }
    }
    placementGhost.visible =
      !!tile && ((currentTool === TileType.TownCenter && !!TOWN_CENTER_MARKER_TEXTURE) || isRoadTile(currentTool));
    if (!tile || currentTool === TOOL_NONE) return;
    placementGhost.position.set(tile.tileX * tileSize + tileSize / 2, tile.tileY * tileSize + tileSize / 2);
    // Multi-tile build tools: a w x h ghost from the hovered (top-left) tile, red when a part tile is taken
    // (placing on the same building upgrades it instead, so that stays white).
    const fort=fortPartner(currentTool);
    const fp = fort ? {w:fort.dx===1?2:1,h:fort.dy===1?2:1} : FURNITURE_FOOTPRINT[currentTool] ? furnitureFootprint(currentTool, furnitureRot) : footprintOf(currentTool);
    const hovered = tiles[tile.tileY * worldTilesX + tile.tileX];
    const upgrading = hovered === currentTool || (hovered === TileType.BuildingPart && (() => {
      const a = anchorOfClient(tile.tileX, tile.tileY);
      return tiles[a.y * worldTilesX + a.x] === currentTool;
    })());
    const blockedFootprint = !upgrading && (fp.w > 1 || fp.h > 1) &&
      footprintPartOffsets(fp).some(([dx, dy]) => {
        const t = footTile(tile.tileX + dx, tile.tileY + dy);
        return isWideBridge(currentTool) ? t!==TileType.Moat : t !== TileType.Empty && !(FURNITURE_FOOTPRINT[currentTool] && isFloorTile(t));
      });
    const resourceTool=currentTool===TileType.RockMinePost||currentTool===TileType.IronMinePost;
    // Mining rework: a Quarry only on plain grey Rock, a Mine only on an iron ore outcrop.
    const validDeposit=hovered===(currentTool===TileType.RockMinePost?TileType.Rock:TileType.IronOre);
    const hero=latestPlayersForSpells.find(p=>p.id===myId);
    const tooFar=resourceTool&&!!hero&&Math.hypot(hero.x-(tile.tileX+.5)*tileSize,hero.y-(tile.tileY+.5)*tileSize)>2.5*tileSize;
    const blocked=blockedFootprint||(resourceTool&&!upgrading&&(!validDeposit||tooFar));
    const ghost = upgrading ? { w: 1, h: 1 } : fp;
    cursorHighlight
      .rect(tile.tileX * tileSize, tile.tileY * tileSize, ghost.w * tileSize, ghost.h * tileSize)
      .stroke({ width: 2, color: blocked ? 0xff5040 : 0xffffff, alpha: blocked ? 0.85 : 0.6 });
    // Farm labour (2026-11-06): a Barn tends the fields within BARN_FIELD_RADIUS_TILES. Placing a Barn shows its
    // square; placing a Farm / Hemp Field shows the squares of the Barns near the cursor (none = "No barn in range").
    const R = BARN_FIELD_RADIUS_TILES;
    const barnSquare = (bx: number, by: number, alpha: number) =>
      cursorHighlight.rect((bx - R) * tileSize, (by - R) * tileSize, (2 * R + 1) * tileSize, (2 * R + 1) * tileSize)
        .stroke({ width: 1.5, color: 0xe8c860, alpha });
    if (currentTool === TileType.BarnPost) barnSquare(tile.tileX, tile.tileY, 0.7);
    else if (currentTool === TileType.FarmPlot || currentTool === TileType.CottonFarm) {
      for (let y = tile.tileY - R; y <= tile.tileY + R; y++)
        for (let x = tile.tileX - R; x <= tile.tileX + R; x++)
          if (footTile(x, y) === TileType.BarnPost) barnSquare(x, y, 0.45);
    }
    // Strategy view: green where the order will be taken, red with the reason where it will not.
    if (strategyCam.inStrategy && !structDrag) {
      const why = placingProblem(tile.tileX, tile.tileY);
      const color = why ? 0xff5040 : 0x6fdc6f;
      cursorHighlight.rect(tile.tileX * tileSize, tile.tileY * tileSize, ghost.w * tileSize, ghost.h * tileSize).fill({ color, alpha: 0.25 });
      if (why) {
        buildTip.textContent = why;
        buildTip.style.left = `${e.clientX + 16}px`;
        buildTip.style.top = `${e.clientY + 14}px`;
        buildTip.hidden = false;
      }
    }
  });
  app.canvas.addEventListener("pointerleave", () => { buildTip.hidden = true; });
}

// Before every other key listener on the window: the player's own keys (Settings).
installKeymap();
setupKeyStrip();
// The in-game guide (? / the Guide buttons): set up first, so it also opens from the main menu and its Esc wins.
setupGuide();
// Developer panel for the NPC strategy engine: ?strategyDebug=1 (the server also needs SWORN_STRATEGY_DEBUG=1).
if (new URLSearchParams(location.search).get("strategyDebug") === "1") showStrategyDebug(SERVER_URL);
setupMainMenu({ serverUrl: SERVER_URL, startGame: () => void main() });
void preloadSheets();
setupHudLayout();
