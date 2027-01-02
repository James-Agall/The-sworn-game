// Toolbar: tool buttons, category tabs, tool selection, build requirements and the progression panel; runs
// the toolbar's initial setup at its original position. Split out of main.ts (2026-11-27).
import { perkLine } from "@colony/shared/perks";
import { type GoodKey } from "../economyPanel";
import { setupProgressionPanel } from "../progressionPanel";
import { Sprite } from "pixi.js";
import { STRUCTURE_FURNITURE_ART, iconImg } from "../spriteRegistry";
import { setupZones } from "../zones";
import { setupBlueprints } from "../blueprints";
import { type ModBuilding, modBuildings, modBuildingTile } from "@colony/shared/mods";
import { BLUEPRINT_TOOL } from "@colony/shared/buildingTemplates";
import { BUILD_COSTS, type BuildCost } from "@colony/shared/buildings";
import { ZONE_TOOL_ANIMAL, ZONE_TOOL_ERASE, ZONE_TOOL_HEMP, ZONE_TOOL_HOME, ZONE_TOOL_ORCHARD, ZONE_TOOL_STOCKPILE, ZONE_TOOL_WHEAT, isZoneTool } from "@colony/shared/zones";
import { ROOM_TOOL_STONE, ROOM_TOOL_WOOD } from "@colony/shared/structures";
import { isRoadTile, TileType } from "@colony/shared/protocol";
import { FIRST_TOOLS, inCategory, type ToolCategory, TOOL_CATEGORIES, TOOLS, TOOL_NONE } from "../tools";
import { TILE_SPRITE_FILES, TILE_OPTIONAL_ART } from "../worldVisuals";
import type { ArmyOrderKind } from "@colony/shared/protocol";

// Closure state from main.ts. Plain fields are fixed references (objects mutated in place, functions); the
// readonly / settable ones are live getters (or setters) onto main's `let` variables.
export interface ToolbarContext {
  zonesUi: ReturnType<typeof setupZones>;
  blueprintsUi: ReturnType<typeof setupBlueprints>;
  placementGhost: Sprite;
  configurePlacementGhost: (tool: TileType) => void;
  buildRequirementsEl: HTMLElement;
  sendMessage: (msg: object) => void;
  GOODS_GROUPS: { heading: string; goods: { key: GoodKey; label: string; }[]; }[];
  latestStock: Partial<Record<GoodKey, number>>;
  setGoodCount: (key: string, n: number) => void;
  activeCategory: ToolCategory;
  readonly creativeWorld: boolean;
  currentTool: TileType;
  readonly selectedIds: Set<string>;
  readonly setSelection: (ids: Iterable<string>) => void;
  readonly strategyOrderKey: (e: KeyboardEvent) => ArmyOrderKind | null;
}

export function createToolbar(game: ToolbarContext) {
  const { zonesUi, blueprintsUi, placementGhost, configurePlacementGhost, buildRequirementsEl, sendMessage, GOODS_GROUPS, latestStock, setGoodCount } = game;
  const toolButtonEls = new Map<TileType, HTMLButtonElement>();
  const GOOD_NAME: Record<string, string> = Object.fromEntries(GOODS_GROUPS.flatMap((g) => g.goods.map((x) => [x.key, x.label.toLowerCase()])));
  const categoryTabEls = new Map<ToolCategory, HTMLButtonElement>();
  // Q7.12: the mods' buildings, each a button of its own beside the plain ones; `mod` is the one picked.
  const modButtons = new Map<string, { b: ModBuilding; btn: HTMLButtonElement }>();
  let mod: ModBuilding | undefined;
  function showModBuildings() {
    for (const { btn } of modButtons.values()) btn.remove();
    modButtons.clear();
    mod = undefined;
    for (const b of modBuildings()) {
      const base = modBuildingTile(b), btn = document.createElement("button");
      btn.className = "tool-btn";
      const icon = toolButtonEls.get(base)?.querySelector("img")?.cloneNode() as HTMLImageElement | undefined;
      btn.append(...(icon ? [icon] : []), document.createTextNode(b.name));
      btn.addEventListener("click", () => { selectTool(base, true, b); btn.blur(); });
      document.getElementById("toolbar")!.appendChild(btn);
      modButtons.set(b.id, { b, btn });
    }
    refreshToolbarVisibility();
    refreshToolbarSelection();
  }
  function setupToolbar() {
    const container = document.getElementById("toolbar")!;
    for (const tool of TOOLS) {
      const btn = document.createElement("button");
      btn.className = "tool-btn";
      const toolIcons:Record<number,string>={
        [ZONE_TOOL_WHEAT]:'crops/crop_wheat_stage5',[ZONE_TOOL_HEMP]:'crops/hemp_ripe',
        [ZONE_TOOL_STOCKPILE]:'structure/chest',[ZONE_TOOL_HOME]:'cottage',[ZONE_TOOL_ORCHARD]:'orchard',[ZONE_TOOL_ANIMAL]:'fortifications/fence_h',
        [ZONE_TOOL_ERASE]:'icons/tool_hoe',[TileType.Empty]:'icons/tool_pickaxe',[BLUEPRINT_TOOL]:'icons/work_building',
        [ROOM_TOOL_WOOD]:'woodWall',[ROOM_TOOL_STONE]:'stoneWall',
        [TileType.WoodFloor]:'structure/floor_wood_1',[TileType.StoneFloor]:'structure/floor_stone_1',
        [TileType.WoodDoor]:'structure/door_wood_h_closed',[TileType.StoneDoor]:'structure/door_stone_h_closed',
        [TileType.WoodWindow]:'structure/window_wood_h',[TileType.StoneWindow]:'structure/window_stone_h',
      };
      const name=toolIcons[tool.tile]??TILE_OPTIONAL_ART[tool.tile]??TILE_SPRITE_FILES[tool.tile]??'icons/work_building';
      const icon=iconImg(STRUCTURE_FURNITURE_ART[tool.tile]??`/sprites/${name}.png`,28,tool.label);icon.className='build-tool-icon';
      const words=document.createElement("span"),price=document.createElement("small");
      words.className="tool-name";words.textContent=tool.label;price.className="tool-price";
      btn.append(icon,words);
      if(tool.key){const k=document.createElement("kbd");k.textContent=tool.key.toUpperCase();btn.append(k);}
      if(tool.tile!==TileType.Empty)btn.append(price);
      btn.dataset.about=tool.cost;
      btn.addEventListener("click", () => {
        selectTool(tool.tile, true);
        btn.blur();
      });
      (tool.tile === TileType.Empty ? document.getElementById("build-tools")! : container).appendChild(btn);
      toolButtonEls.set(tool.tile, btn);
    }
    refreshToolbarSelection();
  }
  function setupCategoryTabs() {
    const container = document.getElementById("build-category-tabs")!;
    for (const cat of TOOL_CATEGORIES) {
      const btn = document.createElement("button");
      btn.className = "category-tab";
      btn.dataset.cat = cat.key;
      btn.textContent = cat.label;
      btn.addEventListener("click", () => {
        game.activeCategory = cat.key;
        refreshToolbarVisibility();
        refreshCategoryTabSelection();
        btn.blur();
      });
      container.appendChild(btn);
      categoryTabEls.set(cat.key, btn);
    }
    refreshCategoryTabSelection();
  }
  function refreshCategoryTabSelection() {
    for (const [key, btn] of categoryTabEls) {
      btn.classList.toggle("selected", key === game.activeCategory);
    }
  }
  // Break is pinned and always shown, regardless of the active category tab.
  // The Zones window goes with the Build list, or with a zone brush in hand.
  const zonesShown = () => isZoneTool(game.currentTool) || (game.activeCategory === "zones" && !document.getElementById("build-panel")!.classList.contains("collapsed"));
  function refreshToolbarVisibility() {
    document.getElementById("build-panel")!.dataset.cat = game.activeCategory;
    refreshPrices();
    for (const tool of TOOLS) {
      const btn = toolButtonEls.get(tool.tile);
      if (!btn) continue;
      // Phase 3: retired tools (Farm Plot, Hemp Field) only in creative mode.
      const visible = (tool.tile === TileType.Empty || inCategory(tool, game.activeCategory)) && (!tool.legacy || game.creativeWorld);
      btn.style.display = visible ? "" : "none";
      btn.style.order = game.activeCategory === "first" ? String(FIRST_TOOLS.indexOf(tool.tile) + 1 || 99) : "";
    }
    for (const { b, btn } of modButtons.values()) btn.style.display = (TOOLS.find((t) => t.tile === modBuildingTile(b))?.category ?? "civic") === game.activeCategory ? "" : "none";
    // The building templates (Blueprints) are hidden for now outside creative mode: the buildings are single sprites.
    if (game.activeCategory === "blueprints") game.activeCategory = "civic";
    categoryTabEls.get("blueprints")?.style.setProperty("display", "none");
    zonesUi.setActive(zonesShown());
    blueprintsUi.setActive(false);
  }
  // What each costs, and in red what the stores are short of; what is locked says what it waits for.
  function refreshPrices() {
    const locked = progression?.locked() ?? {};
    for (const [tile, btn] of toolButtonEls) {
      const el = btn.querySelector(".tool-price");
      if (!el || btn.style.display === "none") continue;
      const needs = locked[tile], room = tile === ROOM_TOOL_WOOD ? TileType.Wall : tile === ROOM_TOOL_STONE ? TileType.StoneWall : undefined;
      const cost = Object.entries((BUILD_COSTS as Partial<Record<TileType, BuildCost>>)[room ?? tile] ?? {});
      const short = !needs && cost.some(([k, n]) => (latestStock[k as GoodKey] ?? Infinity) < n!);
      el.textContent = needs ? `Needs ${needs.join(", ")}` : cost.length ? cost.map(([k, n]) => `${n} ${GOOD_NAME[k] ?? k}`).join(", ") + (room === undefined ? "" : " for each wall tile") : tile === (ZONE_TOOL_ERASE as TileType) ? "" : "Free";
      btn.classList.toggle("short", short);
      const about = `${short ? "Not enough in the stores. " : ""}${btn.dataset.about ?? ""}`;
      if (!needs && btn.title !== about) btn.title = about;
    }
  }
  function refreshToolbarSelection() {
    for (const [tile, btn] of toolButtonEls) {
      btn.classList.toggle("selected", tile === game.currentTool && !mod);
    }
    for (const [id, { btn }] of modButtons) btn.classList.toggle("selected", mod?.id === id);
  }
  function selectTool(tile: TileType, fromUser = false, modBuilding?: ModBuilding) {
    mod = modBuilding;
    game.currentTool = tile;
    zonesUi.setActive(tile !== TOOL_NONE && (game.activeCategory === "zones" || isZoneTool(tile)));
    blueprintsUi.setActive(false);
    // Picking something to build puts the units down, so the right button puts the tool away instead of giving orders.
    if (fromUser && tile !== TileType.Empty && game.selectedIds.size > 0) game.setSelection([]);
    if (tile !== TileType.TownCenter && !isRoadTile(tile)) placementGhost.visible = false;
    configurePlacementGhost(tile);
    refreshToolbarSelection();
    refreshBuildRequirements();
  }
  function refreshBuildRequirements() {
    if (game.currentTool === TOOL_NONE) {
      buildRequirementsEl.textContent = "";
      return;
    }
    const def = TOOLS.find((t) => t.tile === game.currentTool);
    const text = [def?.cost || "No requirements.", perkLine(game.currentTool)].filter(Boolean).join(def?.cost && /[.!)]$/.test(def.cost) ? " " : ". ");
    if (mod) {
      const extra = Object.entries(mod.extraCost ?? {}).map(([k, n]) => `${n} ${k}`).join(", ");
      const needsFirst = progressionUi.locked()[game.currentTool];
      buildRequirementsEl.textContent = `${needsFirst ? `Locked. Needs: ${needsFirst.join(", ")}. ` : ""}${mod.name}: ${mod.about}${extra ? ` Costs ${extra} more than a plain ${def?.label ?? mod.like}.` : ""} ${text}`;
      return;
    }
    const needs = progressionUi.locked()[game.currentTool];
    buildRequirementsEl.textContent = needs ? `Locked. Needs: ${needs.join(", ")}. ${text}` : text;
  }
  let progression: ReturnType<typeof setupProgressionPanel> | undefined;
  const progressionUi = progression = setupProgressionPanel({
    send: (m) => sendMessage(m),
    goodsGroups: GOODS_GROUPS,
    latestStock,
    setGoodCount,
    toolButtonEls,
    refreshBuildRequirements: () => refreshBuildRequirements(),
    strategyOrderKey: (e) => game.strategyOrderKey(e),
  });
  const { itemTotal } = progressionUi;
  // F22: the First steps tab is there while the town is a Hamlet, and goes when it is a Village.
  let firstSteps: boolean | undefined;
  const applyProgression: typeof progressionUi.applyProgression = (p) => {
    progressionUi.applyProgression(p);
    if (!document.getElementById("build-panel")!.classList.contains("collapsed")) refreshPrices();
    const on = p?.rank?.rank === 0;
    if (on === firstSteps) return;
    firstSteps = on;
    categoryTabEls.get("first")?.style.setProperty("display", on ? "" : "none");
    if (on || game.activeCategory === "first") game.activeCategory = on ? "first" : "civic";
    refreshToolbarVisibility();
    refreshCategoryTabSelection();
  };
  setupToolbar();
  setupCategoryTabs();
  document.getElementById("build-panel-toggle")!.addEventListener("click", () => {
    refreshPrices();
    zonesUi.setActive(zonesShown());
  });
  refreshToolbarVisibility();
  selectTool(game.currentTool);
  return { showModBuildings, pickedMod: () => mod?.id, selectTool, progressionUi, toolButtonEls, refreshToolbarVisibility, applyProgression, refreshCategoryTabSelection, itemTotal };
}
