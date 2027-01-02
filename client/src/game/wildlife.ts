// wildlife.ts: animals that only exist on this screen (birds, rabbits, fish), the server's wildlife and livestock, and captives.
import { groundDepth, setDepth } from "../sceneDepth";
import { createLivestock } from "../animals";
import { type ActiveEffect, type Critter, type CritterKind, type WildlifeSet } from "./types";
import { BLOOD_HIT_SIZE, BLOOD_HIT_VARIANTS, COLONIST_SPRITE_HEIGHT, DEER_FALLEN_MS, DEER_GRAZE_URLS, DEER_WALK_URLS, WILDLIFE, WILDLIFE_ART, WILDLIFE_FRAME_MS, WILDLIFE_OPTIONAL_URLS, WILDLIFE_RUN_FRAME_MS } from "../worldVisuals";
import { Application, Container, Graphics, Sprite, Texture } from "pixi.js";
import { type ColonistKind, HEARTH_SNAPSHOT_STRIDE, WILDLIFE_KINDS, WILDLIFE_SNAPSHOT_STRIDE, type WildlifeKind, WildlifeState } from "@colony/shared/protocol";

export interface WildlifeContext {
  app: Application;
  loadedTextures: Record<string, Texture>;
  optionalTextures: Record<string, Texture>;
  COLONIST_TEXTURES: Record<ColonistKind, Texture>;
  DEER_FALLEN_TEXTURE: Texture;
  worldLayer: Container;
  decorSpriteLayer: Container;
  sendMessage: (msg: object) => void;
  stampBlood: (x: number, y: number, variants: number[], size: number) => void;
  tileSpriteLayer: Container;
  WILDLIFE_TEXTURES: { crow: Texture[]; frog: Texture[]; };
  critters: Critter[];
  critterTileOk: (kind: "crow" | "frog", tx: number, ty: number) => boolean;
  pickCritterSpot: (kind: "crow" | "frog", cx: number, cy: number, radius: number) => { x: number; y: number; } | null;
  readonly camZoom: number;
  readonly tileSize: number;
  readonly worldTilesX: number;
  readonly worldTilesY: number;
  // The map comes in pieces (nothing of it is known when a world opens).
  readonly streamed: object | null;
  readonly activeEffects: ActiveEffect[];
}

export function createWildlife(game: WildlifeContext) {
  const {
    app, loadedTextures, optionalTextures, COLONIST_TEXTURES, DEER_FALLEN_TEXTURE, worldLayer, decorSpriteLayer,
    sendMessage, stampBlood, tileSpriteLayer, WILDLIFE_TEXTURES, critters, critterTileOk, pickCritterSpot,
  } = game;


  const critterZ = (x:number,y:number)=>groundDepth(x,y,game.worldTilesX,game.tileSize);
  const livestock = createLivestock({ layer: tileSpriteLayer, tileSize: () => game.tileSize, worldTilesX: () => game.worldTilesX, zOf: critterZ,interact:(animalId)=>sendMessage({type:"interact",animalId}) });
  function spawnWildlife() {
    for (const c of critters) c.sprite.destroy();
    critters.length = 0;
    const eligible: Record<CritterKind, number[]> = { crow: [], frog: [] };
    // A map that arrives in pieces is all bare plains until they come: every tile suits a crow and none a frog, so there
    // is nothing to look through (a million tiles on a Vast map, half a second of the loading screen).
    const bare = game.streamed ? game.worldTilesX * game.worldTilesY : 0;
    if (!bare) for (let ty = 0; ty < game.worldTilesY; ty++) {
      for (let tx = 0; tx < game.worldTilesX; tx++) {
        for (const kind of ["crow", "frog"] as CritterKind[]) {
          if (critterTileOk(kind, tx, ty)) eligible[kind].push(ty * game.worldTilesX + tx);
        }
      }
    }
    for (const kind of ["crow", "frog"] as CritterKind[]) {
      const spots = eligible[kind], room = kind === "crow" && bare ? bare : spots.length;
      const def = WILDLIFE[kind];
      const count = Math.min(def.max, Math.floor(room / def.tilesPer));
      const textures = WILDLIFE_TEXTURES[kind];
      if (!textures.every(Boolean)) continue;
      for (let i = 0; i < count; i++) {
        const pick = Math.floor(Math.random() * room), index = bare ? pick : spots[pick];
        const x = ((index % game.worldTilesX) + 0.5) * game.tileSize;
        const y = (Math.floor(index / game.worldTilesX) + 0.7) * game.tileSize;
        const sprite = new Sprite(textures[0]);
        sprite.anchor.set(0.5, 1);
        sprite.scale.set(def.size / textures[0].width);
        sprite.position.set(x, y);
        // Depth-sorted among the tile art like a prop on the tile it stands on (see setTileSprite's
        // row-major zIndex), so a frog behind a cottage is hidden by it. Updated only on a tile change.
        sprite.zIndex = critterZ(x, y);
        tileSpriteLayer.addChild(sprite);
        critters.push({
          kind, sprite, homeX: x, homeY: y, x, y, fromX: x, fromY: y, toX: x, toY: y,
          moving: false, moveMs: 0, elapsedMs: 0, restMs: Math.random() * 6000, phase: Math.floor(Math.random() * 4),
        });
      }
    }
  }
  // Wander radius (tiles) around home, travel speed (px/s) and rest range (ms) per kind.
  const CRITTER_MOVE = {
    crow: { radius: 7, speed: 70, restMin: 4000, restMax: 14000 },
    frog: { radius: 2, speed: 40, restMin: 1500, restMax: 6000 },
  };
  const CRITTER_FRAME_MS = 160;
  app.ticker.add((ticker) => {
    if (critters.length === 0) return;
    const dt = ticker.deltaMS;
    const clock = Math.floor(performance.now() / CRITTER_FRAME_MS);
    for (const c of critters) {
      const move = CRITTER_MOVE[c.kind];
      if (!c.moving) {
        c.restMs -= dt;
        if (c.restMs <= 0) {
          const spot = pickCritterSpot(c.kind, c.homeX, c.homeY, move.radius);
          if (spot) {
            c.fromX = c.x;
            c.fromY = c.y;
            c.toX = spot.x;
            c.toY = spot.y;
            c.moveMs = Math.max(250, (Math.hypot(spot.x - c.x, spot.y - c.y) / move.speed) * 1000);
            c.elapsedMs = 0;
            c.moving = true;
          } else {
            c.restMs = move.restMin;
          }
        }
      } else {
        c.elapsedMs += dt;
        const t = Math.min(1, c.elapsedMs / c.moveMs);
        c.x = c.fromX + (c.toX - c.fromX) * t;
        c.y = c.fromY + (c.toY - c.fromY) * t;
        if (Math.abs(c.toX - c.fromX) > 0.5) {
          c.sprite.scale.x = Math.abs(c.sprite.scale.x) * (c.toX > c.fromX ? 1 : -1);
        }
        if (t >= 1) {
          c.moving = false;
          c.restMs = move.restMin + Math.random() * (move.restMax - move.restMin);
        }
      }
      // Crows fly and frogs hop: lift the sprite along an arc while moving (purely visual).
      const t = c.moving ? Math.min(1, c.elapsedMs / c.moveMs) : 0;
      const lift = c.kind === "crow" ? Math.sin(Math.PI * t) * 14 : c.kind === "frog" ? Math.sin(Math.PI * t) * 5 : 0;
      c.sprite.position.set(c.x, c.y - lift);
      // A crow in flight passes over everything on the ground.
      const z = c.kind === "crow" && c.moving ? Number.MAX_SAFE_INTEGER : critterZ(c.x, c.y);
      setDepth(c.sprite, z);
      const f = clock + c.phase;
      if (c.kind === "crow") {
        // Perched: frame 0. Flying: flap through frames 1-3.
        c.sprite.texture = c.moving ? WILDLIFE_TEXTURES.crow[1 + (f % 3)] : WILDLIFE_TEXTURES.crow[0];
      } else {
        // Sit (0), leap (1) mid-hop, land (2) at the very end.
        c.sprite.texture = WILDLIFE_TEXTURES.frog[!c.moving ? 0 : t < 0.85 ? 1 : 2];
      }
    }
  });

  // ---- Server wildlife (huntable game; see WILDLIFE_ART) ----
  const deerWalkTextures = DEER_WALK_URLS.map((u) => loadedTextures[u]);
  const deerGrazeTextures = DEER_GRAZE_URLS.map((u) => loadedTextures[u]);
  const loadedAll = (urls: string[]) => urls.length > 0 && urls.every((u) => optionalTextures[u]);
  const WILDLIFE_SETS = Object.fromEntries(
    WILDLIFE_KINDS.map((kind) => {
      const opt = WILDLIFE_OPTIONAL_URLS[kind];
      const ownWalk = loadedAll(opt.walk);
      const walk = ownWalk ? opt.walk.map((u) => optionalTextures[u]) : deerWalkTextures;
      const idle = loadedAll(opt.idle)
        ? opt.idle.map((u) => optionalTextures[u])
        : ownWalk
          ? [walk[0]]
          : deerGrazeTextures;
      const run = loadedAll(opt.run) ? opt.run.map((u) => optionalTextures[u]) : walk;
      // Stand-in deer frames are tinted per kind; a kind's own art is drawn as is.
      const tint = ownWalk || kind === "deer" ? 0xffffff : WILDLIFE_ART[kind].tint;
      return [kind, { walk, idle, run, tint }];
    })
  ) as Record<WildlifeKind, WildlifeSet>;
  const wildlifeSprites = new Map<number, { sprite: Sprite; kind: WildlifeKind; lastX: number; phase: number }>();
  // `flat` is the snapshot's flattened list (WILDLIFE_SNAPSHOT_STRIDE numbers per animal). An animal
  // that disappears was killed (nothing else removes one), so it leaves a small blood stain.
  // Prisoners (snapshot `hearths`: [index, permille, prisoners, guarded]): stand-in captives at camp hearths, the
  // villager art tinted grey with a rope loop at the wrists (SPRITES.md "Prisoner / captive" is pending). At most
  // CAPTIVES_SHOWN per camp; a fallen camp (permille -1) shows the freed ones still waiting for beds, untied.
  const CAPTIVES_SHOWN = 6;
  const CAPTIVE_TINT = 0x9aa0ac;
  const captiveSprites = new Map<string, Container>();
  function syncCaptives(flat: number[]) {
    const seen = new Set<string>();
    const margin = 320, left = -worldLayer.position.x / game.camZoom - margin, top = -worldLayer.position.y / game.camZoom - margin;
    const right = left + app.screen.width / game.camZoom + 2 * margin, bottom = top + app.screen.height / game.camZoom + 2 * margin;
    for (let i = 0; i + HEARTH_SNAPSHOT_STRIDE <= flat.length; i += HEARTH_SNAPSHOT_STRIDE) {
      const index = flat[i];
      const waiting = flat[i + 1] < 0;
      const n = Math.min(CAPTIVES_SHOWN, flat[i + 2] ?? 0);
      const hx = (index % game.worldTilesX) + 0.5;
      const hy = Math.floor(index / game.worldTilesX) + 0.5;
      // Only those near the view: a big world holds hundreds of prisoners, and each one shown costs every frame.
      if (hx * game.tileSize < left || hx * game.tileSize > right || hy * game.tileSize < top || hy * game.tileSize > bottom) continue;
      for (let k = 0; k < n; k++) {
        const key = `${index}:${k}:${waiting ? "w" : "c"}`;
        seen.add(key);
        if (captiveSprites.has(key)) continue;
        // A ring around the fire, 1.3 tiles out, evenly spaced from a per-camp start angle.
        const a = (index % 7) * 0.9 + (k / Math.max(n, 1)) * Math.PI * 2;
        const x = (hx + Math.cos(a) * 1.3) * game.tileSize;
        const y = (hy + Math.sin(a) * 1.3) * game.tileSize;
        const box = new Container();
        const tex = COLONIST_TEXTURES.villager;
        const body = new Sprite(tex);
        body.anchor.set(0.5, 1);
        body.scale.set(COLONIST_SPRITE_HEIGHT / tex.height);
        body.tint = 0xffffff;
        box.addChild(body);
        if (!waiting) {
          const rope = new Graphics();
          rope.ellipse(0, -COLONIST_SPRITE_HEIGHT * 0.42, 5, 2.5).stroke({ width: 1.5, color: 0x5a3a1a });
          box.addChild(rope);
        }
        box.position.set(x, y + game.tileSize * 0.2);
        box.zIndex = critterZ(x, y);
        tileSpriteLayer.addChild(box);
        captiveSprites.set(key, box);
      }
    }
    for (const [key, box] of captiveSprites) {
      if (seen.has(key)) continue;
      box.destroy({ children: true });
      captiveSprites.delete(key);
    }
  }

  function syncWildlife(flat: number[], deaths: ReturnType<typeof import("./deaths").deathLayer>, falls?: ReadonlySet<string>) {
    const seen = new Set<number>();
    const now = performance.now();
    for (let i = 0; i + WILDLIFE_SNAPSHOT_STRIDE <= flat.length; i += WILDLIFE_SNAPSHOT_STRIDE) {
      const id = flat[i];
      const kind = WILDLIFE_KINDS[flat[i + 1]] ?? "deer";
      const x = flat[i + 2];
      const y = flat[i + 3];
      const state = flat[i + 4] as WildlifeState;
      seen.add(id);
      const set = WILDLIFE_SETS[kind];
      let entry = wildlifeSprites.get(id);
      if (!entry) {
        const sprite = new Sprite(set.walk[0]);
        sprite.anchor.set(0.5, 1);
        sprite.scale.set(WILDLIFE_ART[kind].size / set.walk[0].width);
        sprite.tint = 0xffffff;
        tileSpriteLayer.addChild(sprite);
        entry = { sprite, kind, lastX: x, phase: Math.floor(Math.random() * 4) };
        wildlifeSprites.set(id, entry);
      }
      const { sprite } = entry;
      // Feet a little below the server position (the tile-centre point), like the old critters.
      sprite.position.set(x, y + game.tileSize * 0.2);
      const z = critterZ(x, y);
      setDepth(sprite, z);
      const running = state === WildlifeState.Flee || state === WildlifeState.Charge;
      const frames = running ? set.run : state === WildlifeState.Walk ? set.walk : set.idle;
      const frameMs = running ? WILDLIFE_RUN_FRAME_MS : state === WildlifeState.Walk ? WILDLIFE_FRAME_MS : WILDLIFE_FRAME_MS * 4;
      sprite.texture = frames[(Math.floor(now / frameMs) + entry.phase) % frames.length];
      const scale = WILDLIFE_ART[kind].size / set.walk[0].width;
      if (Math.abs(x - entry.lastX) > 0.5) sprite.scale.x = x > entry.lastX ? scale : -scale;
      entry.lastX = x;
    }
    for (const [id, entry] of Array.from(wildlifeSprites)) {
      if (seen.has(id)) continue;
      const x = entry.sprite.position.x;
      const y = entry.sprite.position.y;
      const stain = () => stampBlood(x, y - game.tileSize * 0.2, BLOOD_HIT_VARIANTS, BLOOD_HIT_SIZE);
      // A killed deer lies where it fell for a moment, then leaves its stain (other game: just the stain).
      if (falls?.has("w:"+id)) {
        const scale = entry.sprite.scale.x;
        const playing = deaths.play(entry.kind, tileSpriteLayer, x, y, Math.abs(scale), scale < 0);
        if (!playing && entry.kind === "deer" && DEER_FALLEN_TEXTURE) spawnFallenDeer(x, y, scale < 0, stain);
        else stain();
      }
      entry.sprite.destroy();
      wildlifeSprites.delete(id);
    }
  }
  function spawnFallenDeer(x: number, y: number, facingLeft: boolean, onEnd: () => void) {
    const texture = DEER_FALLEN_TEXTURE!;
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 1);
    const scale = (WILDLIFE_ART.deer.size * 1.15) / texture.width;
    sprite.scale.set(facingLeft ? -scale : scale, scale);
    sprite.position.set(x, y);
    decorSpriteLayer.addChild(sprite);
    game.activeEffects.push({
      sprite,
      startedAt: performance.now(),
      durationMs: DEER_FALLEN_MS,
      update: (s, t) => {
        s.alpha = t < 0.75 ? 1 : (1 - t) * 4;
      },
      onEnd,
    });
  }
  function clearWildlifeSprites() {
    for (const entry of wildlifeSprites.values()) entry.sprite.destroy();
    wildlifeSprites.clear();
  }

  return {
    livestock, spawnWildlife, wildlifeSprites, syncCaptives, syncWildlife, clearWildlifeSprites,
  };
}
