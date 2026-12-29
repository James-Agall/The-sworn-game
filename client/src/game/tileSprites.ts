// tileSprites.ts: which picture a tile gets and where: buildings, walls, gates, roads, ground and flowers.
import { fieldTiles } from "../fieldTiles";
import { Biome, GATE_FLAG_OPEN, GATE_FLAG_OVERRUN, isBridgeTile, isRoadTile, isWaterTile, type SiteFaction, type SiteSnapshot, TileType } from "@colony/shared/protocol";
import { type Footprint, FOOTPRINT_BY_TILE, footprintAnchorOf, placedFootprintAt } from "@colony/shared/buildings";
import { connectionMask, fortAnchor, fortPartner, isFortPart, isLargeGate, isWideBridge, moatConnects, wallConnects } from "@colony/shared/fortifications";
import { Application, Container, Sprite, Texture } from "pixi.js";
import { orchardTreeUrl, BUILDING_VISUAL_SCALE, COBBLE_FILL, COBBLE_STRAIGHT, CONSTRUCTION_ALPHA, type DrawbridgeArtState, drawbridgeArtUrl, type GateArtState, gateArtUrl, KEEP_SCAFFOLD_ART, MOAT_DIGGING_URL, NATURE_DECOR_ONE_IN, ROAD_AUTOTILE, SITE_KEEP_RUIN_ART, SITE_RUBBLE_ART, SITE_TENT_ART, TILE_SPRITE_FILL_TILE, TILE_SPRITE_MAX_HEIGHT_TILES, TILE_SPRITE_MAX_WIDTH_TILES, TILE_SPRITE_SIZE_FACTOR, tileHash01, TOWN_CENTER_ANCHOR, TOWN_CENTER_LEVEL_FIT, TOWN_CENTER_WIDTH_TILES, WALL_ART_PX_PER_TILE, WALL_DAMAGED_PERMILLE, WILDLIFE } from "../worldVisuals";
import { artUrl } from "../unitVisuals";
import { SEASON_TREE_TINT, SEASONS } from "@colony/shared/calendar";
import { SceneryIndex, staticDepth } from "../sceneDepth";
import { autumnBuildingDamage } from "../autumnWorld";
import { townIndustryUrl } from "@colony/shared/townIndustry";
import { LANDMARK_ART } from "@colony/shared/landmarkArt";
import { treeSpeciesAt } from "@colony/shared/regionNature";
import { BRIDGE_LONG_SPAN, bridgePieceAt } from "@colony/shared/bridgePieces";
import { naturalRoad, riverBridgeTexture } from "../terrainTextures";
import { createWaterArt, NEIGHBOURS, ShoreStyle, type WaterArt, WaterLook } from "../waterArt";
import { waterFastAt, waterFlowAt, type WaterSummary } from "@colony/shared/water";
import { opaqueBox } from "../interior";
import { treeAt } from "@colony/shared/trees";
import { FURNITURE_FOOTPRINT, furniturePieceAt, isDoorTile, isFloorTile, isFurnitureTile, isStoneStructure, isWindowTile } from "@colony/shared/structures";
import { STRUCTURE_ART_PX_PER_TILE } from "../spriteRegistry";
import type { StructureArt, StructureTextures } from "../structureArt";
import { autumnFrame } from "../autumnAnimations";
import { type Critter, type CritterKind, type SiteView } from "./types";
import { type LodBand } from "../strategy/lod";

export interface TileSpritesContext {
  app: Application;
  loadedTextures: Record<string, Texture>;
  optionalTextures: Record<string, Texture>;
  TILE_TEXTURES: Map<number, Texture>;
  TILE_ALT_TEXTURES: Map<number, Texture>;
  TILE_MIN_RENDER_HEIGHT: Map<number, number>;
  IRON_ORE_VARIANTS: Texture[];
  GRASS_FLOOR_VARIANTS: Texture[];
  HILLS_FLOOR_TEXTURE: Texture;
  GATE_OPEN_TEXTURE: Texture;
  STRUCTURE_TEXTURES: StructureTextures;
  WALL_PIECE_TEXTURES: Map<"woodWall" | "stoneWall" | "woodWallDmg" | "stoneWallDmg", Texture[]>;
  MOAT_PIECE_TEXTURES: Texture[] | undefined;
  SWAMP_FLOOR_TEXTURE: Texture;
  NATURE_DECOR_TEXTURES: { texture: Texture; height: number; }[];
  FARM_STAGE_TEXTURES: Map<number, Map<number, Texture>>;
  TILE_LEVEL_TEXTURES: Map<number, (Texture | undefined)[]>;
  TILE_LEVEL_MIN_HEIGHT: Map<string, number>;
  TILE_ANIM_TEXTURES: Map<number, { frames: Texture[]; frameMs: number; phased: boolean; }>;
  roadTexture: (name: string) => Texture;
  BLACKSMITH_FORGE_TEXTURES: Texture[] | undefined;
  worldLayer: Container;
  chunkOfTile: (tx: number, ty: number) => number;
  floorSpriteLayer: Container;
  floorSprites: Sprite[];
  decorSpriteLayer: Container;
  decorSprites: Map<number, Sprite>;
  tileSpriteLayer: Container;
  tileSprites: Map<number, Sprite>;
  scenery: SceneryIndex;
  animatedTiles: Map<number, number>;
  tileAnimTexture: (index: number, tile: number, now: number) => Texture | undefined;
  townArtStyles: Map<number, string>;
  readonly camZoom: number;
  readonly strategyBand: LodBand;
  readonly tileSize: number;
  readonly worldTilesX: number;
  readonly worldTilesY: number;
  readonly tiles: number[];
  readonly biomes: number[];
  readonly streamed: { chunkTiles: number; chunksX: number; chunksY: number; f: number; cw: number; ch: number; cells: Uint8Array<ArrayBufferLike>; cellSeen: Uint8Array<ArrayBufferLike>; } | null;
  readonly chunkLoaded: Uint8Array<ArrayBuffer>;
  readonly forgeBusy: Set<number>;
  readonly farmStages: Map<number, number>;
  readonly buildingLevels: Map<number, number>;
  readonly constructionSites: Map<number, SiteView>;
  readonly damagedBuildings: Map<number, number>;
  readonly gateFlags: Map<number, number>;
  readonly siteOwners: Map<number, number>;
  readonly fortMarkers: SiteSnapshot[];
  // Q3.0e: the welcome's water summary (flow directions, white water), null on worlds without one.
  readonly water: WaterSummary | null;
}

export function createTileSprites(game: TileSpritesContext) {
  const {
    app, loadedTextures, optionalTextures, TILE_TEXTURES, TILE_ALT_TEXTURES, TILE_MIN_RENDER_HEIGHT,
    IRON_ORE_VARIANTS, GRASS_FLOOR_VARIANTS, HILLS_FLOOR_TEXTURE, GATE_OPEN_TEXTURE, STRUCTURE_TEXTURES,
    WALL_PIECE_TEXTURES, MOAT_PIECE_TEXTURES, SWAMP_FLOOR_TEXTURE, NATURE_DECOR_TEXTURES, FARM_STAGE_TEXTURES,
    TILE_LEVEL_TEXTURES, TILE_LEVEL_MIN_HEIGHT, TILE_ANIM_TEXTURES, roadTexture, BLACKSMITH_FORGE_TEXTURES,
    worldLayer, chunkOfTile, floorSpriteLayer, floorSprites, decorSpriteLayer, decorSprites, tileSpriteLayer,
    tileSprites, scenery, animatedTiles, tileAnimTexture, townArtStyles,
  } = game;



  // Multi-tile footprints (shared FOOTPRINT_BY_TILE): derived from the tiles alone. The anchor (top-left)
  // draws the art across the block; BuildingPart tiles draw nothing and stand for their anchor in clicks.
  function footTile(x: number, y: number): number {
    return x < 0 || y < 0 || x >= game.worldTilesX || y >= game.worldTilesY ? -1 : (game.tiles[y * game.worldTilesX + x] ?? TileType.Empty);
  }
  function footSize(x: number, y: number): Footprint | null {
    const t = footTile(x, y);
    const target = t === TileType.ConstructionSite ? game.constructionSites.get(y * game.worldTilesX + x)?.target : t;
    return target === undefined ? null : (FOOTPRINT_BY_TILE[target as TileType] ?? null);
  }
  function placedFootprintClient(x: number, y: number): Footprint {
    return placedFootprintAt(footTile, footSize, x, y);
  }
  // A part tile's anchor (any other tile is its own).
  function anchorOfClient(x: number, y: number): { x: number; y: number } {
    if(isFortPart(footTile(x,y)))return fortAnchor(footTile,x,y);
    if (footTile(x, y) !== TileType.BuildingPart) return { x, y };
    return footprintAnchorOf(footTile, footSize, x, y) ?? { x, y };
  }

  // Single source of truth for tileSpriteLayer: shows `tile`'s art at (tx, ty), or clears the
  // slot back to bare floor if it has none (Empty, anything unmapped). A construction site draws the
  // building it will become, faded; leveled buildings and farms pick their tier / stage art.
  // The faction of the fort / settlement that owns this tile (or whose keep stands on it), if known.
  function siteFactionAt(index: number, tx: number, ty: number): SiteFaction | undefined {
    const num = game.siteOwners.get(index);
    return game.fortMarkers.find((f) => (num !== undefined && f.num === num) || (f.keepX === tx && f.keepY === ty))?.faction;
  }
  // Batch 2 per-faction fort art (SITE_KEEP_RUIN_ART etc.), or undefined for the usual tile art.
  function siteVariantTexture(index: number, tx: number, ty: number, tile: number): Texture | undefined {
    const hash = tx * 7 + ty * 13;
    if (tile === TileType.RuinedKeep || tile === TileType.Tent || tile === TileType.Rubble) {
      const faction = siteFactionAt(index, tx, ty);
      const name =
        tile === TileType.RuinedKeep
          ? SITE_KEEP_RUIN_ART[faction ?? "bandit"]
          : tile === TileType.Tent
            ? SITE_TENT_ART[faction ?? "bandit"][hash % 2]
            : SITE_RUBBLE_ART[faction === "human" || faction === undefined ? "stone" : "wood"][hash % 3];
      return optionalTextures[artUrl(name)];
    }
    return undefined;
  }
  // Stardew phase 5b: season tints (ground layers: their container tint; trees: per sprite in setTileSprite).
  const SEASON_TREE_TILES = new Set<number>([TileType.Tree, TileType.FruitTree, TileType.FruitTreePicked]);
  let seasonTreeTint = 0xffffff;
  let shownSeason = -1, seasonsOff = false;
  // The fruit trees standing in the Orchard zones (zones.ts), by tile index: sorted with the people and buildings round them.
  const orchardTrees = new Map<number, Sprite>();
  function setOrchardTrees(indices: number[]) {
    const keep = new Set(indices);
    for (const [index, sprite] of orchardTrees) if (!keep.has(index)) { scenery.remove("o:" + index); sprite.destroy(); orchardTrees.delete(index); }
    for (const index of keep) {
      const tx = index % game.worldTilesX, ty = Math.floor(index / game.worldTilesX);
      const texture = optionalTextures[orchardTreeUrl(shownSeason, ty, seasonsOff)];
      const old = orchardTrees.get(index);
      if (!texture || old?.texture === texture) continue;
      const sprite = old ?? new Sprite();
      sprite.texture = texture;
      const box = opaqueBox(texture);
      sprite.anchor.set((box.x + box.w / 2) / texture.width, (box.y + box.h) / texture.height);
      sprite.scale.set(game.tileSize * 1.35 / box.w);
      sprite.position.set((tx + 0.5) * game.tileSize, (ty + 0.95) * game.tileSize);
      sprite.zIndex = staticDepth(index, game.worldTilesX);
      orchardTrees.set(index, sprite);
      showOrchardTree(tx, ty);
      scenery.track("o:" + index, sprite, tileSpriteLayer, true);
    }
  }
  // Something was built on (or cleared from) a tree's tile.
  function showOrchardTree(tx: number, ty: number) {
    const sprite = orchardTrees.get(ty * game.worldTilesX + tx);
    if (sprite) sprite.visible = tileAt(tx, ty) === TileType.Empty;
  }
  const mulTint = (a: number, b: number) =>
    (Math.round((((a >> 16) & 255) * ((b >> 16) & 255)) / 255) << 16) |
    (Math.round((((a >> 8) & 255) * ((b >> 8) & 255)) / 255) << 8) |
    Math.round(((a & 255) * (b & 255)) / 255);
  function applySeason(season: number, off = false) {
    if (season === shownSeason && off === seasonsOff) return;
    shownSeason = season;
    seasonsOff = off;
    setOrchardTrees([...orchardTrees.keys()]);
    const name = SEASONS[season] ?? "summer";
    floorSpriteLayer.tint = 0xffffff;
    decorSpriteLayer.tint = 0xffffff;
    seasonTreeTint = SEASON_TREE_TINT[name];
    for (const index of tileSprites.keys()) {
      const t = game.tiles[index];
      if (SEASON_TREE_TILES.has(t)) setTileSprite(index % game.worldTilesX, Math.floor(index / game.worldTilesX), t);
    }
  }
  const playerHomeDesigns=new Map<number,string>();
  // Animal paddocks: what a fence piece / fence gate lines up with.
  const fenceJoins=(t:number)=>t===TileType.PropFence||t===TileType.FenceGate||wallConnects(t);
  function fortArtFor(x:number,y:number,t:number):Texture|undefined {
    if(isFortPart(t))return;
    let name:string|undefined;
    if(t===TileType.Rampart){const mask=connectionMask(tileAt,x,y,wallConnects);name=`rampart_${String(mask).padStart(2,"0")}`;}
    else if(t===TileType.WallLadder)name=tileAt(x-1,y)===TileType.Rampart||tileAt(x+1,y)===TileType.Rampart?"ladder_h":"ladder_v";
    // Animal paddocks: a fence runs east-west unless its only fence / gate / wall neighbours are north or south.
    else if(t===TileType.PropFence)name=fenceJoins(tileAt(x-1,y))||fenceJoins(tileAt(x+1,y))||!(fenceJoins(tileAt(x,y-1))||fenceJoins(tileAt(x,y+1)))?"fence_h":"fence_v";
    else if(isLargeGate(t)||isWideBridge(t)){const horizontal=t===TileType.LargeGateH||t===TileType.WideBridgeH;const open=((game.gateFlags.get(y*game.worldTilesX+x)??0)&(GATE_FLAG_OPEN|GATE_FLAG_OVERRUN))!==0;name=`${isLargeGate(t)?'gate':'bridge'}_${horizontal?'h':'v'}_${open?'open':'closed'}`;}
    if(name&&isWideBridge(t)){const horizontal=t===TileType.WideBridgeH,open=((game.gateFlags.get(y*game.worldTilesX+x)??0)&(GATE_FLAG_OPEN|GATE_FLAG_OVERRUN))!==0;return optionalTextures[`/sprites/bridges-complete/${horizontal?'h':'v'}-${open?'lowered':'raised'}.png`]??optionalTextures[`/sprites/fortifications/${name}.png`];}
    return name?optionalTextures[`/sprites/fortifications/${name}.png`]:undefined;
  }
  function setTileSprite(tx:number,ty:number,tile:number){
    fitTileSprite(tx,ty,tile);fitShore(tx,ty,tile);const index=ty*game.worldTilesX+tx,sprite=tileSprites.get(index);
    if(!sprite){scenery.remove('t:'+index);return;}
    sprite.zIndex=staticDepth(sprite.zIndex,game.worldTilesX);
    scenery.track('t:'+index,sprite,tileSpriteLayer,sprite.zIndex>=0);
  }
  // A bridge tile that is no crossing: the road's approach hugging the bank, a short run at right angles that ends at
  // the side of a longer span. It is drawn as road, not as a bridge piece hanging off the span.
  function bridgeStub(tx: number, ty: number): boolean {
    const piece = bridgePieceAt(tileAt, tx, ty), [dx, dy] = piece.axis === "h" ? [1, 0] : [0, 1];
    for (const sign of [-1, 1]) {
      let x = tx + dx * sign, y = ty + dy * sign;
      for (let n = 0; n < 16 && isBridgeTile(tileAt(x, y)) && bridgePieceAt(tileAt, x, y).axis === piece.axis; n++) { x += dx * sign; y += dy * sign; }
      if (isBridgeTile(tileAt(x, y))) { const end = bridgePieceAt(tileAt, x, y); if (end.axis !== piece.axis && end.span > piece.span) return true; }
    }
    return false;
  }
  function fitTileSprite(tx: number, ty: number, tile: number) {
    const index = ty * game.worldTilesX + tx;
    if (isBridgeTile(tile) && bridgeStub(tx, ty)) tile = TileType.Road;
    const site = tile === TileType.ConstructionSite ? game.constructionSites.get(index) : undefined;
    // Rebuilding a razed fort keep (rebuildKeep: a Town Center site on the keep tile) shows the scaffold.
    const scaffold =
      site && site.target === TileType.TownCenter && game.fortMarkers.some((f) => f.keepX === tx && f.keepY === ty)
        ? optionalTextures[artUrl(KEEP_SCAFFOLD_ART)]
        : undefined;
    const siteArt = scaffold ?? (site ? undefined : siteVariantTexture(index, tx, ty, tile));
    const artTile = site ? site.target : tile;
    const level = site ? 1 : (game.buildingLevels.get(index) ?? 1);
    const stage = game.farmStages.get(index);
    // An Orchard tile alone is a fruit tree in a town's rows (or an old save); the 2x2 one is the Orchard Lodge, a house.
    const orchardTree = artTile === TileType.Orchard && placedFootprintClient(tx, ty).w === 1;
    const stageTexture = !site && stage !== undefined && (artTile !== TileType.Orchard || orchardTree) ? FARM_STAGE_TEXTURES.get(tile)?.get(stage) : undefined;
    const levelTexture = orchardTree ? optionalTextures[artUrl("orchard")] : TILE_LEVEL_TEXTURES.get(artTile)?.[level - 1];
    const forging =
      tile === TileType.Blacksmith && BLACKSMITH_FORGE_TEXTURES !== undefined && game.forgeBusy.has(index) && (level === 1 || !levelTexture) && (game.damagedBuildings.get(index) ?? 1000) >= 750;
    const gateOpen = (tile === TileType.Gate || tile === TileType.FenceGate) && ((game.gateFlags.get(index) ?? 0) & (GATE_FLAG_OPEN | GATE_FLAG_OVERRUN)) !== 0;
    const wallArt = wallArtFor(tx, ty, artTile, !!site);
    const moatArt = moatArtFor(tx, ty, artTile, !!site);
    const structArt = structureArtFor(tx, ty, artTile, !!site);
    const autumnDamage = autumnBuildingDamage(artTile, level, game.damagedBuildings.get(index) ?? 1000, !!site, index);
    const homeStyle=playerHomeDesigns.get(index)??([TileType.House,TileType.BigHouse,TileType.HouseLevel2].includes(artTile)?['cottage','farmhouse','townhouse','hill-burrow'][(tx*7+ty*11)%4]:undefined);
    const townStyle=townArtStyles.get(game.siteOwners.get(index)??0);
    const townHome=townStyle&&[TileType.House,TileType.BigHouse,TileType.HouseLevel2].includes(artTile)&&!site&&(game.damagedBuildings.get(index)??1000)>=750?optionalTextures[`/sprites/towns-v2/${townStyle}-${Math.abs(tx*7+ty*11)%4}.png`]:undefined;
    const homeTexture=townHome??(homeStyle&&!site&&(game.damagedBuildings.get(index)??1000)>=750?optionalTextures[`/sprites/player-bases/${homeStyle}.png`]:undefined);
    const fortTexture=fortArtFor(tx,ty,artTile);
    const civicName=artTile===TileType.Blacksmith?'blacksmith-v3':artTile===TileType.CharcoalBurner?'charcoal-v3':artTile===TileType.TownQuestBoard?'quest-board':undefined;
    const industryUrl=townIndustryUrl(artTile,townStyle);
    const civicTexture=!site?((industryUrl?optionalTextures[industryUrl]:undefined)??(civicName?optionalTextures[`/sprites/towns-v2/${civicName}.png`]:undefined)):undefined;
    const scenery=LANDMARK_ART[artTile as TileType];
    const landmarkName=artTile===TileType.CaveEntrance?'cave-entrance':(artTile===TileType.RuinEntrance||artTile===TileType.RuinSideEntrance)?'ruin-entrance':artTile===TileType.CaveRock?((tx+ty)%2?'rock-block':'rock-ridge'):undefined;
    const landmarkTexture=scenery?optionalTextures[scenery.url]:landmarkName?optionalTextures[`/sprites/regions-v3/${landmarkName}.png`]:undefined;
    const natureName=artTile===TileType.CampEntrance?'tent':artTile===TileType.Tree?treeSpeciesAt(tx,ty,game.biomes[index]===Biome.Swamp):artTile===TileType.MarshGround?'marsh':artTile===TileType.MarshReeds?'reeds':artTile===TileType.PrisonCage?'cage':artTile===TileType.Tent?'tent':isBridgeTile(artTile)?riverBridgeDeck(tx,ty):undefined;
    let natureTexture=landmarkTexture??(!site&&natureName?optionalTextures[`/sprites/regions-v2/${natureName}.png`]:undefined);
    if(artTile===TileType.MarshGround&&natureTexture){let open=0;for(let b=0;b<8;b++)if(tileAt(tx+NEIGHBOURS[b][0],ty+NEIGHBOURS[b][1])!==TileType.MarshGround)open|=1<<b;natureTexture=waterArt().soften(natureTexture,open);}
    // Q3.0g: wooden (RiverBridge), stone, and a long stone span (BRIDGE_LONG_SPAN+) with a pier every third tile.
    if(isBridgeTile(artTile)){const piece=bridgePieceAt(tileAt,tx,ty),kind=artTile===TileType.StoneBridge?(piece.span>=BRIDGE_LONG_SPAN?'long-':'stone-'):'',part=piece.bank?'bank':kind==='long-'&&piece.at%3===0?'pier':'middle',deck=optionalTextures[`/sprites/bridges-complete/${kind}${piece.axis}-${part}.png`]??optionalTextures[`/sprites/bridges-complete/${piece.axis}-${piece.bank?'bank':'middle'}.png`]??natureTexture;if(deck)natureTexture=riverBridgeTexture(deck,app.renderer,piece.flipX,piece.flipY);}
    const texture = tile === TileType.BuildingPart || isFortPart(tile)
      ? undefined
      : natureTexture ? natureTexture
      : civicTexture ? civicTexture
      : homeTexture ? homeTexture
      : fortTexture ? fortTexture
      : structArt
      ? structArt.texture
      : moatArt
      ? moatArt
      : wallArt
      ? wallArt
      : autumnDamage
      ? autumnDamage
      : gateOpen
      ? GATE_OPEN_TEXTURE
      : tile === TileType.ConstructionSite && !site
        ? TILE_TEXTURES.get(TileType.Wall) // until the snapshot names the target
        : tile === TileType.IronOre
          ? IRON_ORE_VARIANTS[(tx * 7 + ty * 13) % IRON_ORE_VARIANTS.length]
          : forging
            ? tileAnimTexture(index, tile, performance.now())
            : (siteArt ??
            stageTexture ??
            levelTexture ??
            (TILE_ALT_TEXTURES.has(tile) && (tx * 7 + ty * 13) % 2 === 1
              ? TILE_ALT_TEXTURES.get(tile)
              : (tileAnimTexture(index, tile, performance.now()) ?? TILE_TEXTURES.get(artTile))));
    if (TILE_ANIM_TEXTURES.has(tile) || forging) animatedTiles.set(index, tile);
    else animatedTiles.delete(index);
    let sprite = tileSprites.get(index);
    if (!texture) {
      if (sprite) {
        sprite.destroy();
        tileSprites.delete(index);
      }
      return;
    }
    if (sprite) {
      sprite.texture = texture;
    } else {
      sprite = new Sprite(texture);
      tileSpriteLayer.addChild(sprite);
      tileSprites.set(index, sprite);
    }
    sprite.rotation = 0;
    sprite.alpha = tile === TileType.ConstructionSite && !scaffold && !moatArt ? CONSTRUCTION_ALPHA : 1;
    sprite.tint = 0xffffff;

    if([TileType.Keep,TileType.SiteKeep,TileType.RuinedKeep,TileType.KnightPost,TileType.CastleLevel2,TileType.CastleLevel3].includes(artTile)){
      const fp=placedFootprintClient(tx,ty),box=opaqueBox(texture);
      const width=game.tileSize*(fp.w>=5?4.5:fp.w===3?3:1.9);
      sprite.anchor.set((box.x+box.w/2)/texture.width,(box.y+box.h)/texture.height);
      sprite.scale.set(width/box.w);sprite.rotation=0;
      sprite.position.set((tx+fp.w/2)*game.tileSize,(ty+fp.h)*game.tileSize);
      sprite.zIndex=(ty+fp.h-1)*game.worldTilesX+tx+fp.w-1;return;
    }
    if(natureTexture){
      if(artTile===TileType.MarshGround||isBridgeTile(artTile)){sprite.anchor.set(0,0);sprite.scale.set(game.tileSize/natureTexture.width,game.tileSize/natureTexture.height);sprite.position.set(tx*game.tileSize,ty*game.tileSize);
      // Q4c.6: boats (game/boats.ts, at -0.5) pass under a bridge.
      sprite.zIndex=isBridgeTile(artTile)?-0.25:-1;return;}
      const box=opaqueBox(natureTexture),width=game.tileSize*(scenery?scenery.w:landmarkName?2.5:artTile===TileType.Tree?1.4:artTile===TileType.MarshReeds?.75:artTile===TileType.PrisonCage?1.8:1.85),scale=Math.min(width/box.w,game.tileSize*(scenery?scenery.h:landmarkName?3:artTile===TileType.Tree?2:1.85)/box.h)*(artTile===TileType.Tree?treeAt(tx,ty).scale:1);
      sprite.anchor.set((box.x+box.w/2)/natureTexture.width,(box.y+box.h)/natureTexture.height);sprite.scale.set(scale);sprite.position.set((tx+.5)*game.tileSize,(ty+1)*game.tileSize);sprite.zIndex=index;return;
    }
    if(civicTexture){const box=opaqueBox(civicTexture),width=game.tileSize*(industryUrl?([TileType.Bloomery,TileType.BuildersGuild].includes(artTile)?1.55:townStyle==='hearthmoor'?2:2.35):artTile===TileType.Blacksmith?2.35:artTile===TileType.CharcoalBurner?1.25:1);sprite.anchor.set((box.x+box.w/2)/civicTexture.width,(box.y+box.h)/civicTexture.height);sprite.scale.set(Math.min(width/box.w,game.tileSize*2.7/box.h));sprite.position.set((tx+.5)*game.tileSize,(ty+1)*game.tileSize);sprite.zIndex=index;return;}
    if(townHome){const box=opaqueBox(townHome),width=game.tileSize*(townStyle==='hearthmoor'?2:2.35);sprite.anchor.set((box.x+box.w/2)/townHome.width,(box.y+box.h)/townHome.height);sprite.scale.set(Math.min(width/box.w,game.tileSize*2.7/box.h));sprite.position.set((tx+.5)*game.tileSize,(ty+1)*game.tileSize);sprite.zIndex=index;return;}
    if(homeTexture){sprite.anchor.set(.5,1);sprite.scale.set(game.tileSize*2/homeTexture.width);sprite.position.set((tx+.5)*game.tileSize,(ty+1)*game.tileSize);sprite.zIndex=index;return;}
    if(fortTexture){
      const p=fortPartner(artTile),w=p?.dx===1?2:1,h=p?.dy===1?2:1;
      sprite.anchor.set(.5,1);sprite.rotation=0;sprite.scale.set(game.tileSize/64);
      if(artTile===TileType.Rampart)sprite.height=game.tileSize*1.5;
      sprite.position.set((tx+w/2)*game.tileSize,(ty+h)*game.tileSize);sprite.zIndex=(ty+h-1)*game.worldTilesX+tx+w-1;
      sprite.tint=0xffffff;
      return;
    }
    if (structArt) {
      sprite.zIndex = index;
      // Gap closure G1: a 2-tile furniture piece: its art stretched over both tiles (turned when the piece is turned),
      // sorted with its bottom-right tile.
      const piece = FURNITURE_FOOTPRINT[artTile as TileType] ? furniturePieceAt(tileAt, tx, ty) : null;
      if (piece && piece.w * piece.h > 1) {
        const def = FURNITURE_FOOTPRINT[artTile as TileType]!;
        const turned = (piece.w > piece.h) !== (def.w > def.h);
        const tex = structArt.texture;
        if(artTile===TileType.Bed||artTile===TileType.Wardrobe){const box=opaqueBox(tex),k=Math.min(piece.w*game.tileSize/box.w,piece.h*game.tileSize/box.h)*.92;sprite.anchor.set((box.x+box.w/2)/tex.width,(box.y+box.h/2)/tex.height);sprite.rotation=0;sprite.scale.set(k);sprite.position.set((tx+piece.w/2)*game.tileSize,(ty+piece.h/2)*game.tileSize);sprite.zIndex=(ty+piece.h-1)*game.worldTilesX+tx;return;}
        sprite.anchor.set(0.5, 0.5);
        sprite.rotation = turned ? Math.PI / 2 : 0;
        const bw = (turned ? piece.h : piece.w) * game.tileSize;
        const bh = (turned ? piece.w : piece.h) * game.tileSize;
        sprite.scale.set(bw / tex.width, bh / tex.height);
        sprite.position.set((tx + piece.w / 2) * game.tileSize, (ty + piece.h / 2) * game.tileSize);
        sprite.zIndex = (ty + piece.h - 1) * game.worldTilesX + tx + piece.w - 1;
        return;
      }
      if (structArt.place === "flat") {
        // Tile-aligned: floors under everything, rugs just over them, stand-in pieces sorted with their row.
        sprite.anchor.set(0, 0);
        sprite.scale.set(game.tileSize / structArt.texture.width);
        sprite.position.set(tx * game.tileSize, ty * game.tileSize);
        if (isFloorTile(artTile)) sprite.zIndex = -1;
        else if (artTile === TileType.Rug) sprite.zIndex = -0.5;
        return;
      }
      // Upright art, bottom-centred like the walls: doors / windows on the wall pieces' scale, furniture at 64 px/tile.
      sprite.anchor.set(0.5, 1);
      sprite.scale.set(game.tileSize / (structArt.place === "wall" ? WALL_ART_PX_PER_TILE : STRUCTURE_ART_PX_PER_TILE));
      sprite.position.set(tx * game.tileSize + game.tileSize / 2, (ty + 1) * game.tileSize - (structArt.place === "upright" ? game.tileSize * 0.06 : 0));
      return;
    }
    if (artTile === TileType.TownCenter && !scaffold) {
      const fit = levelTexture ? TOWN_CENTER_LEVEL_FIT[level - 1] : { widthTiles: TOWN_CENTER_WIDTH_TILES, anchor: TOWN_CENTER_ANCHOR };
      sprite.anchor.set(fit.anchor.x, fit.anchor.y);
      sprite.scale.set((game.tileSize * fit.widthTiles) / texture.width);
      sprite.position.set(tx * game.tileSize + game.tileSize / 2, ty * game.tileSize + game.tileSize / 2);
      sprite.zIndex = index;
      return;
    }
    if (isRoadTile(tile)) {
      // Autotiled ground: centered so it can rotate, flush on its tile, under all other tile art.
      const [roadArt, turns] = roadArtFor(tx, ty, tile);
      sprite.texture = roadArt;
      sprite.anchor.set(0.5);
      sprite.rotation = (turns * Math.PI) / 2;
      sprite.scale.set(game.tileSize / roadArt.width, game.tileSize / roadArt.height);
      sprite.position.set(tx * game.tileSize + game.tileSize / 2, ty * game.tileSize + game.tileSize / 2);
      sprite.zIndex = -1;
      return;
    }
    if(isWaterTile(tile)) {
      sprite.texture=waterArt().surface(waterLookAt(tx,ty,tile),waterDirAt(tx,ty,tile),tx%3+(ty%3)*3);
      sprite.anchor.set(0,0);sprite.scale.set(game.tileSize/64);sprite.position.set(tx*game.tileSize,ty*game.tileSize);sprite.zIndex=-1;return;
    }
    sprite.anchor.set(0.5, 1);
    const fitTile = scaffold ? TileType.RuinedKeep : artTile;
    const fillTile = TILE_SPRITE_FILL_TILE.has(fitTile);
    const naturalScale = fillTile
      ? Math.max(game.tileSize / texture.width, game.tileSize / texture.height)
      : Math.min(
          (game.tileSize * TILE_SPRITE_MAX_WIDTH_TILES) / texture.width,
          (game.tileSize * TILE_SPRITE_MAX_HEIGHT_TILES) / texture.height
        ) * (TILE_SPRITE_SIZE_FACTOR[fitTile as TileType] ?? 1) * (BUILDING_VISUAL_SCALE[fitTile as TileType] ?? 1);
    const minHeight = scaffold ? undefined : levelTexture ? TILE_LEVEL_MIN_HEIGHT.get(`${artTile}:${level}`) : TILE_MIN_RENDER_HEIGHT.get(artTile);
    const scale = wallArt
      ? game.tileSize / WALL_ART_PX_PER_TILE
      : minHeight
        ? Math.max(naturalScale, minHeight / texture.height)
        : naturalScale;
    sprite.scale.set(scale * (artTile === TileType.Tree ? treeAt(tx, ty).scale : 1));
    sprite.position.set(tx * game.tileSize + game.tileSize / 2, (ty + 1) * game.tileSize);
    // Row-major index: lower rows draw in front of the rows above them; x breaks ties. Flush
    // ground-like tiles (water) go under all other tile art.
    sprite.zIndex = fillTile ? -1 : index;
    // A complete multi-tile block: the same art scaled up to span it, bottom-centred on the block and
    // sorted with its bottom-right tile. Legacy 1x1 pastures (no parts) draw as before.
    const fp = placedFootprintClient(tx, ty);
    if (fp.w > 1 || fp.h > 1) {
      sprite.scale.set(scale * Math.min(fp.w, fp.h));
      sprite.position.set(tx * game.tileSize + (fp.w * game.tileSize) / 2, (ty + fp.h) * game.tileSize);
      sprite.zIndex = (ty + fp.h - 1) * game.worldTilesX + tx + fp.w - 1;
    }
  }

  // Modular building phase 1: doors and windows join the wall runs.
  const isWallTile = wallConnects;

  // Modular building: the art for a door / window / floor / bed / furniture piece at (tx, ty), else undefined.
  // Doors and windows run along the wall they sit in (east-west unless walls are only north / south).
  function structureArtFor(tx: number, ty: number, artTile: number, site: boolean): StructureArt | undefined {
    if (isFloorTile(artTile)) return STRUCTURE_TEXTURES.floor(artTile, ((tx * 73856093) ^ (ty * 19349663)) >>> 0);
    if (artTile === TileType.Bed || isFurnitureTile(artTile)) {
      const props:Record<number,string>={[TileType.Bed]:'bed',[TileType.Chair]:'chair',[TileType.Chest]:'chest',[TileType.Table]:'table',[TileType.Hearth]:'hearth',[TileType.Shelf]:'shelf',[TileType.Wardrobe]:'wardrobe'};
      const prop=props[artTile];if(prop){const ds=[[0,-1,'n','s'],[1,0,'e','w'],[0,1,'s','n'],[-1,0,'w','e']] as const;
        const toward=artTile===TileType.Chair?ds.find(([x,y])=>tileAt(tx+x,ty+y)===TileType.Table):undefined;
        const wall=ds.find(([x,y])=>wallConnects(tileAt(tx+x,ty+y)));
        const piece=furniturePieceAt(tileAt,tx,ty);const bedWide=artTile===TileType.Bed&&piece&&piece.w>piece.h;
        const facing=bedWide?(tileAt(tx+piece.w,ty)===TileType.Wall||tileAt(tx+piece.w,ty)===TileType.StoneWall?'e':'w'):toward?.[2]??(artTile===TileType.Bed?(wall?.[2]??'n'):(wall?.[3]??'s'));
        const texture=optionalTextures[`/sprites/interiors-v2/${prop}_${facing}.png`];if(texture)return{texture,place:'upright'};
      }return STRUCTURE_TEXTURES.furniture(artTile);
    }
    if (!isDoorTile(artTile) && !isWindowTile(artTile)) return undefined;
    const horizontal = isWallTile(tileAt(tx - 1, ty)) || isWallTile(tileAt(tx + 1, ty)) || !(isWallTile(tileAt(tx, ty - 1)) || isWallTile(tileAt(tx, ty + 1)));
    const stone = isStoneStructure(artTile);
    if (isWindowTile(artTile)) return STRUCTURE_TEXTURES.window(stone, horizontal);
    const flags = site ? 0 : (game.gateFlags.get(ty * game.worldTilesX + tx) ?? 0);
    return STRUCTURE_TEXTURES.door(stone, horizontal, (flags & (GATE_FLAG_OPEN | GATE_FLAG_OVERRUN)) !== 0);
  }
  const isMoatTile = moatConnects;

  // Moat piece / drawbridge art (SPRITES.md #72-73) for (tx, ty), or undefined for the stand-in. A moat
  // being dug shows the dig site; a drawbridge is lowered while its gate is open (or overrun).
  function moatArtFor(tx: number, ty: number, artTile: number, site: boolean): Texture | undefined {
    if (!isMoatTile(artTile)) return undefined;
    if (site) return artTile === TileType.Moat ? optionalTextures[MOAT_DIGGING_URL] : undefined;
    const n = tileAt(tx, ty - 1);
    const e = tileAt(tx + 1, ty);
    const s = tileAt(tx, ty + 1);
    const w = tileAt(tx - 1, ty);
    if (artTile === TileType.Moat) {
      return MOAT_PIECE_TEXTURES?.[(isMoatTile(n) ? 1 : 0) | (isMoatTile(e) ? 2 : 0) | (isMoatTile(s) ? 4 : 0) | (isMoatTile(w) ? 8 : 0)];
    }
    const index = ty * game.worldTilesX + tx;
    const orient = isMoatTile(n) || isMoatTile(s) ? "H" : "V";
    const flags = game.gateFlags.get(index) ?? 0;
    const damaged = (game.damagedBuildings.get(index) ?? 1000) < WALL_DAMAGED_PERMILLE;
    const state: DrawbridgeArtState = flags & (GATE_FLAG_OPEN | GATE_FLAG_OVERRUN) ? "Lowered" : damaged ? "Damaged" : "Raised";
    return optionalTextures[`/sprites/bridges-complete/${orient.toLowerCase()}-${state==='Lowered'?'lowered':'raised'}.png`]??optionalTextures[drawbridgeArtUrl(orient, state)];
  }

  // Connector piece / oriented gate art (SPRITES.md #59-62) for a wall or gate at (tx, ty), or
  // undefined to use the single-sprite fallback. Sites draw undamaged.
  function wallArtFor(tx: number, ty: number, artTile: number, site: boolean): Texture | undefined {
    if ((!isWallTile(artTile) && artTile !== TileType.FenceGate) || isDoorTile(artTile) || isWindowTile(artTile)) return undefined;
    const index = ty * game.worldTilesX + tx;
    const damaged = !site && (game.damagedBuildings.get(index) ?? 1000) < WALL_DAMAGED_PERMILLE;
    const n = tileAt(tx, ty - 1);
    const e = tileAt(tx + 1, ty);
    const s = tileAt(tx, ty + 1);
    const w = tileAt(tx - 1, ty);
    if (artTile === TileType.Gate || artTile === TileType.FenceGate) {
      // E/W walls make a horizontal gate, N/S (only) a vertical one; stone when stone walls outnumber wood. Animal
      // paddocks: a fence gate lines up with fences too (always wood).
      const joins = artTile === TileType.FenceGate ? fenceJoins : isWallTile;
      const orient = joins(e) || joins(w) ? "H" : joins(n) || joins(s) ? "V" : "H";
      const around = [n, e, s, w];
      const stone = artTile === TileType.Gate && around.filter((t) => t === TileType.StoneWall).length > around.filter((t) => t === TileType.Wall).length;
      const flags = site ? 0 : (game.gateFlags.get(index) ?? 0);
      const state: GateArtState =
        flags & GATE_FLAG_OVERRUN ? "Overrun" : flags & GATE_FLAG_OPEN ? "Open" : damaged ? "Damaged" : "Closed";
      return optionalTextures[gateArtUrl(stone ? "Stone" : "Wood", orient, state)];
    }
    const wood = artTile === TileType.Wall;
    const pieces =
      (damaged ? WALL_PIECE_TEXTURES.get(wood ? "woodWallDmg" : "stoneWallDmg") : undefined) ??
      WALL_PIECE_TEXTURES.get(wood ? "woodWall" : "stoneWall");
    if (!pieces) return undefined;
    const joins = wallConnects;
    return pieces[(joins(n) ? 1 : 0) | (joins(e) ? 2 : 0) | (joins(s) ? 4 : 0) | (joins(w) ? 8 : 0)];
  }

  // A bridge deck runs along the axis with more road / bridge neighbours (two parallel bridges across a pond stay
  // north-south); a tie keeps the old rule: east-west when a road joins from either side.
  function riverBridgeDeck(tx: number, ty: number): 'bridge-h' | 'bridge-v' {
    const lr = +isRoadAt(tx - 1, ty) + +isRoadAt(tx + 1, ty), ud = +isRoadAt(tx, ty - 1) + +isRoadAt(tx, ty + 1);
    return lr > 0 && lr >= ud ? 'bridge-h' : 'bridge-v';
  }
  function isRoadAt(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= game.worldTilesX || ty >= game.worldTilesY) return false;
    const t=game.tiles[ty * game.worldTilesX + tx] as TileType;
    return isRoadTile(t)||t===TileType.Gate||t===TileType.Drawbridge||t===TileType.FenceGate;
  }

  // [texture, clockwise quarter turns] for the road at (tx, ty) from its orthogonal road neighbours.
  function roadArtFor(tx: number, ty: number, tile: number): [Texture, number] {
    const mask =
      (isRoadAt(tx, ty - 1) ? 1 : 0) | (isRoadAt(tx + 1, ty) ? 2 : 0) | (isRoadAt(tx, ty + 1) ? 4 : 0) | (isRoadAt(tx - 1, ty) ? 8 : 0);
    const style=townArtStyles.get(game.siteOwners.get(ty*game.worldTilesX+tx)??0);
    const material=tile===TileType.CobbleRoad?(style==='riverwatch'?'setts':'cobble'):(style==='ironhold'?'gravel':'earth');
    const surface=optionalTextures[`/sprites/towns-v2/road-${material}.png`];
    if(surface)return [naturalRoad(mask,tile===TileType.CobbleRoad?24:19,surface,app.renderer,(Math.floor(tx/5)+Math.floor(ty/5))%3),0];
    if(tile === TileType.Road) return [naturalRoad(mask),0];
    const autumnRoad = autumnFrame("terrain-connections", (tile === TileType.CobbleRoad ? 2 : 0) + Math.floor(mask / 8), mask % 8);
    if (autumnRoad) return [autumnRoad, 0];
    if (tile === TileType.CobbleRoad) {
      if (mask === 5 || mask === 1 || mask === 4) return [roadTexture(COBBLE_STRAIGHT), 0];
      if (mask === 10 || mask === 2 || mask === 8) return [roadTexture(COBBLE_STRAIGHT), 1];
      return [roadTexture(COBBLE_FILL), 0];
    }
    const [name, turns] = ROAD_AUTOTILE[mask];
    return [roadTexture(name), turns];
  }

  // Pixels from a Town Center's tile center up to the top of its art (for its HP bar).
  function townCenterArtAbove(level: number): number {
    const levelTexture = TILE_LEVEL_TEXTURES.get(TileType.TownCenter)?.[level - 1];
    const texture = levelTexture ?? TILE_TEXTURES.get(TileType.TownCenter)!;
    const fit = levelTexture ? TOWN_CENTER_LEVEL_FIT[level - 1] : { widthTiles: TOWN_CENTER_WIDTH_TILES, anchor: TOWN_CENTER_ANCHOR };
    return ((game.tileSize * fit.widthTiles) / texture.width) * texture.height * fit.anchor.y;
  }

  // ---- Q3.0e water: surface look, current and shores (waterArt.ts) ----
  let art: WaterArt | undefined;
  function waterArt(): WaterArt {
    if (!art) {
      art = createWaterArt(app.renderer, { water: TILE_TEXTURES.get(TileType.Water)!, sand: loadedTextures["/sprites/sandFloor.png"], dirt: loadedTextures["/sprites/dirtFloor.png"], reeds: optionalTextures["/sprites/regions-v2/reeds.png"] });
      const a = art;
      app.ticker.add(() => a.tick(performance.now()));
    }
    art.setCoast(game.water?.coast);
    return art;
  }
  function waterLookAt(tx: number, ty: number, tile: number): number {
    if (tile === TileType.SeaWater) return WaterLook.Sea;
    if (tile === TileType.LakeWater) return WaterLook.Lake;
    const w = game.water, flowing = !!w && waterDirAt(tx, ty, tile) > 0;
    if (flowing && waterFastAt(w!, tx + .5, ty + .5)) return WaterLook.Rough;
    return tile === TileType.DeepWater ? WaterLook.Deep : flowing ? WaterLook.River : WaterLook.Lake;
  }
  function waterDirAt(tx: number, ty: number, tile: number): number {
    if (!game.water || (tile !== TileType.Water && tile !== TileType.DeepWater)) return 0;
    const [dx, dy] = waterFlowAt(game.water, tx + .5, ty + .5);
    return waterArt().flowIndex(dx, dy);
  }
  // Water-side shore: off the map edge counts as water. A chunk still streaming in reads as land until it arrives;
  // its arrival re-fits the tiles along its edge.
  const wetAt = (x: number, y: number) => {
    const t = tileAt(x, y);
    return t < 0 || isWaterTile(t) || isBridgeTile(t) || t === TileType.Drawbridge || t === TileType.Moat;
  };
  const shoreSprites = new Map<number, Sprite>();
  // The water under a bridge deck: the same animated surface as the nearest water beside the span (its flow and
  // grade, found across the span then along it), so no box shows around the deck.
  const bridgeWater = new Map<number, Sprite>();
  function fitBridgeWater(tx: number, ty: number, tile: number) {
    const index = ty * game.worldTilesX + tx;
    let sprite = bridgeWater.get(index);
    if (!isBridgeTile(tile) || bridgeStub(tx, ty) || bridgePieceAt(tileAt, tx, ty).bank) {
      if (sprite) { scenery.remove("w:" + index); sprite.destroy(); bridgeWater.delete(index); }
      return;
    }
    const horizontal = bridgePieceAt(tileAt, tx, ty).axis === "h";
    let wx = tx, wy = ty, wt = -1;
    for (let r = 1; r <= 12 && wt < 0; r++) for (const [dx, dy] of horizontal ? [[0, r], [0, -r], [r, 0], [-r, 0]] : [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const t = tileAt(tx + dx, ty + dy);
      if (isWaterTile(t)) { wx = tx + dx; wy = ty + dy; wt = t; break; }
    }
    const texture = wt < 0 ? waterArt().surface(WaterLook.Lake, 0, 0) : waterArt().surface(waterLookAt(wx, wy, wt), waterDirAt(wx, wy, wt), tx % 3 + (ty % 3) * 3);
    if (!sprite) { sprite = new Sprite(texture); bridgeWater.set(index, sprite); }
    sprite.texture = texture;
    sprite.scale.set(game.tileSize / 64);
    sprite.position.set(tx * game.tileSize, ty * game.tileSize);
    sprite.zIndex = -1.5;
    scenery.track("w:" + index, sprite, tileSpriteLayer, false);
  }
  function fitShore(tx: number, ty: number, tile: number) {
    fitBridgeWater(tx, ty, tile);
    const index = ty * game.worldTilesX + tx;
    let mask = 0;
    if (isWaterTile(tile)) for (let b = 0; b < 8; b++) if (!wetAt(tx + NEIGHBOURS[b][0], ty + NEIGHBOURS[b][1])) mask |= 1 << b;
    const style = tile === TileType.SeaWater ? ShoreStyle.Sand : tile === TileType.LakeWater || game.biomes[index] === Biome.Swamp ? ShoreStyle.Reeds : ShoreStyle.Mud;
    const texture = mask ? waterArt().shore(style, mask, tileHash01(tx, ty, 5) < .5 ? 0 : 1) : undefined;
    let sprite = shoreSprites.get(index);
    if (!texture) {
      if (sprite) { scenery.remove("s:" + index); sprite.destroy(); shoreSprites.delete(index); }
      return;
    }
    if (!sprite) { sprite = new Sprite(texture); shoreSprites.set(index, sprite); }
    sprite.texture = texture;
    sprite.scale.set(game.tileSize / 64);
    sprite.position.set(tx * game.tileSize, ty * game.tileSize);
    sprite.zIndex = -0.9;
    scenery.track("s:" + index, sprite, tileSpriteLayer, false);
  }
  // Land-side bank for a floor tile (baked into its floor chunk): ground spilling from the water's edge.
  function bankTextureAt(x: number, y: number): Texture | undefined {
    const index = y * game.worldTilesX + x;
    if (isWaterTile(game.tiles[index])) return undefined;
    let mask = 0, sea = false, lake = false;
    for (let b = 0; b < 8; b++) {
      const t = tileAt(x + NEIGHBOURS[b][0], y + NEIGHBOURS[b][1]);
      if (!isWaterTile(t)) continue;
      mask |= 1 << b; sea ||= t === TileType.SeaWater; lake ||= t === TileType.LakeWater;
    }
    if (!mask) return undefined;
    const style = sea ? ShoreStyle.Sand : lake || game.biomes[index] === Biome.Swamp ? ShoreStyle.Reeds : ShoreStyle.Mud;
    return waterArt().bank(style, mask, tileHash01(x, y, 6) < .5 ? 0 : 1);
  }
  // A tile turned to / from water: its 8 neighbours re-pick their shore, and the floor around re-bakes its banks.
  function refreshWaterAround(tx: number, ty: number) {
    for (const [dx, dy] of NEIGHBOURS) { const x = tx + dx, y = ty + dy; if (isWaterTile(tileAt(x, y))) setTileSprite(x, y, game.tiles[y * game.worldTilesX + x]); }
    const chunksX = Math.ceil(game.worldTilesX / FLOOR_CHUNK_TILES);
    for (const [dx, dy] of [[0, 0], ...NEIGHBOURS]) {
      const x = tx + dx, y = ty + dy;
      if (x < 0 || y < 0 || x >= game.worldTilesX || y >= game.worldTilesY) continue;
      const key = Math.floor(y / FLOOR_CHUNK_TILES) * chunksX + Math.floor(x / FLOOR_CHUNK_TILES), chunk = floorChunks.get(key);
      if (chunk) { chunk.texture.source.unload(); chunk.destroy({ texture: true, textureSource: true }); floorChunks.delete(key); }
    }
  }

  // Floor never changes per-tile, so this only needs to run on a full map (re)load, not per edit.
  // A 512 map has 262k floor tiles, so sprites are built per 16x16-tile chunk, lazily the first time
  // the camera sees it (updateFloorChunks, every frame), and chunks off screen are hidden.
  const FLOOR_CHUNK_TILES = 16;
  const FLOOR_CHUNK_KEEP = 64;
  const floorChunks = new Map<number, Sprite>();
  function setFloorSprites() {
    for (const s of floorSprites) s.destroy();
    floorSprites.length = 0;
    for (const c of floorChunks.values()){c.texture.source.unload();c.destroy({texture:true,textureSource:true});}
    floorChunks.clear();
  }
  function buildFloorChunk(cx: number, cy: number): Sprite {
    const chunk = new Container();
    const x0 = cx * FLOOR_CHUNK_TILES;
    const y0 = cy * FLOOR_CHUNK_TILES;
    for (let x = x0; x < Math.min(game.worldTilesX, x0 + FLOOR_CHUNK_TILES); x++) {
      for (let y = y0; y < Math.min(game.worldTilesY, y0 + FLOOR_CHUNK_TILES); y++) {
        const biome = game.biomes[y * game.worldTilesX + x] ?? Biome.Plains;
        const texture =
          biome === Biome.Hills
            ? HILLS_FLOOR_TEXTURE
            : biome === Biome.Swamp
            ? SWAMP_FLOOR_TEXTURE
            : GRASS_FLOOR_VARIANTS[(x + y) % GRASS_FLOOR_VARIANTS.length];
        const sprite = new Sprite(texture);
        sprite.anchor.set(0, 0);
        sprite.width = game.tileSize;
        sprite.height = game.tileSize;
        sprite.position.set(x * game.tileSize, y * game.tileSize);
        chunk.addChild(sprite);
        if (biome !== Biome.Swamp) {
          let swamp = 0;
          for (let b = 0; b < 8; b++) { const nx = x + NEIGHBOURS[b][0], ny = y + NEIGHBOURS[b][1]; if (nx >= 0 && ny >= 0 && nx < game.worldTilesX && ny < game.worldTilesY && game.biomes[ny * game.worldTilesX + nx] === Biome.Swamp) swamp |= 1 << b; }
          const edge = waterArt().fringe(SWAMP_FLOOR_TEXTURE, swamp);
          if (edge) { const e = new Sprite(edge); e.width = e.height = game.tileSize; e.position.set(x * game.tileSize, y * game.tileSize); chunk.addChild(e); }
        }
        const bank = bankTextureAt(x, y);
        if (bank) { const b = new Sprite(bank); b.width = b.height = game.tileSize; b.position.set(x * game.tileSize, y * game.tileSize); chunk.addChild(b); }
      }
    }
    // Bake the unchanged 16x16 floor once. Shared atlas textures stay owned by the atlas.
    const texture=app.renderer.generateTexture({target:chunk,resolution:1});
    texture.source.scaleMode='nearest';chunk.destroy({children:true});
    const baked=new Sprite(texture);baked.position.set(x0*game.tileSize,y0*game.tileSize);floorSpriteLayer.addChild(baked);return baked;
  }
  function updateFloorChunks() {
    // Map band: the strategic map sprite replaces the floor (building every chunk of a 512 map would
    // make ~262k sprites).
    floorSpriteLayer.visible = game.strategyBand !== "map";
    if (!floorSpriteLayer.visible) return;
    const span = FLOOR_CHUNK_TILES * game.tileSize;
    const left = Math.floor(-worldLayer.position.x / game.camZoom / span) - 1;
    const right = Math.floor((app.screen.width - worldLayer.position.x) / game.camZoom / span) + 1;
    const top = Math.floor(-worldLayer.position.y / game.camZoom / span) - 1;
    const bottom = Math.floor((app.screen.height - worldLayer.position.y) / game.camZoom / span) + 1;
    const chunksX = Math.ceil(game.worldTilesX / FLOOR_CHUNK_TILES);
    const chunksY = Math.ceil(game.worldTilesY / FLOOR_CHUNK_TILES);
    // Visit the camera's bounded chunk range, not every possible chunk of a 1024-square world.
    for(const [key,chunk]of floorChunks){const cx=key%chunksX,cy=Math.floor(key/chunksX),visible=cx>=left&&cx<=right&&cy>=top&&cy<=bottom;
      chunk.visible=visible;if(!visible&&floorChunks.size>FLOOR_CHUNK_KEEP){chunk.texture.source.unload();chunk.destroy({texture:true,textureSource:true});floorChunks.delete(key);}}
    let built=0;const deadline=performance.now()+2;
    for(let cy=Math.max(0,top);cy<=Math.min(chunksY-1,bottom);cy++)for(let cx=Math.max(0,left);cx<=Math.min(chunksX-1,right);cx++){
      const key=cy*chunksX+cx;if(floorChunks.has(key))continue;
      if(game.streamed&&!game.chunkLoaded[chunkOfTile(cx*FLOOR_CHUNK_TILES,cy*FLOOR_CHUNK_TILES)])continue;
      // Budget new GPU textures while travelling. Prefer the actual viewport before its one-chunk apron.
      const inside=cx>left&&cx<right&&cy>top&&cy<bottom;if(built>=2&&!inside)continue;
      if(built>=4||(built>0&&performance.now()>=deadline))continue;floorChunks.set(key,buildFloorChunk(cx,cy));built++;
    }
  }

  // Like the floor, only rebuilt on a full map (re)load; per-tile edits just toggle visibility
  // (setTileLocal) so a decoration never shows through a building, water, ruin or prop.
  function setDecorSprites() {
    for (const [index,s] of decorSprites){scenery.remove("d:"+index);s.destroy();}
    decorSprites.clear();
    // World streaming phase 4: chunked worlds add decor per arriving chunk (addDecorIn).
    if (!game.streamed) addDecorIn(0, 0, game.worldTilesX, game.worldTilesY);
  }
  function addDecorIn(x0: number, y0: number, w: number, h: number) {
    for (let x = x0; x < x0 + w; x++) {
      for (let y = y0; y < y0 + h; y++) {
        const index = y * game.worldTilesX + x;
        if (decorSprites.has(index)) continue;
        if ((game.biomes[index] ?? Biome.Plains) !== Biome.Plains) continue;
        if (tileHash01(x, y, 1) * NATURE_DECOR_ONE_IN >= 1) continue;
        const variant = NATURE_DECOR_TEXTURES[Math.floor(tileHash01(x, y, 2) * NATURE_DECOR_TEXTURES.length)];
        const sprite = new Sprite(variant.texture);
        sprite.anchor.set(0.5, 1);
        sprite.scale.set(variant.height / variant.texture.height);
        // Small stable offset inside the tile so the scatter doesn't sit on a visible grid.
        const offsetX = (tileHash01(x, y, 3) - 0.5) * game.tileSize * 0.4;
        const offsetY = (tileHash01(x, y, 4) - 0.5) * game.tileSize * 0.3;
        sprite.position.set(x * game.tileSize + game.tileSize / 2 + offsetX, (y + 0.85) * game.tileSize + offsetY);
        sprite.visible = (game.tiles[index] ?? TileType.Empty) === TileType.Empty && !fieldTiles.has(index);
        decorSpriteLayer.addChild(sprite);
        decorSprites.set(index, sprite);scenery.track("d:"+index,sprite,decorSpriteLayer,false);
      }
    }
  }

  // ---- Ambient critters (see WILDLIFE) ----
  // Frogs sit and hop around swamp and water edges; crows perch anywhere and flap off to a new perch. Each critter only ever targets a tile
  // that's Empty right now, so it doesn't stroll into a building that already exists; one ticker
  // moves all of them and one shared clock picks their animation frames.
  const WILDLIFE_TEXTURES = {
    crow: WILDLIFE.crow.frames.map((u) => loadedTextures[u]),
    frog: WILDLIFE.frog.frames.map((u) => loadedTextures[u]),
  };
  const critters: Critter[] = [];
  const tileAt = (tx: number, ty: number) =>
    tx < 0 || ty < 0 || tx >= game.worldTilesX || ty >= game.worldTilesY ? -1 : (game.tiles[ty * game.worldTilesX + tx] ?? TileType.Empty);
  function nearWater(tx: number, ty: number): boolean {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (isWaterTile(tileAt(tx + dx, ty + dy))) return true;
    return false;
  }
  function critterTileOk(kind: CritterKind, tx: number, ty: number): boolean {
    if (tileAt(tx, ty) !== TileType.Empty) return false;
    const biome = game.biomes[ty * game.worldTilesX + tx] ?? Biome.Plains;
    if (kind === "frog") return biome === Biome.Swamp || nearWater(tx, ty);
    return true;
  }

  return {
    setTileSprite, townCenterArtAbove, footTile, footSize, anchorOfClient, applySeason, setOrchardTrees, showOrchardTree, playerHomeDesigns,
    fenceJoins, tileAt, isMoatTile, isRoadAt, FLOOR_CHUNK_TILES, floorChunks, setFloorSprites, updateFloorChunks,
    setDecorSprites, addDecorIn, WILDLIFE_TEXTURES, critters, critterTileOk, refreshWaterAround,
  };
}
