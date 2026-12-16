// effects.ts: everything short-lived over the world: hits, arrows, spells, smoke, healing and ward glows, moving tile art.
import { type ActiveEffect, type FacingMap, type FireOverlay, type SiteView } from "./types";
import { Application, Container, Sprite, Text, Texture } from "pixi.js";
import { type AttackEffect, type ColonistSnapshot, type MobSnapshot, type PlayerSnapshot, type SpellId, TILE_SIZE, TileType } from "@colony/shared/protocol";
import { BLOOD_HIT_CHANCE, BLOOD_HIT_SIZE, BLOOD_HIT_VARIANTS, type EntityVisual, FIRE_FLAME_WIDTH, FIRE_SMOKE_MS } from "../worldVisuals";
import { sound } from "../soundTriggers";
import { heroImpact } from "../playerCombat";

export interface EffectsContext {
  app: Application;
  TILE_ANIM_TEXTURES: Map<number, { frames: Texture[]; frameMs: number; phased: boolean; }>;
  FIRE_FRAMES: Texture[];
  FIRE_FRAME_MS: 130;
  FX_TEXTURES: { slash: Texture; spark: Texture; poof: Texture; arrow: Texture; };
  FX_ANIM_TEXTURES: Record<"build" | "upgrade" | "heal" | "poison" | "wardPulse" | "wardLapse", Texture[]>;
  colonistFacing: FacingMap;
  mobFacing: FacingMap;
  playerFacing: FacingMap;
  applyFacing: (sprite: Sprite, facingRight: boolean) => void;
  BOULDER_TEXTURES: Texture[];
  BOULDER_IMPACT_TEXTURES: Texture[] | null;
  triggerPlayerAttackAnim: (id: string) => void;
  worldLayer: Container;
  playerSprites: Map<string, EntityVisual>;
  colonistSprites: Map<string, EntityVisual>;
  mobSprites: Map<string, EntityVisual>;
  stampBlood: (x: number, y: number, variants: number[], size: number) => void;
  tileSpriteLayer: Container;
  tileSprites: Map<number, Sprite>;
  animatedTiles: Map<number, number>;
  tileAnimTexture: (index: number, tile: number, now: number) => Texture | undefined;
  indexToTile: (index: number) => { tx: number; ty: number; };
  fireOverlays: Map<number, FireOverlay>;
  readonly myId: string | null;
  readonly tileSize: number;
  readonly worldTilesX: number;
  readonly worldTilesY: number;
  readonly tiles: number[];
  readonly constructionSites: Map<number, SiteView>;
  readonly damagedBuildings: Map<number, number>;
  readonly latestPlayersForSpells: PlayerSnapshot[];
  readonly latestColonists: ColonistSnapshot[];
  readonly latestMobs: MobSnapshot[];
}

export function createEffects(game: EffectsContext) {
  const {
    app, TILE_ANIM_TEXTURES, FIRE_FRAMES, FIRE_FRAME_MS, FX_TEXTURES, FX_ANIM_TEXTURES, colonistFacing, mobFacing,
    playerFacing, applyFacing, BOULDER_TEXTURES, BOULDER_IMPACT_TEXTURES, triggerPlayerAttackAnim, worldLayer,
    playerSprites, colonistSprites, mobSprites, stampBlood, tileSpriteLayer, tileSprites, animatedTiles,
    tileAnimTexture, indexToTile, fireOverlays,
  } = game;



  const activeEffects: ActiveEffect[] = [];
  // Rendered size (px, longest side) of each effect sprite in world space.
  const FX_SIZE = { slash: 22, spark: 14, poof: 30, arrow: 18, shamanBolt: 12 };
  const SHAMAN_BOLT_TINT = 0xb98cff;
  const BOULDER_SIZE = 12;
  const BOULDER_TINT = 0x7a5530;
  const BOULDER_PUFF_SIZE = 40;
  const BOULDER_PUFF_TINT = 0xb09070;
  const PROJECTILE_PX_PER_MS = 0.5;

  function addFx(
    texture: Texture,
    size: number,
    x: number,
    y: number,
    durationMs: number,
    update: ActiveEffect["update"],
    onEnd?: () => void
  ): Sprite {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(size / Math.max(texture.width, texture.height));
    sprite.position.set(x, y);
    worldLayer.addChild(sprite);
    activeEffects.push({ sprite, startedAt: performance.now(), durationMs, update, onEnd });
    return sprite;
  }

  function fadeOut(sprite: Sprite, t: number) {
    sprite.alpha = 1 - t * t;
  }

  function spawnImpactSpark(x: number, y: number, tint = 0xffffff) {
    const spark = addFx(FX_TEXTURES.spark, FX_SIZE.spark, x, y, 140, fadeOut);
    spark.tint = tint;
  }

  // Dark smoke rising off a burning building (fx-poof, tinted; see syncDamagedBuildings).
  function spawnSmokePuff(x: number, y: number) {
    const base = FX_SIZE.poof / Math.max(FX_TEXTURES.poof.width, FX_TEXTURES.poof.height);
    const puff = addFx(FX_TEXTURES.poof, FX_SIZE.poof, x, y, 1200, (s, t) => {
      s.scale.set(base * (0.6 + 0.8 * t));
      s.y = y - 18 * t;
      s.alpha = 0.55 * (1 - t);
    });
    puff.tint = 0x4a4440;
  }

  function spawnDeathPoof(x: number, y: number) {
    const base = FX_SIZE.poof / Math.max(FX_TEXTURES.poof.width, FX_TEXTURES.poof.height);
    addFx(FX_TEXTURES.poof, FX_SIZE.poof, x, y, 420, (s, t) => {
      s.scale.set(base * (0.7 + 0.5 * t));
      s.y = y - 6 * t;
      s.alpha = 1 - t;
    });
  }

  // VFX sheet 2 one-shot: steps through the set's 4 frames, fading over the last quarter. `under`
  // puts it in the tile layer just beneath the tile at `underIndex` (the ward rings sit under the stone).
  const FX_ANIM_SIZE = { build: 30, upgrade: 30, heal: 22, poison: 20, wardPulse: 56, wardLapse: 56 };
  function spawnFxAnim(kind: keyof typeof FX_ANIM_TEXTURES, x: number, y: number, durationMs: number, underIndex?: number) {
    const frames = FX_ANIM_TEXTURES[kind];
    const sprite = addFx(frames[0], FX_ANIM_SIZE[kind], x, y, durationMs, (s, t) => {
      const frame = frames[Math.min(frames.length - 1, Math.floor(t * frames.length))];
      if (s.texture !== frame) s.texture = frame;
      s.alpha = t < 0.75 ? 1 : (1 - t) * 4;
    });
    sprite.anchor.set(0.5, 1);
    if (underIndex !== undefined) {
      tileSpriteLayer.addChild(sprite);
      sprite.zIndex = underIndex - 0.5;
    }
  }
  const tileCenter = (tx: number, ty: number) => ({ x: tx * game.tileSize + game.tileSize / 2, y: ty * game.tileSize + game.tileSize / 2 });
  // A Ward Stone's lapse lets a Half-Latch through at the stone (server checkWardStoneLapses), so a
  // Half-Latch first appearing on or next to a Ward Stone marks the lapse there.
  function maybeWardLapseFx(x: number, y: number) {
    const tx = Math.floor(x / game.tileSize);
    const ty = Math.floor(y / game.tileSize);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= game.worldTilesX || ny >= game.worldTilesY) continue;
        if (game.tiles[ny * game.worldTilesX + nx] !== TileType.WardStone) continue;
        const c = tileCenter(nx, ny);
        spawnFxAnim("wardLapse", c.x, c.y + game.tileSize / 2, 900, ny * game.worldTilesX + nx);
        return;
      }
    }
  }
  // Heal / ward-pulse cues from colonist state: one effect per bishop every HEAL_FX_MS while healing,
  // and per ward priest every WARD_FX_MS while tending its stone (its post).
  const HEAL_FX_MS = 900;
  const WARD_FX_MS = 1800;
  const stateFxAt = new Map<string, number>();
  const BUILD_FX_MS = 1500;
  function stateFx(c: ColonistSnapshot, now: number) {
    if (c.state === "building" || c.state === "repairing") {
      // Builders hammering: a build puff at the site (or damaged building) they work, the nearest one.
      const last = stateFxAt.get(c.id) ?? 0;
      if (now - last < BUILD_FX_MS) return;
      stateFxAt.set(c.id, now);
      let best: { tx: number; ty: number } | null = null;
      let bestD = game.tileSize * 2;
      for (const index of (c.state === "building" ? game.constructionSites : game.damagedBuildings).keys()) {
        const t = indexToTile(index);
        const d = Math.hypot(t.tx * game.tileSize + game.tileSize / 2 - c.x, t.ty * game.tileSize + game.tileSize / 2 - c.y);
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
      if (best) {
        const p = tileCenter(best.tx, best.ty);
        spawnFxAnim("build", p.x, p.y + game.tileSize / 2, 700);
      }
      return;
    }
    const healing = c.state === "healing";
    if (!healing && c.state !== "warding") return;
    const last = stateFxAt.get(c.id) ?? 0;
    if (now - last < (healing ? HEAL_FX_MS : WARD_FX_MS)) return;
    stateFxAt.set(c.id, now);
    if (healing) {
      spawnFxAnim("heal", c.x, c.y + 10, 600);
    } else {
      const p = tileCenter(c.postX, c.postY);
      spawnFxAnim("wardPulse", p.x, p.y + game.tileSize / 2, 1000, c.postY * game.worldTilesX + c.postX);
    }
  }

  // Effects don't carry the attacker: whoever stands at the origin turns to face the target, so
  // fighters slash at each other rather than facing the way they last walked. The facing sticks
  // until the unit next moves horizontally (see getFacing).
  function faceAttacker(e: AttackEffect) {
    const dx = e.toX - e.fromX;
    if (Math.abs(dx) < 1) return;
    const right = dx > 0;
    const at = (x: number, y: number) => Math.abs(x - e.fromX) < 2 && Math.abs(y - e.fromY) < 2;
    const face = (map: FacingMap, sprites: Map<string, EntityVisual>, units: { id: string; x: number; y: number }[]) => {
      for (const u of units) {
        if (!at(u.x, u.y)) continue;
        const prev = map.get(u.id);
        if (prev) prev.facingRight = right;
        else map.set(u.id, { lastX: u.x, facingRight: right });
        const s = sprites.get(u.id)?.sprite;
        if (s instanceof Sprite) applyFacing(s, right);
      }
    };
    face(playerFacing, playerSprites, game.latestPlayersForSpells);
    face(colonistFacing, colonistSprites, game.latestColonists);
    face(mobFacing, mobSprites, game.latestMobs);
  }

  // Hero phase 4: spell casts (PLACEHOLDER art, reusing the existing effect sprites): fire bolt = the shaman
  // bolt tinted orange, thunder = a big pale-blue spark burst, frost = a blue poof, heal = the green heal
  // sparks, ward = the ward pulse, rally = a red poof + spark (banner), summon = a grey poof, curse = a purple poof.
  const SPELL_FX_TINT: Record<SpellId, number> = {
    fireBolt: 0xff8a2a, thunder: 0xcfe0ff, frost: 0x7cc8ff, heal: 0x7fe07f, ward: 0xf2d36b, rallyBanner: 0xd04a3a, summon: 0x9aa0b0, curse: 0xb05be0,
  };
  function spellPoof(x: number, y: number, tint: number, size = 44, ms = 600) {
    const base = size / Math.max(FX_TEXTURES.poof.width, FX_TEXTURES.poof.height);
    const puff = addFx(FX_TEXTURES.poof, size, x, y, ms, (sp, t) => {
      sp.scale.set(base * (0.6 + 0.7 * t));
      sp.alpha = 0.9 * (1 - t);
    });
    puff.tint = tint;
  }
  function spawnSpellEffect(e: AttackEffect & { spell: SpellId }) {
    const tint = SPELL_FX_TINT[e.spell];
    if (e.spell === "fireBolt") {
      const distance = Math.hypot(e.toX - e.fromX, e.toY - e.fromY);
      const bolt = addFx(FX_TEXTURES.spark, FX_SIZE.shamanBolt * 1.6, e.fromX, e.fromY, Math.min(320, Math.max(80, distance / PROJECTILE_PX_PER_MS)),
        (sp, t) => sp.position.set(e.fromX + (e.toX - e.fromX) * t, e.fromY + (e.toY - e.fromY) * t),
        () => spellPoof(e.toX, e.toY, tint, 30, 400));
      bolt.tint = tint;
      sound.play("spell_fire", { x: e.fromX, y: e.fromY });
      return;
    }
    if (e.spell === "heal") {
      spawnFxAnim("heal", e.toX, e.toY + 10, 700);
      sound.play("heal_chime", { x: e.toX, y: e.toY });
      return;
    }
    if (e.spell === "ward") {
      spawnFxAnim("wardPulse", e.toX, e.toY + 16, 900);
      sound.play("spell_ward", { x: e.toX, y: e.toY });
      return;
    }
    if (e.spell === "thunder") {
      for (let i = 0; i < 5; i++) {
        const sx = e.toX + (Math.random() - 0.5) * TILE_SIZE * 2;
        const sy = e.toY + (Math.random() - 0.5) * TILE_SIZE * 2;
        const spark = addFx(FX_TEXTURES.spark, 26, sx, sy, 380, fadeOut);
        spark.tint = tint;
      }
      spellPoof(e.toX, e.toY, 0x8fa8ff, 80, 450);
      sound.play("spell_thunder", { x: e.toX, y: e.toY });
      return;
    }
    const spellKey = e.spell === "frost" ? "spell_frost" : e.spell === "rallyBanner" ? "rally_horn" : e.spell === "curse" ? "spell_curse" : "spell_ward";
    sound.play(spellKey, { x: e.toX, y: e.toY });
    const size = e.spell === "frost" ? 90 : e.spell === "rallyBanner" ? 70 : 44;
    spellPoof(e.toX, e.toY, tint, size, e.spell === "rallyBanner" ? 900 : 600);
    if (e.spell === "rallyBanner") spawnImpactSpark(e.toX, e.toY - 14, 0xf2c94c);
  }

  function spawnEffect(e: AttackEffect) {
    if(e.heroImpact){
      spawnImpactSpark(e.toX,e.toY-8,0xf0cc88);
      if(e.heroImpact.id===game.myId)heroImpact({x:e.fromX,y:e.fromY},{x:e.toX,y:e.toY});
      const label=new Text({text:String(e.heroImpact.damage),style:{fontSize:12,fill:0xffefcb,stroke:{color:0x302019,width:2}}});
      label.position.set(e.toX,e.toY-22);label.zIndex=1e7;worldLayer.addChild(label);
      window.setTimeout(()=>label.destroy(),350);
      if(!e.melee){sound.play("sword_hit",{x:e.toX,y:e.toY});return;}
    }
    if (e.spell) {
      spawnSpellEffect(e as AttackEffect & { spell: SpellId });
      return;
    }
    faceAttacker(e);
    // Match server coordinates, not the rendered foot anchor; includes remote bows and mounted attacks.
    if (!e.boulder) for (const p of game.latestPlayersForSpells) {
      if (Math.abs(p.x-e.fromX)<2 && Math.abs(p.y-e.fromY)<2) triggerPlayerAttackAnim(p.id);
    }
    const angle = Math.atan2(e.toY - e.fromY, e.toX - e.fromX);
    if (e.boulder) {
      // Catapult boulder (one of the fx-boulder rocks, SPRITES.md #42): a slow tumbling arc, then the
      // 4-frame dust impact where it lands. Falls back to a brown-tinted spark and poof without that art.
      const distance = Math.hypot(e.toX - e.fromX, e.toY - e.fromY);
      const durationMs = Math.min(1100, Math.max(350, distance / 0.35));
      const arc = Math.min(90, distance * 0.35);
      const rock = BOULDER_TEXTURES.length > 0 ? BOULDER_TEXTURES[Math.floor(Math.random() * BOULDER_TEXTURES.length)] : null;
      const boulder = addFx(rock ?? FX_TEXTURES.spark, BOULDER_SIZE, e.fromX, e.fromY, durationMs, (sp, t) => {
        sp.position.set(e.fromX + (e.toX - e.fromX) * t, e.fromY + (e.toY - e.fromY) * t - Math.sin(Math.PI * t) * arc);
        sp.rotation = t * 6;
      }, () => {
        sound.play("boulder_impact", { x: e.toX, y: e.toY });
        const frames = BOULDER_IMPACT_TEXTURES;
        if (frames) {
          const impact = addFx(frames[0], BOULDER_PUFF_SIZE, e.toX, e.toY + 6, 560, (sp, t) => {
            const frame = frames[Math.min(frames.length - 1, Math.floor(t * frames.length))];
            if (sp.texture !== frame) sp.texture = frame;
            sp.alpha = t < 0.75 ? 1 : (1 - t) * 4;
          });
          impact.anchor.set(0.5, 1);
          return;
        }
        const puff = addFx(FX_TEXTURES.poof, BOULDER_PUFF_SIZE, e.toX, e.toY, 500, (sp, t) => {
          sp.alpha = 1 - t * t;
          sp.scale.set((BOULDER_PUFF_SIZE / Math.max(sp.texture.width, sp.texture.height)) * (0.7 + 0.6 * t));
        });
        puff.tint = BOULDER_PUFF_TINT;
      });
      if (!rock) boulder.tint = BOULDER_TINT;
      return;
    }
    // Soldier levels: a veteran blocked the blow: a steel spark, no blood.
    if (e.blocked) spawnImpactSpark(e.toX, e.toY - 10, 0xdfe9ff);
    if (e.melee) {
      if (!e.blocked && Math.random() < BLOOD_HIT_CHANCE) stampBlood(e.toX, e.toY, BLOOD_HIT_VARIANTS, BLOOD_HIT_SIZE);
      sound.play("sword_hit", { x: e.toX, y: e.toY });
      const slash = addFx(FX_TEXTURES.slash, FX_SIZE.slash, e.toX, e.toY, 160, fadeOut);
      slash.rotation = angle;
      // Giant Spider bites poison (server: mob.kind === "giantSpider"); the effect's origin is the spider.
      if (game.latestMobs.some((m) => m.kind === "giantSpider" && Math.abs(m.x - e.fromX) < 2 && Math.abs(m.y - e.fromY) < 2)) {
        spawnFxAnim("poison", e.toX, e.toY + 8, 650);
      }
      return;
    }
    // Ranged attacks don't carry the attacker's kind; a Dark Shaman standing at the origin casts a
    // purple bolt instead of an arrow.
    const isShaman = game.latestMobs.some(
      (m) => m.kind === "darkShaman" && Math.abs(m.x - e.fromX) < 2 && Math.abs(m.y - e.fromY) < 2
    ) || game.latestColonists.some((c) => c.heroClass === "mage" && Math.abs(c.x - e.fromX) < 2 && Math.abs(c.y - e.fromY) < 2);
    const distance = Math.hypot(e.toX - e.fromX, e.toY - e.fromY);
    const durationMs = Math.min(260, Math.max(60, distance / PROJECTILE_PX_PER_MS));
    const tint = isShaman ? SHAMAN_BOLT_TINT : 0xffffff;
    // Shaman / mage bolts are magic, not arrows: a spell zip instead of the bow.
    sound.play(isShaman ? "magic_bolt" : "arrow_shoot", { x: e.fromX, y: e.fromY });
    const projectile = addFx(
      isShaman ? FX_TEXTURES.spark : FX_TEXTURES.arrow,
      isShaman ? FX_SIZE.shamanBolt : FX_SIZE.arrow,
      e.fromX,
      e.fromY,
      durationMs,
      (s, t) => s.position.set(e.fromX + (e.toX - e.fromX) * t, e.fromY + (e.toY - e.fromY) * t),
      () => {
        spawnImpactSpark(e.toX, e.toY, tint);
        if (!isShaman) sound.play("arrow_hit", { x: e.toX, y: e.toY });
      }
    );
    projectile.rotation = angle;
    projectile.tint = tint;
  }

  app.ticker.add(() => {
    const now = performance.now();
    for (let i = activeEffects.length - 1; i >= 0; i--) {
      const fx = activeEffects[i];
      const t = Math.min(1, (now - fx.startedAt) / fx.durationMs);
      fx.update(fx.sprite, t);
      if (t >= 1) {
        fx.sprite.destroy();
        activeEffects.splice(i, 1);
        fx.onEnd?.();
      }
    }
  });

  // Shared clock for every looping tile (fire flicker, water ripple): one pass over the animated
  // slots, and only on a frame boundary of the fastest loop, not per sprite or per render frame.
  let lastTileAnimStep = -1;
  const tileAnimStepMs = Math.min(...Array.from(TILE_ANIM_TEXTURES.values(), (a) => a.frameMs));
  app.ticker.add(() => {
    const now = performance.now();
    const step = Math.floor(now / tileAnimStepMs);
    if (step === lastTileAnimStep) return;
    lastTileAnimStep = step;
    for (const [index, tile] of animatedTiles) {
      const sprite = tileSprites.get(index);
      const texture = tileAnimTexture(index, tile, now);
      if (sprite && sprite.parent===tileSpriteLayer && texture && sprite.texture !== texture) sprite.texture = texture;
    }
    // Building fires share the campfire loop's clock; tier 2+ also puffs smoke now and then.
    const fireFrame = Math.floor(now / FIRE_FRAME_MS);
    for (const o of fireOverlays.values()) {
      if (o.tier <= 0) continue;
      o.flame.texture = FIRE_FRAMES[(fireFrame + o.phase) % FIRE_FRAMES.length];
      if (o.tier >= 2 && now >= o.nextSmokeAt) {
        o.nextSmokeAt = now + FIRE_SMOKE_MS * (0.75 + 0.5 * Math.random());
        spawnSmokePuff(o.flame.x, o.flame.y - FIRE_FLAME_WIDTH[o.tier]);
      }
    }
  });

  return {
    tileCenter, spawnFxAnim, activeEffects, spawnDeathPoof, addFx, stateFxAt, stateFx, maybeWardLapseFx, spawnEffect,
  };
}
