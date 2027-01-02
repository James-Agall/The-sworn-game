// unitSprites.ts: players, colonists and mobs as sprites: made, dressed, posed and taken away from each snapshot.
import { isBound, type DrawnMob } from "./boundPrisoners";
import { BATTERED_HP_FRACTION, BATTERED_TINT_KINDS, BOSS_HP_BAR_SCALE, BOSS_LABEL_COLORS, COLONIST_SPRITE_HEIGHT, COLONIST_WOUND_SIZE, type EntityVisual, HERO_VISUAL_KIND, hexToHue, HUMAN_CHAR_PX, HUNGER_AURA_WIDTH, HUNGER_LABEL_COLORS, HUNGER_SIGIL_SIZE, MARKED_MOB_SCALE, MOB_WOUND_SIZE_FACTOR, mobRenderScale, PLAYER_SPRITE_HEIGHT, WAGON_DANGER_COLORS, WAGON_HEIGHT, WOUND_LARGE_KINDS, WOUND_THRESHOLDS } from "../worldVisuals";
import { Container, Filter, GlProgram, Graphics, Sprite, Text, Texture } from "pixi.js";
import { isPersonMob, sound } from "../soundTriggers";
import { bossTitle, isSeaBeast, type ColonistKind, type ColonistSnapshot, type HeroVisual, HUNGER_MARK_NAMES, HungerMark, type MobKind, type MobSnapshot, type PlayerSnapshot, TILE_SIZE } from "@colony/shared/protocol";
import { combatPose } from "../playerCombat";
import { autumnFrame, type Cardinal, directionalFrame, movementFacing } from "../autumnAnimations";
import { heroFrame } from "../heroRenderer";
import { heroArt } from "../heroAppearance";
import { wallWalkLift } from "@colony/shared/fortifications";
import { AT_POST_HIDE_RADIUS_PX, CAVALRY_CHARGE_TILES, CHARGE_DUST_MS, COLONIST_ACTION_STATES, COLONIST_COLORS, COLONIST_WALK_STATES, HIDE_AT_POST_KINDS, MOB_ATTACK_ANIM_RANGE_OVERRIDES_PX, MOB_ATTACK_ANIM_RANGE_PX, MOB_SPRITE_SIZE_PER_RADIUS, MOB_VISUALS, SIEGE_WRECK_MS, SIEGE_WRECK_URLS, stableHash, WARLORD_ROAR_EVERY_MS, WARLORD_ROAR_FRAME_MS, WORKER_KINDS } from "../unitVisuals";
import { npcVariantFrame } from "../npcVariants";
import { loadSpecialArt, specialAnchor, specialScale, specialTexture } from "../specialCastArt";
import { type ActiveEffect, type AnimMode, type AnimSet, type AnimState, type FacingMap, type MobVariant } from "./types";
import { type HeroTool } from "@colony/shared/herolife";

import type { setupHeroTools } from "../herotools";
import type { createVillageMarks } from "./villageMarks";

import { idlePose } from "./idles";
import { heroAction, forgetHero } from "../heroActions";
export interface UnitSpritesContext {
  deaths: ReturnType<typeof import("./deaths").deathLayer>;
  COLONIST_TEXTURES: Record<ColonistKind, Texture>;
  PLAYER_TEXTURE: Texture;
  MOB_TEXTURES: Partial<Record<MobKind, Texture>>;
  WAGON_TEXTURES: ({ walk: Texture[]; idle: Texture; hit: Texture[] | null; } | null)[];
  WOUND_TEXTURES: Texture[];
  WOUND_LARGE_TEXTURES: Texture[];
  HUNGER_SIGIL_TEXTURES: (Texture | undefined)[];
  HUNGER_AURA_TEXTURES: (Texture | undefined)[];
  BATTERED_POSE_TEXTURES: Map<string, Texture>;
  showAnimFrame: (sprite: Sprite, set: AnimSet, texture: Texture) => void;
  colonistFacing: FacingMap;
  mobFacing: FacingMap;
  playerFacing: FacingMap;
  autumnDirections: Map<string, Cardinal>;
  getFacing: (map: FacingMap, id: string, x: number) => boolean;
  applyFacing: (sprite: Sprite, facingRight: boolean) => void;
  pruneFacing: (map: FacingMap, seenIds: Set<string>) => void;
  COLONIST_ANIMS: Record<ColonistKind, AnimSet>;
  COLONIST_TINT: Map<string, number>;
  CAVALRY_CHARGE_TEXTURE: Texture | undefined;
  CHARGE_DUST_TEXTURE: Texture;
  charHeightPx: (tex: Texture) => number;
  autumnHumanScale: (sheet: string, row?: number) => number | undefined;
  colonistTierSet: (c: ColonistSnapshot) => AnimSet | undefined;
  MOB_VARIANTS: Partial<Record<MobKind, MobVariant[]>>;
  MOB_OWN_ART: Set<string>;
  GOBLIN_RIDER_VET: MobVariant | null;
  SIEGE_WRECK_TEXTURES: Record<"colonist" | "mob", Partial<Record<string, Texture>>>;
  WARLORD_VARIANT: MobVariant | null;
  warlordRoar: Map<string, { until: number; next: number; startedAt: number; }>;
  ANIM_TICKS_PER_FRAME: 4;
  stepAnim: (anim: AnimState, set: AnimSet, mode: AnimMode) => Texture | null;
  colonistAnim: Map<string, AnimState>;
  mobAnim: Map<string, AnimState>;
  PLAYER_ANIM: AnimSet | null;
  PLAYER_ATTACK_ANIM_TICKS: number;
  playerAnim: Map<string, AnimState & { attackTicks: number; attackDuration: number; }>;
  heroVisuals: Map<string, HeroVisual>;
  heroTravel: Map<string, number>;
  heroInteriorTravel: Map<string, number>;
  playerRecolorProgram: GlProgram;
  worldLayer: Container;
  MOUNTED_LIFT_PX: 11;
  playerSprites: Map<string, EntityVisual>;
  colonistSprites: Map<string, EntityVisual>;
  mobSprites: Map<string, EntityVisual>;
  villageMarks: ReturnType<typeof createVillageMarks>;
  heroToolsRef: { ui: ReturnType<typeof setupHeroTools> | null };
  decorSpriteLayer: Container;
  tileSpriteLayer: Container;
  drawHpBar: (bar: Graphics, hp: number, maxHp: number, fill?: number) => void;
  wagonRoutes: Graphics;
  tileAt: (tx: number, ty: number) => number;
  ensureVisual: (map: Map<string, EntityVisual>, id: string, create: () => Container) => EntityVisual;
  destroyVisual: (map: Map<string, EntityVisual>, id: string) => void;
  drawHaulLoad: (g: Graphics, res: string) => void;
  heroToolPose: { tool: HeroTool; row?: number | undefined; facing: Cardinal; started: number; duration: number; } | null;
  readonly myId: string | null;
  myMounted: boolean;
  readonly tileSize: number;
  readonly questMarkIds: Set<string>;
  readonly suppressDeathPoofs: boolean;
  readonly myClan: number;
  readonly activeEffects: ActiveEffect[];
  readonly spawnDeathPoof: (x: number, y: number) => void;
  readonly addFx: (texture: Texture, size: number, x: number, y: number, durationMs: number, update: (sprite: Sprite, t: number) => void, onEnd?: (() => void) | undefined) => Sprite;
  readonly stateFxAt: Map<string, number>;
  readonly stateFx: (c: ColonistSnapshot, now: number) => void;
  readonly maybeWardLapseFx: (x: number, y: number) => void;
}

export function createUnitSprites(game: UnitSpritesContext) {
  const {
    COLONIST_TEXTURES, PLAYER_TEXTURE, MOB_TEXTURES, WAGON_TEXTURES, WOUND_TEXTURES, WOUND_LARGE_TEXTURES,
    HUNGER_SIGIL_TEXTURES, HUNGER_AURA_TEXTURES, BATTERED_POSE_TEXTURES, showAnimFrame, colonistFacing, mobFacing,
    playerFacing, autumnDirections, getFacing, applyFacing, pruneFacing, COLONIST_ANIMS, COLONIST_TINT,
    CAVALRY_CHARGE_TEXTURE, CHARGE_DUST_TEXTURE, charHeightPx, autumnHumanScale, colonistTierSet, MOB_VARIANTS,
    MOB_OWN_ART, GOBLIN_RIDER_VET, SIEGE_WRECK_TEXTURES, WARLORD_VARIANT, warlordRoar, ANIM_TICKS_PER_FRAME,
    stepAnim, colonistAnim, mobAnim, PLAYER_ANIM, PLAYER_ATTACK_ANIM_TICKS, playerAnim, heroVisuals, heroTravel,
    heroInteriorTravel, playerRecolorProgram, worldLayer, MOUNTED_LIFT_PX, playerSprites, colonistSprites,
    mobSprites, villageMarks, decorSpriteLayer, tileSpriteLayer, drawHpBar, wagonRoutes, tileAt, ensureVisual,
    destroyVisual, drawHaulLoad,
    heroToolsRef,
  } = game;



  // Health-based wound decal over a unit (light < 66% hp, bleeding < 40%, heavy < 20%). The sprite is
  // created once, on the unit's first damaged snapshot, then only repositioned/retextured; healthy or
  // hidden units just hide it.
  function updateWound(
    entry: EntityVisual,
    hp: number,
    maxHp: number,
    x: number,
    y: number,
    size: number,
    large: boolean,
    hidden: boolean
  ) {
    const ratio = maxHp > 0 ? hp / maxHp : 1;
    const now = performance.now();
    if (!hidden && hp > 0 && entry.lastWoundHp !== undefined && hp < entry.lastWoundHp) {
      entry.hitSplashUntil = now + 220;
    }
    entry.lastWoundHp = hp;
    if (hidden || hp <= 0) entry.hitSplashUntil = 0;
    const hitSplash = (entry.hitSplashUntil ?? 0) > now;
    let tier = -1;
    for (let i = 0; i < WOUND_THRESHOLDS.length; i++) if (ratio < WOUND_THRESHOLDS[i]) tier = i;
    if (hitSplash) tier = Math.max(tier, 1);
    if (tier < 0 || hidden || hp <= 0) {
      if (entry.wound) entry.wound.visible = false;
      return;
    }
    const texture = (large ? WOUND_LARGE_TEXTURES : WOUND_TEXTURES)[tier];
    let wound = entry.wound;
    if (!wound) {
      wound = new Sprite(texture);
      wound.anchor.set(0.5);
      wound.alpha = 0.9;
      worldLayer.addChild(wound);
      entry.wound = wound;
    }
    if (wound.texture !== texture) wound.texture = texture;
    wound.scale.set(size / Math.max(texture.width, texture.height));
    wound.tint = hitSplash ? 0xb52d46 : 0xffffff;
    wound.alpha = hitSplash ? 1 : 0.9;
    wound.position.set(x, y);
    wound.visible = true;
  }

  const deathArt = new WeakMap<EntityVisual, string>();
  function pruneMissing(
    map: Map<string, EntityVisual>,
    seenIds: Set<string>,
    falls?: Set<string>,
    deathSound?: string | ((id: string) => string)
  ) {
    for (const [id, entry] of Array.from(map)) {
      if (seenIds.has(id)) continue;
      const prefix = map === mobSprites ? "m:" : "c:";
      if (falls?.has(prefix + id) && !game.suppressDeathPoofs && entry.sprite.visible && entry.sprite.alpha > 0) {
        const s = entry.sprite;
        const played = s instanceof Sprite && game.deaths.play(deathArt.get(entry) ?? "", decorSpriteLayer,
          s.x, s.y + s.height * (1-s.anchor.y), Math.abs(s.scale.y), s.scale.x < 0);
        if (!played) game.spawnDeathPoof(s.x, s.y);
        if (deathSound) sound.play(typeof deathSound === "string" ? deathSound : deathSound(id), { x: entry.sprite.position.x, y: entry.sprite.position.y });
      }
      destroyVisual(map, id);
    }
  }

  function upsertPlayer(p: PlayerSnapshot) {
    if(p.visual) heroVisuals.set(p.id,p.visual);
    const entry = ensureVisual(playerSprites, p.id, () => {
      const sprite = new Sprite(PLAYER_TEXTURE);
      sprite.anchor.set(0.5);
      sprite.scale.set(PLAYER_SPRITE_HEIGHT / PLAYER_TEXTURE.height);
      // One Filter per sprite: uniforms live on the Filter instance, so sharing one would
      // force every player to the same hue.
      sprite.filters = [
        new Filter({
          glProgram: playerRecolorProgram,
          resources: {
            recolorUniforms: { uTargetHue: { value: hexToHue(p.color), type: "f32" } },
          },
        }),
      ];
      return sprite;
    });
    if (p.id === game.myId && !entry.marker) {
      const marker = new Graphics().ellipse(0, 0, 14, 5).stroke({ width: 2, color: 0xffffff });
      // Under the sprite so it reads as a ground ring.
      tileSpriteLayer.addChild(marker);
      entry.marker = marker;
    }
    // Gap closure G6: a mounted hero sits up on its horse (livestock draws the horse under it).
    entry.sprite.position.set(p.x, p.y - (p.mounted ? MOUNTED_LIFT_PX : 0));
    if (p.id === game.myId) game.myMounted = !!p.mounted;
    // A rider with no Town Center to respawn at is gone until one is built (game over overlay). Stardew phase 5c: a
    // hero inside a building interior is hidden on the world map (its body waits at the door).
    entry.sprite.visible = !p.dead && !p.inside;
    entry.hpBar.visible = !p.dead && !p.inside;
    if (entry.marker) entry.marker.visible = !p.dead && !p.inside;
    entry.marker?.position.set(p.x, p.y + PLAYER_SPRITE_HEIGHT * 0.4);
    // Just above the (taller) sprite's top edge instead of the old fixed -20.
    entry.hpBar.position.set(p.x, p.y - (p.mounted ? 50 / 2 + MOUNTED_LIFT_PX : PLAYER_SPRITE_HEIGHT / 2) - 4);
    if (!(entry.sprite instanceof Sprite)) return;
    let facingRight=getFacing(playerFacing,p.id,p.x);
    const lastPose=playerAnim.get(p.id),riderMoving=p.mounted&&lastPose&&Math.hypot(p.x-lastPose.lastX,p.y-lastPose.lastY)>.5;
    if(p.combat&&!riderMoving){facingRight=Math.cos(p.combat.angle)>=0;playerFacing.set(p.id,{lastX:p.x,facingRight});}
    if (PLAYER_ANIM) {
      let anim = playerAnim.get(p.id);
      if (!anim) {
        anim = { mode: null, frame: 0, ticksInFrame: 0, lastX: p.x, lastY: p.y, attackTicks: 0, attackDuration: PLAYER_ATTACK_ANIM_TICKS };
        playerAnim.set(p.id, anim);
      }
      const distance = Math.hypot(p.x - anim.lastX, p.y - anim.lastY);
      const moved = distance > 0.5;
      heroTravel.set(p.id, (heroTravel.get(p.id) ?? 0) + Math.min(distance, 12) / (p.mounted ? 36 : 11));
      anim.lastX = p.x;
      anim.lastY = p.y;
      const combat= combatPose(p.combat);
      if(p.combat)anim.attackTicks=0;
      const mode = combat?.state==="attack" || anim.attackTicks > 0 ? "action" : moved ? "walk" : null;
      if (anim.attackTicks > 0) anim.attackTicks--;
      // The recolor Filter stays on the sprite; swapping its texture keeps the per-player hue.
      const baseFrame = stepAnim(anim, PLAYER_ANIM, mode) ?? PLAYER_ANIM.walk[0];
      const mountedFrame = p.mounted ? autumnFrame("mounted-units-v2", 3, mode === "action" ? 4 + anim.frame % 3 : mode === "walk" ? anim.frame % 4 : 0) : undefined;
      const visual = p.visual ?? heroVisuals.get(p.id);
      const extra = heroAction(p,p.id===game.myId);
      const heroSprite = visual ? heroFrame(visual, { extra, state: (entry.hitSplashUntil ?? 0) > performance.now() ? "hurt" : mode === "action" ? "attack" : mode === "walk" ? "walk" : "idle", phase: (entry.hitSplashUntil ?? 0) > performance.now() ? 1 - ((entry.hitSplashUntil ?? 0) - performance.now()) / 220 : mode === "action" ? combat?.phase ?? (anim.attackDuration-anim.attackTicks-1)/Math.max(1,anim.attackDuration-1) : mode === "walk" ? heroTravel.get(p.id) ?? 0 : performance.now()/3000, tool:p.id===game.myId?heroToolsRef.ui?.selectedTool()??undefined:undefined }, !!p.mounted) : undefined;
      if (p.downed && !p.inside && heroSprite?.setId.endsWith("-fall")) entry.sprite.visible=true;
      const art = heroSprite ?? (visual ? heroArt(visual, !!p.mounted, mode === "action" ? Math.floor((PLAYER_ATTACK_ANIM_TICKS - anim.attackTicks - 1) / ANIM_TICKS_PER_FRAME) : mode ? anim.frame : 0, mode === "action") : undefined);
      // One scale per look (measured on its standing walk frame), so swings and steps do not resize the hero.
      const stand = art && !heroSprite && !p.mounted ? heroArt(visual!, false, 0, false) : undefined;
      if (art) { entry.sprite.anchor.set(heroSprite ? heroSprite.anchorX : .5, heroSprite ? heroSprite.anchorY : .5); if(heroSprite) entry.sprite.position.set(p.x,p.y + PLAYER_SPRITE_HEIGHT*.4); entry.sprite.texture=art.texture; entry.sprite.scale.set(heroSprite ? HUMAN_CHAR_PX / heroSprite.bodyHeight : p.mounted ? 50 / art.texture.height : HUMAN_CHAR_PX / charHeightPx((stand ?? art).texture)); entry.sprite.filters=[]; }
      else showAnimFrame(entry.sprite, mountedFrame ? { ...PLAYER_ANIM, scale: 50 / 128 } : PLAYER_ANIM, mountedFrame ?? baseFrame);
    }
    applyFacing(entry.sprite, facingRight);
    if(p.id===game.myId&&game.heroToolPose&&!p.mounted&&!p.dead&&p.combat?.phase!=="dodge"&&p.combat?.phase!=="shove"){
      const elapsed=performance.now()-game.heroToolPose.started;
      if(elapsed>=game.heroToolPose.duration)game.heroToolPose=null;
      else{
        const visual=p.visual??heroVisuals.get(p.id);
        const toolSprite=visual?heroFrame(visual,{state:"attack",phase:elapsed/game.heroToolPose.duration,tool:game.heroToolPose.tool}):undefined;
        if(toolSprite){entry.sprite.anchor.set(toolSprite.anchorX,toolSprite.anchorY);entry.sprite.position.set(p.x,p.y+PLAYER_SPRITE_HEIGHT*.4);entry.sprite.texture=toolSprite.texture;const k=HUMAN_CHAR_PX/toolSprite.bodyHeight;entry.sprite.scale.set((game.heroToolPose.facing==="w"?-1:1)*k,k);}
        else if(game.heroToolPose.row!==undefined){const frame=directionalFrame("hero-tool-actions",game.heroToolPose.row,game.heroToolPose.facing,Math.floor(elapsed/150)%4);if(frame){entry.sprite.texture=frame;const k=autumnHumanScale("hero-tool-actions",4)??(PLAYER_ANIM?PLAYER_ANIM.scale:PLAYER_SPRITE_HEIGHT/128);entry.sprite.scale.set((game.heroToolPose.facing==="w"?-1:1)*k,k);}}
      }
    }
    updateWound(entry, p.hp, p.maxHp, p.x, p.y - (p.mounted ? MOUNTED_LIFT_PX : 0),
      COLONIST_WOUND_SIZE * (p.mounted ? 1.4 : 1), false, !entry.sprite.visible);
    const deckLift=wallWalkLift(tileAt(Math.floor(p.x/TILE_SIZE),Math.floor(p.y/TILE_SIZE)));
    entry.sprite.y-=deckLift;entry.hpBar.y-=deckLift;if(entry.marker)entry.marker.y-=deckLift;
  }

  function syncPlayers(snapshot: PlayerSnapshot[]) {
    const seenIds = new Set(snapshot.map((p) => p.id));
    pruneMissing(playerSprites, seenIds);
    for(const id of heroVisuals.keys()) if(!seenIds.has(id)) {forgetHero(id);heroVisuals.delete(id);heroTravel.delete(id);heroInteriorTravel.delete(id);}
    pruneFacing(playerFacing, seenIds);
    for (const id of Array.from(playerAnim.keys())) {
      if (!seenIds.has(id)) playerAnim.delete(id);
    }
    for (const p of snapshot){upsertPlayer(p);const e=playerSprites.get(p.id)!;e.groundX=p.x;e.groundY=wallWalkLift(tileAt(Math.floor(p.x/game.tileSize),Math.floor(p.y/game.tileSize)))>0?(Math.floor(p.y/game.tileSize)+1)*game.tileSize+.1:p.y+PLAYER_SPRITE_HEIGHT*.4;}
  }

  function upsertColonist(c: ColonistSnapshot, isNight: boolean) {
    // Hero phase 3 (PLACEHOLDER art): a hero borrows its class's soldier art (champion = knight, marksman =
    // archer, mage = bishop), tinted gold-ish, with a name + level label and a gold ring (drawRoleRings).
    const vk: ColonistKind = c.kind === "hero" ? HERO_VISUAL_KIND[c.heroClass ?? "champion"] : c.kind;
    const entry = ensureVisual(colonistSprites, c.id, () => {
      const texture = COLONIST_TEXTURES[vk];
      if (!texture) return new Graphics().circle(0, 0, 8).fill(COLONIST_COLORS[c.kind] ?? 0xffffff);
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.scale.set(COLONIST_SPRITE_HEIGHT / texture.height);
      return sprite;
    });
    entry.sprite.position.set(c.x,c.y-wallWalkLift(tileAt(Math.floor(c.x/TILE_SIZE),Math.floor(c.y/TILE_SIZE))));
    entry.hpBar.position.set(c.x, c.y - 18);

    if (c.kind === "wagon") {
      showWagon(c, entry);
      return;
    }
    // ("inside": troops clearing a camp, cave or mine, server clearing.ts.)
    let hidden = c.state === "inside";
    if (HIDE_AT_POST_KINDS.has(c.kind)) {
      const postCenterX = c.postX * game.tileSize + game.tileSize / 2;
      const postCenterY = c.postY * game.tileSize + game.tileSize / 2;
      const hideRadius = AT_POST_HIDE_RADIUS_PX;
      if (Math.hypot(c.x - postCenterX, c.y - postCenterY) <= hideRadius) hidden = true;
    }
    // Civilians shelter in a house (or the Town Center) at night; the server sets `sheltered` once
    // they've arrived (updateShelteringCivilian, TILE_SIZE*1.5 radius) - once they've actually arrived, they should read as having
    // gone inside it, the same way a worker disappears into its own post above, not stand
    // visibly idling next to the flag all night.
    // Free villagers and children too (2026-11-06): every person indoors at night, none left standing outside.
    if ((WORKER_KINDS.has(c.kind) || c.kind === "villager") && isNight && c.sheltered) hidden = true;
    entry.sprite.visible = !hidden;
    entry.hpBar.visible = !hidden;
    updateWound(entry, c.hp, c.maxHp, c.x, c.y - 2, COLONIST_WOUND_SIZE, false, hidden);
    // Gap closure G2: a zone hauler carries its load visibly (a small sack / log / stone / crate above its head).
    if (c.haul) {
      if (!entry.load) {
        entry.load = new Graphics();
        worldLayer.addChild(entry.load);
      }
      if (entry.loadKind !== c.haul) {
        entry.loadKind = c.haul;
        drawHaulLoad(entry.load.clear(), c.haul);
      }
      entry.load.position.set(c.x, c.y - 20);
      entry.load.visible = !hidden;
    } else if (entry.load) entry.load.visible = false;
    if (c.kind === "hero"||c.partyCastId) {
      const text = c.partyCastId?`${c.heroName??"Companion"} · Companion`:`${c.heroName ?? "Hero"} · Lv ${c.heroLevel ?? 1}`;
      if (!entry.heroLabel) {
        entry.heroLabel = new Text({
          text,
          style: { fontFamily: "Palatino Linotype, Palatino, Georgia, serif", fontSize: 10, fontWeight: "bold", fill: 0xf2c94c, stroke: { color: 0x000000, width: 3 } },
        });
        entry.heroLabel.anchor.set(0.5, 1);
        worldLayer.addChild(entry.heroLabel);
      } else if (entry.heroLabel.text !== text) entry.heroLabel.text = text;
      entry.heroLabel.position.set(c.x, c.y - 21);
      entry.heroLabel.visible = !hidden;
    }

    const tierSet = colonistTierSet(c);
    const set = tierSet ?? COLONIST_ANIMS[vk];
    if (set && entry.sprite instanceof Sprite) {
      let anim = colonistAnim.get(c.id);
      if (!anim) {
        anim = { mode: null, frame: 0, ticksInFrame: 0, lastX: c.x, lastY: c.y };
        colonistAnim.set(c.id, anim);
      }
      const stepX = c.x - anim.lastX;
      const stepY = c.y - anim.lastY;
      const direction = movementFacing(stepX, stepY, autumnDirections.get(c.id));
      autumnDirections.set(c.id, direction);
      const moved = Math.hypot(stepX, stepY) > 0.5;
      anim.lastX = c.x;
      anim.lastY = c.y;
      const charging = vk === "cavalry" && CAVALRY_CHARGE_TEXTURE !== undefined && cavalryChargeRun(c.id, stepX, stepY);
      const mode = COLONIST_ACTION_STATES.has(c.state)
        ? "action"
        : c.state === "carrying" && set.carry
          ? "carry"
          : COLONIST_WALK_STATES.has(c.state) || moved
          ? "walk"
          : null;
      const frame = stepAnim(anim, set, mode);
      // Idle pose = the walk cycle's own first frame, not the kind's separate static PNG: that
      // image was extracted independently and doesn't share the walk sheet's body-to-canvas
      // ratio, so using it here made units visibly pop in size on every idle<->walk/action
      // transition (i.e. every time they started or stopped moving).
      // The couched-lance pose and the battered pose are base-set art, so a tier set keeps its own frames.
      const idleKind = vk === "knight" && c.armourTier ? "knightT"+c.armourTier : vk;
      const resting = !mode && !c.summoned && (!tierSet || vk==="knight") ? idlePose(idleKind,c.id) : undefined;
      showAnimFrame(entry.sprite, set, charging && mode === "walk" && !tierSet ? CAVALRY_CHARGE_TEXTURE! : (frame ?? resting ?? set.walk[0]));
      let ownFrame: Texture | undefined;
      let ownSheet = "", ownRow = 0;
      if (c.kind === "hero") { ownSheet = "heroes"; ownRow = c.heroClass === "mage" ? 3 : c.heroClass === "marksman" ? 2 : 1; ownFrame = autumnFrame(ownSheet, ownRow, mode === "action" ? 4 + anim.frame % 3 : mode === "walk" ? anim.frame % 4 : 0); }
      else if (c.kind === "villager") { ownSheet = "village-life"; ownRow = c.child ? 2 : 0; ownFrame = autumnFrame(ownSheet, ownRow, mode === "walk" ? anim.frame % 4 : 0); }
      if (mode === "action" && ["builder", "lumberjack", "ironMiner", "rockMiner", "farmer"].includes(vk)) {
        const farm = vk === "farmer";
        ownSheet = farm ? "human-tasks-directions-a" : "human-tasks-directions-b";
        ownRow = farm ? 2 : vk === "builder" ? 0 : vk === "lumberjack" ? 1 : 2;
        ownFrame = directionalFrame(ownSheet, ownRow, direction, anim.frame);
      }
      // Library frames come from other sheets than the walk set: draw them at the same body height.
      const variantFrame=c.kind==="villager"&&!c.child&&mode!=="action"?npcVariantFrame(c.id,direction,mode==="walk"?Math.floor(performance.now()/160):1):undefined;
      if(variantFrame)ownFrame=variantFrame;
      const ownScale = variantFrame ? HUMAN_CHAR_PX/72 : ownFrame ? autumnHumanScale(ownSheet, ownRow) ?? set.scale : set.scale;
      if (ownFrame) showAnimFrame(entry.sprite, { ...set, scale: ownScale }, ownFrame);
      // Village life: a child villager is drawn smaller.
      if (c.child) entry.sprite.scale.set(ownScale * 0.65);
      if(c.partyCastId){loadSpecialArt(c.partyCastId);const named=specialTexture(c.partyCastId,c.hp<c.maxHp*.3&&mode==='action'?'hurt':mode==='walk'?'walk':mode==='action'?'action':'idle',performance.now());if(named){entry.sprite.texture=named;entry.sprite.anchor.set(specialAnchor.x,specialAnchor.y);entry.sprite.scale.set(specialScale(c.partyCastId));}}

      if (charging && mode === "walk" && !hidden) spawnChargeDust(c.id, c.x, c.y + (set.refHeight * set.scale) / 2, stepX);
      const battered = BATTERED_TINT_KINDS.has(vk) && c.hp < c.maxHp * BATTERED_HP_FRACTION;
      const posed = battered && !frame && !tierSet && showBatteredPose(entry.sprite, set, vk, COLONIST_SPRITE_HEIGHT);
      entry.sprite.tint = 0xffffff;
    }
    if (entry.sprite instanceof Sprite) {
      const right = getFacing(colonistFacing, c.id, c.x);
      const directionalWork = COLONIST_ACTION_STATES.has(c.state) && ["builder", "lumberjack", "ironMiner", "rockMiner", "farmer"].includes(vk);
      applyFacing(entry.sprite, c.kind==="villager"&&!c.child&&!COLONIST_ACTION_STATES.has(c.state)?true: directionalWork ? autumnDirections.get(c.id) !== "w" : right);
    }
  }

  // Forts phase E: a trader wagon: its level's art (walk while rolling, hit flash after losing HP) or the
  // tinted, bobbing cart stand-in; a label with level, escort count and destination; facing like units.
  const wagonLook = new Map<string, { lastX: number; lastY: number; lastHp: number; hitUntil: number }>();
  function showWagon(c: ColonistSnapshot, entry: EntityVisual) {
    const w = c.wagon;
    const lv = Math.min(3, Math.max(1, w?.level ?? 1));
    const now = performance.now();
    let look = wagonLook.get(c.id);
    if (!look) {
      look = { lastX: c.x, lastY: c.y, lastHp: c.hp, hitUntil: 0 };
      wagonLook.set(c.id, look);
    }
    const moved = Math.hypot(c.x - look.lastX, c.y - look.lastY) > 0.3;
    if (c.hp < look.lastHp) look.hitUntil = now + 300;
    look.lastX = c.x;
    look.lastY = c.y;
    look.lastHp = c.hp;
    const hit = now < look.hitUntil;
    if (entry.sprite instanceof Sprite) {
      const art = WAGON_TEXTURES[lv - 1];
      const frame = Math.floor(now / 160);
      const texture = art ? (hit && art.hit ? art.hit[frame % art.hit.length] : moved ? art.walk[frame % art.walk.length] : art.idle) : COLONIST_TEXTURES.wagon;
      entry.sprite.texture = texture;
      entry.sprite.anchor.set(0.5);
      entry.sprite.scale.set(WAGON_HEIGHT[lv - 1] / texture.height);
      entry.sprite.tint = 0xffffff;
      if (!art && moved) entry.sprite.position.y += Math.sin(now / 90) * 1.2;
      applyFacing(entry.sprite, getFacing(colonistFacing, c.id, c.x));
    }
    entry.hpBar.position.set(c.x, c.y - WAGON_HEIGHT[lv - 1] / 2 - 4);
    const where = w && w.leg !== "home" ? ` · ${w.leg === "back" ? "home from" : w.leg === "camp" ? "camped," : "to"} ${w.dest}` : "";
    const text = `Trader Lv${lv} · ${w?.escorts ?? 0} escort${w?.escorts === 1 ? "" : "s"}${where}`;
    if (!entry.heroLabel) {
      entry.heroLabel = new Text({
        text,
        style: { fontFamily: "Palatino Linotype, Palatino, Georgia, serif", fontSize: 10, fontWeight: "bold", fill: 0xf3da98, stroke: { color: 0x000000, width: 3 } },
      });
      entry.heroLabel.anchor.set(0.5, 1);
      worldLayer.addChild(entry.heroLabel);
    } else if (entry.heroLabel.text !== text) entry.heroLabel.text = text;
    entry.heroLabel.style.fill = hit ? 0xff8080 : w && w.leg !== "home" ? WAGON_DANGER_COLORS[w.danger] : 0xf3da98;
    entry.heroLabel.position.set(c.x, c.y - WAGON_HEIGHT[lv - 1] / 2 - 8);
  }
  function drawWagonRoutes(colonists: ColonistSnapshot[]) {
    wagonRoutes.clear();
    for (const c of colonists) {
      const r = c.wagon?.route;
      if (!r || r.length < 2 || (c.clan ?? 0) !== game.myClan) continue;
      const color = WAGON_DANGER_COLORS[c.wagon!.danger];
      // Dashed: every other leg of the downsampled path.
      let px = c.x;
      let py = c.y;
      for (let i = 0; i + 1 < r.length; i += 2) {
        const x = r[i] * game.tileSize + game.tileSize / 2;
        const y = r[i + 1] * game.tileSize + game.tileSize / 2;
        if ((i / 2) % 2 === 0) wagonRoutes.moveTo(px, py).lineTo(x, y);
        px = x;
        py = y;
      }
      wagonRoutes.stroke({ width: 2, color, alpha: 0.6 });
    }
    for (const id of Array.from(wagonLook.keys())) if (!colonists.some((c) => c.id === id)) wagonLook.delete(id);
  }

  // Cavalry charge, inferred client-side (snapshots carry no charge flag): distance ridden in one
  // direction, reset when the rider stops or turns more than ~35 degrees. True once it reaches the server's
  // charge distance.
  const cavalryRuns = new Map<string, { dist: number; dirX: number; dirY: number; dustAt: number }>();
  function cavalryChargeRun(id: string, dx: number, dy: number): boolean {
    let run = cavalryRuns.get(id);
    if (!run) {
      run = { dist: 0, dirX: 0, dirY: 0, dustAt: 0 };
      cavalryRuns.set(id, run);
    }
    const len = Math.hypot(dx, dy);
    if (len <= 0.5) {
      run.dist = 0;
      return false;
    }
    const ux = dx / len;
    const uy = dy / len;
    if (run.dist > 0 && ux * run.dirX + uy * run.dirY < 0.82) run.dist = 0;
    run.dirX = ux;
    run.dirY = uy;
    run.dist += len;
    return run.dist >= CAVALRY_CHARGE_TILES * TILE_SIZE;
  }
  // A dust cloud kicked up behind the hooves (fx-dust0), drifting back and fading; one per CHARGE_DUST_MS.
  function spawnChargeDust(id: string, x: number, feetY: number, dx: number) {
    const run = cavalryRuns.get(id);
    const now = performance.now();
    if (!CHARGE_DUST_TEXTURE || !run || now - run.dustAt < CHARGE_DUST_MS) return;
    run.dustAt = now;
    const back = dx >= 0 ? -1 : 1;
    const sx = x + back * 14;
    const dust = game.addFx(CHARGE_DUST_TEXTURE, 24, sx, feetY, 600, (s, t) => {
      s.x = sx + back * 10 * t;
      s.alpha = 0.85 * (1 - t);
    });
    dust.anchor.set(0.5, 1);
    if (back > 0) dust.scale.x *= -1;
  }
  // A destroyed siege engine's wreck lies where it fell for SIEGE_WRECK_MS. `scale` is the unit's anim-set
  // scale (the wreck is cut from the same sheet, so it shares the pixel scale), `feetY` its feet line.
  function spawnSiegeWreck(texture: Texture, x: number, feetY: number, scale: number, facingLeft: boolean) {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(facingLeft ? -scale : scale, scale);
    sprite.position.set(x, feetY);
    decorSpriteLayer.addChild(sprite);
    game.activeEffects.push({
      sprite,
      startedAt: performance.now(),
      durationMs: SIEGE_WRECK_MS,
      update: (s, t) => {
        s.alpha = t < 0.75 ? 1 : (1 - t) * 4;
      },
    });
  }
  // Last known siege-engine kind per id (colonists / mobs), so a removed one can leave its wreck.
  const siegeIds = { colonist: new Map<string, string>(), mob: new Map<string, string>() };
  function dropSiegeWrecks(which: "colonist" | "mob", sprites: Map<string, EntityVisual>, seenIds: Set<string>, facing: FacingMap, falls?: Set<string>) {
    for (const [id, kind] of siegeIds[which]) {
      if (seenIds.has(id)) continue;
      siegeIds[which].delete(id);
      if (!falls?.has((which === "mob" ? "m:" : "c:") + id)) continue;
      const entry = sprites.get(id);
      const texture = SIEGE_WRECK_TEXTURES[which][kind];
      const set = which === "colonist" ? COLONIST_ANIMS[kind as ColonistKind] : MOB_VARIANTS[kind as MobKind]?.[0]?.anim;
      if (game.suppressDeathPoofs || !entry || !entry.sprite.visible || !texture || !set) continue;
      // Only with the engine's own art (the wreck would not match a tinted stand-in).
      if (which === "colonist" ? COLONIST_TINT.has(kind) : !MOB_OWN_ART.has(kind)) continue;
      const { x, y } = entry.sprite.position;
      spawnSiegeWreck(texture, x, y + (set.refHeight * set.scale) / 2, set.scale, facing.get(id)?.facingRight === false);
    }
  }

  // Swaps an idle unit's frame for its static battered pose (BATTERED_POSE_URLS), `height` px tall
  // with its feet where the anim set's idle frame puts them. False when the kind has no pose art.
  function showBatteredPose(sprite: Sprite, set: AnimSet, kind: string, height: number): boolean {
    const texture = BATTERED_POSE_TEXTURES.get(kind);
    if (!texture) return false;
    const feetBelowCenter = (set.refHeight * set.scale) / 2;
    sprite.texture = texture;
    sprite.scale.set(height / texture.height);
    sprite.anchor.set(0.5, 1 - feetBelowCenter / height);
    return true;
  }

  function syncColonists(snapshot: ColonistSnapshot[], isNight: boolean, falls?: Set<string>) {
    const seenIds = new Set(snapshot.map((c) => c.id));
    for (const id of autumnDirections.keys()) if (!seenIds.has(id)) autumnDirections.delete(id);
    dropSiegeWrecks("colonist", colonistSprites, seenIds, colonistFacing, falls);
    pruneMissing(colonistSprites, seenIds, falls, "colonist_death");
    for (const id of Array.from(colonistAnim.keys())) {
      if (!seenIds.has(id)) colonistAnim.delete(id);
    }
    for (const id of Array.from(cavalryRuns.keys())) {
      if (!seenIds.has(id)) cavalryRuns.delete(id);
    }
    for (const c of snapshot) if (c.kind === "batteringRam" || c.kind === "catapult") siegeIds.colonist.set(c.id, c.kind);
    pruneFacing(colonistFacing, seenIds);
    for (const id of Array.from(game.stateFxAt.keys())) {
      if (!seenIds.has(id)) game.stateFxAt.delete(id);
    }
    const now = performance.now();
    for (const c of snapshot) {
      upsertColonist(c, isNight);const e=colonistSprites.get(c.id)!;
      deathArt.set(e, c.summoned ? "summonedSkeleton" : c.kind);
      e.groundX=c.x;e.groundY=wallWalkLift(tileAt(Math.floor(c.x/game.tileSize),Math.floor(c.y/game.tileSize)))>0?(Math.floor(c.y/game.tileSize)+1)*game.tileSize+.1:c.y+COLONIST_SPRITE_HEIGHT*.4;
      game.stateFx(c, now);
    }
    villageMarks.update(snapshot, (id) => colonistSprites.get(id)?.sprite.visible ?? false);
  }

  // Is one of ours within `range` px? Asked for every standing monster, so the friends are sorted into squares once per
  // snapshot: looking through all of them each time grew with soldiers x monsters.
  const FRIEND_CELL_PX = 96;
  const friendCells = new Map<number, number[]>();
  let friendCellsStale = true;
  function friendsMoved() {
    friendCellsStale = true;
  }
  const friendCell = (cx: number, cy: number) => (cy + 4096) * 65536 + cx + 4096;
  function friendWithin(x: number, y: number, range: number): boolean {
    if (friendCellsStale) {
      friendCellsStale = false;
      friendCells.clear();
      for (const map of [colonistSprites, playerSprites]) for (const { sprite } of map.values()) {
        const p = sprite.position, key = friendCell(Math.floor(p.x / FRIEND_CELL_PX), Math.floor(p.y / FRIEND_CELL_PX)), list = friendCells.get(key);
        if (list) list.push(p.x, p.y); else friendCells.set(key, [p.x, p.y]);
      }
    }
    for (let cy = Math.floor((y - range) / FRIEND_CELL_PX); cy <= Math.floor((y + range) / FRIEND_CELL_PX); cy++)
      for (let cx = Math.floor((x - range) / FRIEND_CELL_PX); cx <= Math.floor((x + range) / FRIEND_CELL_PX); cx++) {
        const list = friendCells.get(friendCell(cx, cy));
        if (list) for (let i = 0; i < list.length; i += 2) if (Math.hypot(list[i] - x, list[i + 1] - y) <= range) return true;
      }
    return false;
  }

  // A prisoner: disarmed, one of the two townsmen's figures (npcVariants.ts rows 1 and 3) in every direction.
  const boundWay = new Map<string, { x: number; y: number; facing: Cardinal; still: number }>();
  function upsertBound(m: MobSnapshot) {
    const entry = ensureVisual(mobSprites, m.id, () => { const s = new Sprite(); s.anchor.set(0.5); return s; });
    const way = boundWay.get(m.id) ?? { x: m.x, y: m.y, facing: "s" as Cardinal, still: 9 };
    const dx = m.x - way.x, dy = m.y - way.y;
    boundWay.set(m.id, { x: m.x, y: m.y, facing: movementFacing(dx, dy, way.facing), still: Math.hypot(dx, dy) > 0.3 ? 0 : way.still + 1 });
    const now = boundWay.get(m.id)!, row = stableHash(m.id) % 2 ? 3 : 1;
    // Standing a while they turn to face the front.
    const frame = npcVariantFrame(m.id, now.still > 20 ? "s" : now.facing, now.still < 3 ? Math.floor(performance.now() / 160) : 1, row);
    entry.sprite.position.set(m.x, m.y);
    if (frame) showAnimFrame(entry.sprite as Sprite, { ...COLONIST_ANIMS.villager!, scale: HUMAN_CHAR_PX / 72 }, frame);
  }
  function upsertMob(m: MobSnapshot) {
    if ((m as DrawnMob).bound) return upsertBound(m);
    if (m.kind === "halfLatch" && !game.suppressDeathPoofs && !mobSprites.has(m.id)) game.maybeWardLapseFx(m.x, m.y);
    const variants = m.boss === "warlord" && WARLORD_VARIANT ? [WARLORD_VARIANT] : MOB_VARIANTS[m.kind];
    const woundSize = (MOB_VISUALS[m.kind] ?? MOB_VISUALS.goblin).radius * MOB_SPRITE_SIZE_PER_RADIUS * MOB_WOUND_SIZE_FACTOR;
    if (variants) {
      upsertVariantMob(m, m.kind === "goblinRider" && m.mark && GOBLIN_RIDER_VET ? GOBLIN_RIDER_VET : variants[stableHash(m.id) % variants.length]);
      const entry = mobSprites.get(m.id)!;
      updateWound(entry, m.hp, m.maxHp, m.x, m.y, woundSize, WOUND_LARGE_KINDS.has(m.kind), !entry.sprite.visible);
      updateMarkVisuals(entry, m);
      updateBossVisuals(entry, m);
      updateQuestMark(entry, m);
      return;
    }
    const visual = MOB_VISUALS[m.kind] ?? MOB_VISUALS.goblin;
    const texture = MOB_TEXTURES[m.kind];
    // Longer side, not height, so wide kinds (wolf, spider) don't balloon horizontally.
    const scale = texture
      ? (visual.radius * MOB_SPRITE_SIZE_PER_RADIUS) / Math.max(texture.width, texture.height)
      : 0;
    const entry = ensureVisual(mobSprites, m.id, () => {
      if (!texture) {
        // Dark outline keeps the green-toned kinds readable against the green grass floor.
        return new Graphics()
          .circle(0, 0, visual.radius)
          .fill(visual.color)
          .stroke({ width: 1.5, color: 0x1a0d0a });
      }
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.scale.set(scale * mobRenderScale(m));
      sprite.tint = 0xffffff;
      return sprite;
    });
    entry.sprite.position.set(m.x,m.y-wallWalkLift(tileAt(Math.floor(m.x/TILE_SIZE),Math.floor(m.y/TILE_SIZE))));
    // Bar just above the sprite's top edge, matching the player's "height / 2 + 4" convention.
    const topOffset = texture ? (texture.height * scale * mobRenderScale(m)) / 2 + 4 : visual.radius + 9;
    entry.hpBar.position.set(m.x, m.y - topOffset);
    // Sharks and the serpent are drawn by seaBeasts.ts: only their bar here.
    if (isSeaBeast(m.kind)) { entry.sprite.alpha = 0; return; }
    if (m.boss) drawHpBar(entry.hpBar, m.hp, m.maxHp, 0xe03020);
    updateWound(entry, m.hp, m.maxHp, m.x, m.y, woundSize, WOUND_LARGE_KINDS.has(m.kind), !entry.sprite.visible);
    updateMarkVisuals(entry, m);
    updateBossVisuals(entry, m);
    updateQuestMark(entry, m);
    if (entry.sprite instanceof Sprite) applyFacing(entry.sprite, getFacing(mobFacing, m.id, m.x));
  }

  // Gap closure G7: a gold "!" over a settlement quest giver with a quest for you (HeroLifeSnapshot.questMarks).
  function updateQuestMark(entry: EntityVisual, m: MobSnapshot) {
    const on = game.questMarkIds.has(m.id);
    if (!on && !entry.questMark) return;
    if (!entry.questMark) {
      entry.questMark = new Text({
        text: "!",
        style: { fontFamily: "Georgia, serif", fontSize: 16, fontWeight: "bold", fill: 0xffd040, stroke: { color: 0x000000, width: 3 } },
      });
      entry.questMark.anchor.set(0.5, 1);
      worldLayer.addChild(entry.questMark);
    }
    entry.questMark.position.set(m.x, entry.hpBar.position.y - 2 + Math.sin(performance.now() / 300) * 1.5);
    entry.questMark.visible = on && entry.sprite.visible;
  }

  // Sigil + name label above a Hunger-marked mob (over its hp bar) and its aura on the ground under it
  // (decor layer: over the floor, under tiles and units), alpha pulsing gently. Created on the mob's
  // first snapshot; ordinary mobs never get any of it.
  function updateMarkVisuals(entry: EntityVisual, m: MobSnapshot) {
    const mark = m.mark ?? HungerMark.None;
    if (mark === HungerMark.None) return;
    if (!entry.sigil) {
      const sigilTexture = HUNGER_SIGIL_TEXTURES[mark];
      const auraTexture = HUNGER_AURA_TEXTURES[mark];
      if (auraTexture) {
        entry.aura = new Sprite(auraTexture);
        entry.aura.anchor.set(0.5);
        entry.aura.scale.set(HUNGER_AURA_WIDTH / auraTexture.width);
        decorSpriteLayer.addChild(entry.aura);
      }
      entry.sigil = new Sprite(sigilTexture ?? Texture.EMPTY);
      entry.sigil.anchor.set(0.5, 1);
      if (sigilTexture) entry.sigil.scale.set(HUNGER_SIGIL_SIZE / Math.max(sigilTexture.width, sigilTexture.height));
      const name = HUNGER_MARK_NAMES[mark] ?? "";
      entry.markLabel = new Text({
        text: name.charAt(0).toUpperCase() + name.slice(1),
        style: { fontFamily: "monospace", fontSize: 8, fill: HUNGER_LABEL_COLORS[mark] ?? 0xffffff, stroke: { color: 0x000000, width: 2 } },
      });
      entry.markLabel.anchor.set(0.5, 1);
      worldLayer.addChild(entry.sigil);
      worldLayer.addChild(entry.markLabel);
    }
    const visible = entry.sprite.visible;
    const barY = entry.hpBar.position.y;
    entry.sigil.position.set(m.x, barY - 1);
    entry.sigil.visible = visible;
    entry.markLabel!.position.set(m.x, barY - HUNGER_SIGIL_SIZE - 1);
    entry.markLabel!.visible = visible;
    if (entry.aura) {
      const feetY = m.y + (MOB_VISUALS[m.kind] ?? MOB_VISUALS.goblin).radius * MOB_SPRITE_SIZE_PER_RADIUS * MARKED_MOB_SCALE * 0.4;
      entry.aura.position.set(m.x, feetY);
      entry.aura.alpha = 0.6 + 0.25 * Math.sin(performance.now() / 450);
      entry.aura.visible = visible;
    }
  }

  // Name label over a boss's (enlarged, still centred) hp bar. Created on the boss's first snapshot.
  function updateBossVisuals(entry: EntityVisual, m: MobSnapshot) {
    if (!m.boss) return;
    const barScale = BOSS_HP_BAR_SCALE[m.boss];
    if (!entry.bossLabel) {
      entry.hpBar.scale.set(barScale);
      entry.bossLabel = new Text({
        text: bossTitle(m.kind, m.boss),
        style: {
          fontFamily: "Palatino Linotype, Palatino, Georgia, serif",
          fontSize: m.boss === "warlord" ? 12 : 10,
          fontWeight: "bold",
          fill: BOSS_LABEL_COLORS[m.boss],
          stroke: { color: 0x000000, width: 3 },
        },
      });
      entry.bossLabel.anchor.set(0.5, 1);
      worldLayer.addChild(entry.bossLabel);
    }
    // The bar grows upward from its usual spot so it never covers the sprite.
    const barY = entry.hpBar.position.y - 4 * (barScale - 1);
    entry.hpBar.position.y = barY;
    entry.bossLabel.position.set(m.x, barY - 2 - (m.mark ? HUNGER_SIGIL_SIZE + 10 : 0));
    entry.bossLabel.visible = entry.sprite.visible;
  }

  function upsertVariantMob(m: MobSnapshot, variant: MobVariant) {
    const entry = ensureVisual(mobSprites, m.id, () => {
      const sprite = new Sprite(variant.idle);
      sprite.anchor.set(0.5);
      sprite.scale.set(variant.idleScale);
      return sprite;
    });
    entry.sprite.position.set(m.x,m.y-wallWalkLift(tileAt(Math.floor(m.x/TILE_SIZE),Math.floor(m.y/TILE_SIZE))));
    entry.hpBar.position.set(m.x, m.y - (variant.idle.height * variant.idleScale * mobRenderScale(m)) / 2 - 4);
    if (m.boss) drawHpBar(entry.hpBar, m.hp, m.maxHp, 0xe03020);
    const sprite = entry.sprite instanceof Sprite ? entry.sprite : null;
    const facingRight = m.duel?Math.cos(m.duel.angle)>=0:sprite ? getFacing(mobFacing, m.id, m.x) : true;
    if(m.duel)mobFacing.set(m.id,{lastX:m.x,facingRight});
    if (sprite) applyFacing(sprite, facingRight);

    const set = variant.anim;
    if (!set || !sprite) return;
    let anim = mobAnim.get(m.id);
    if (!anim) {
      anim = { mode: null, frame: 0, ticksInFrame: 0, lastX: m.x, lastY: m.y };
      mobAnim.set(m.id, anim);
    }
    const moved = Math.hypot(m.x - anim.lastX, m.y - anim.lastY) > 0.5;
    anim.lastX = m.x;
    anim.lastY = m.y;
    const mode = m.duel ? (m.duel.phase==="windup"||m.duel.phase==="recovery"?"action":null) : moved
      ? "walk"
      : !(m as DrawnMob).bound && friendWithin(m.x, m.y, MOB_ATTACK_ANIM_RANGE_OVERRIDES_PX[m.kind] ?? MOB_ATTACK_ANIM_RANGE_PX)
        ? "action"
        : null;
    const pose=m.duel?(m.duel.phase==="windup"?.1+m.duel.progress*.3:m.duel.phase==="recovery"?.5+m.duel.progress*.5:0):undefined;
    const frame = pose!==undefined&&set.action.length?set.action[Math.min(set.action.length-1,Math.floor(pose*set.action.length))]:stepAnim(anim, set, mode);
    // Same fix as the colonist idle fallback above: use the walk cycle's own first frame instead
    // of `variant.idle` (a separately-extracted static texture) so idle<->animated transitions
    // don't pop in size. The Warlord's idle pose shares its walk canvas, so it doesn't pop either.
    showAnimFrame(sprite, set, frame ?? warlordIdleFrame(m.id, variant) ?? (m.kind === "goblinRider" && m.mark ? undefined : idlePose(m.kind,m.id)) ?? set.walk[0]);
    const battered = BATTERED_TINT_KINDS.has(m.kind) && m.hp < m.maxHp * BATTERED_HP_FRACTION;
    const posed =
      battered && !frame && showBatteredPose(sprite, set, m.kind, (MOB_VISUALS[m.kind] ?? MOB_VISUALS.goblin).radius * MOB_SPRITE_SIZE_PER_RADIUS);
    sprite.tint = 0xffffff;
    const renderScale = mobRenderScale(m);
    if (renderScale !== 1) sprite.scale.set(sprite.scale.x * renderScale, sprite.scale.y * renderScale);
    // showAnimFrame resets scale.x to a positive magnitude, so re-apply the flip after it.
    applyFacing(sprite, facingRight);
  }

  // Standing Warlord: its idle pose, or a roar when first seen and then every WARLORD_ROAR_EVERY_MS
  // (staggered a little). Null for any other variant.
  function warlordIdleFrame(id: string, variant: MobVariant): Texture | null {
    if (!variant.roar || !variant.idlePose) return null;
    const now = performance.now();
    let roar = warlordRoar.get(id);
    if (!roar) {
      roar = { until: 0, next: now, startedAt: 0 };
      warlordRoar.set(id, roar);
    }
    if (now >= roar.next && now >= roar.until) {
      roar.startedAt = now;
      roar.until = now + variant.roar.length * WARLORD_ROAR_FRAME_MS;
      roar.next = roar.until + WARLORD_ROAR_EVERY_MS + Math.random() * 3000;
    }
    if (now < roar.until) return variant.roar[Math.min(variant.roar.length - 1, Math.floor((now - roar.startedAt) / WARLORD_ROAR_FRAME_MS))];
    return variant.idlePose;
  }

  // The hostile people among the mobs: they die with a cry, not a monster's.
  const peopleMobs = new Set<string>();
  function syncMobs(snapshot: MobSnapshot[], falls?: Set<string>) {
    friendsMoved();
    const seenIds = new Set(snapshot.map((m) => m.id));
    dropSiegeWrecks("mob", mobSprites, seenIds, mobFacing, falls);
    // A prisoner led into a cell or let go has not died.
    for (const id of Array.from(mobSprites.keys())) if (isBound(id) && !seenIds.has(id)) { destroyVisual(mobSprites, id); boundWay.delete(id); }
    pruneMissing(mobSprites, seenIds, falls, (id) => (peopleMobs.has(id) ? "colonist_death" : "monster_death"));
    peopleMobs.clear();
    for (const m of snapshot) if (isPersonMob(m.kind)) peopleMobs.add(m.id);
    for (const id of Array.from(mobAnim.keys())) {
      if (!seenIds.has(id)) mobAnim.delete(id);
    }
    for (const id of Array.from(warlordRoar.keys())) {
      if (!seenIds.has(id)) warlordRoar.delete(id);
    }
    for (const m of snapshot) if (SIEGE_WRECK_URLS.mob[m.kind]) siegeIds.mob.set(m.id, m.kind);
    pruneFacing(mobFacing, seenIds);
    for (const m of snapshot){upsertMob(m);const e=mobSprites.get(m.id)!;
      deathArt.set(e, m.boss==="warlord" ? "ogreWarlord" : m.kind==="goblinRider" && m.mark ? "goblinRiderVet" : m.kind);
      e.groundX=m.x;e.groundY=m.y+(MOB_VISUALS[m.kind]??MOB_VISUALS.goblin).radius;}
  }

  return {
    syncPlayers, drawWagonRoutes, syncColonists, syncMobs,
  };
}
