// festivals.ts (client): Festivals (FESTIVALS-2026-11-30.md; server/src/festivals.ts). Draws the props of the clan's
// running festival around its hall (snapshot `festival`, sent only when it changes; null = none: the props go).
// Each prop kind has its own art file under /sprites/festival/ (SPRITES.md #117, not painted yet) and a stand-in from
// the existing art; a missing file falls back to the stand-in. The bonfire flickers through its frames.
import { Container, Sprite, type Texture } from "pixi.js";
import type { FestivalPropKind, FestivalSnapshot } from "@colony/shared/festivals";
import { loadTexture } from "./atlas";

const ART = "/sprites/festival/";
const EXTRA = "/sprites/structure/extra/";
// art: the wanted file(s) by variant; standIn: what is drawn until it exists; size in tiles (w: by width, h: by height).
interface PropArt { art: (v: number) => string[]; standIn: (v: number) => string[]; w?: number; h?: number }
export const FESTIVAL_PROP_ART: Record<FestivalPropKind, PropArt> = {
  bunting: { art: () => [`${ART}bunting.png`], standIn: (v) => [`${EXTRA}${v % 2 ? "banner_blue" : "banner_red"}.png`], h: 1.5 },
  maypole: { art: () => [`${ART}maypole.png`], standIn: () => [`${EXTRA}banner_post_blue.png`], h: 1.9 },
  feastTable: { art: () => [`${ART}feast_table.png`], standIn: () => [`${EXTRA}table_long.png`], w: 1.6 },
  bonfire: { art: () => [0, 1, 2, 3].map((i) => `${ART}bonfire${i}.png`), standIn: () => [0, 1, 2, 3].map((i) => `/sprites/campfire${i}.png`), w: 1.7 },
  lantern: { art: () => [`${ART}lantern_post.png`], standIn: () => [`${EXTRA}lantern.png`], h: 1.4 },
  stall: { art: (v) => [`${ART}stall_${["red", "blue", "green"][v % 3]}.png`], standIn: (v) => [`${EXTRA}${v % 2 ? "stall_market_blue" : "stall_market_red"}.png`], h: 1.7 },
  crates: { art: () => [`${ART}market_goods.png`], standIn: () => [`${EXTRA}market_crates_small.png`], w: 1.1 },
  target: { art: () => [`${ART}target_butt.png`], standIn: () => ["/sprites/archeryRange.png"], w: 1.3 },
  stone: { art: () => [`${ART}strength_stone.png`], standIn: () => ["/sprites/fx-boulder0.png"], w: 0.75 },
  ring: { art: () => [`${ART}sparring_ring.png`], standIn: () => [`${EXTRA}armor_stand.png`], h: 1.3 },
};
const FLICKER_MS = 140;

export interface FestivalPropsUi {
  sync: (snap: FestivalSnapshot | null | undefined) => void;
  // Per frame: the bonfire's flicker.
  tick: (nowMs: number) => void;
  clear: () => void;
}

// One URL list resolved once: the wanted art if every frame loads, else the stand-in (null: neither loads).
const resolved = new Map<string, Promise<Texture[] | null>>();
function framesFor(art: string[], standIn: string[]): Promise<Texture[] | null> {
  const key = art.join("|");
  let p = resolved.get(key);
  if (!p) {
    const all = (urls: string[]) => Promise.all(urls.map((u) => loadTexture(u)));
    p = all(art).catch(() => all(standIn)).catch(() => null);
    resolved.set(key, p);
  }
  return p;
}

export function createFestivalProps(layer: Container, tileSize: () => number, zOf: (x: number, y: number) => number): FestivalPropsUi {
  let shown = "";
  let props: { sprite: Sprite; frames: Texture[] }[] = [];
  const clear = () => {
    for (const p of props) p.sprite.destroy();
    props = [];
    shown = "";
  };
  return {
    sync(snap) {
      if (snap === undefined) return;
      const key = JSON.stringify(snap);
      if (key === shown) return;
      clear();
      shown = key;
      if (!snap) return;
      const T = tileSize();
      for (const pr of snap.props) {
        const a = FESTIVAL_PROP_ART[pr.k];
        if (!a) continue;
        const sprite = new Sprite();
        sprite.anchor.set(0.5, 1);
        sprite.visible = false;
        const x = (pr.x + 0.5) * T, y = (pr.y + 1) * T - 2;
        sprite.position.set(x, y);
        sprite.zIndex = zOf(x, y);
        layer.addChild(sprite);
        const entry = { sprite, frames: [] as Texture[] };
        props.push(entry);
        void framesFor(a.art(pr.v), a.standIn(pr.v)).then((frames) => {
          if (!frames?.length || sprite.destroyed) return;
          entry.frames = frames;
          const t = frames[0];
          sprite.texture = t;
          const k = a.w ? (a.w * T) / t.width : ((a.h ?? 1) * T) / t.height;
          sprite.scale.set(k);
          sprite.visible = true;
        });
      }
    },
    tick(nowMs) {
      for (const p of props) if (p.frames.length > 1) p.sprite.texture = p.frames[Math.floor(nowMs / FLICKER_MS) % p.frames.length];
    },
    clear,
  };
}
