// boundPrisoners.ts: prisoners out in the open (snapshot `bound`, server captives.ts). They go through the enemies'
// sprite code (unitSprites.ts draws them disarmed, in plain clothes) but are not among
// the enemies: nothing aims at them. This adds the rope: round the wrists, and from the hero down the line of followers.
import { Graphics, type Application, type Container } from "pixi.js";
import { TILE_SIZE, type BoundView, type MobSnapshot } from "@colony/shared/protocol";
import type { EntityVisual } from "../worldVisuals";

export type DrawnMob = MobSnapshot & { bound?: boolean };
export const isBound = (id: string) => id.startsWith("bound");
// Below (above) the middle of the sprite: a prisoner's wrists, the hero's hand.
const WRISTS = 10, HAND = -6;
const ROPE = 0xc9a468, ROPE_EDGE = 0x3a2614;

export function createBoundPrisoners(deps: { app: Application; layer: Container; mobSprites: Map<string, EntityVisual>; playerSprites: Map<string, EntityVisual> }) {
  let list: BoundView[] = [];
  // One a prisoner, at his own depth, so trees and houses hide the rope as they hide him.
  const ropes = new Map<string, Graphics>();
  const last = new Map<string, EntityVisual>();
  // After everything has moved for this frame, before it is drawn.
  deps.app.ticker.add(() => {
    if (!list.length) return;
    last.clear();
    for (const [id, , , , hero] of list) {
      const v = deps.mobSprites.get(id), rope = ropes.get(id);
      if (!v || !rope) continue;
      const { x, y } = v.sprite.position;
      rope.clear();
      rope.visible = v.sprite.visible && v.sprite.renderable;
      rope.position.set(x, y);
      rope.zIndex = v.sprite.zIndex + 0.01;
      if (hero) {
        const ahead = last.get(hero), to = ahead ?? deps.playerSprites.get(hero);
        last.set(hero, v);
        const tx = to ? to.sprite.position.x - x : 0, ty = to ? to.sprite.position.y - y + (ahead ? WRISTS : HAND) : 0, d = Math.hypot(tx, ty);
        if (to?.sprite.visible && d > 1 && d < TILE_SIZE * 4) {
          const way = () => rope.moveTo(0, WRISTS).quadraticCurveTo(tx / 2, (WRISTS + ty) / 2 + 4, tx, ty);
          way().stroke({ width: 1.7, color: ROPE_EDGE });
          way().stroke({ width: 0.8, color: ROPE });
        }
      }
      rope.ellipse(0, WRISTS, 3.2, 1.5).fill(ROPE).stroke({ width: 0.8, color: ROPE_EDGE });
    }
  }, undefined, -1);
  return {
    // The enemies to draw, with the prisoners among them.
    withMobs(mobs: MobSnapshot[], bound: BoundView[] | undefined): DrawnMob[] {
      list = bound ?? [];
      const ids = new Set(list.map((b) => b[0]));
      for (const [id, rope] of ropes) if (!ids.has(id)) { rope.destroy(); ropes.delete(id); }
      for (const id of ids) if (!ropes.has(id)) ropes.set(id, deps.layer.addChild(new Graphics()));
      return list.length ? [...mobs, ...list.map(([id, kind, x, y]): DrawnMob => ({ id, kind, x, y, hp: 1, maxHp: 1, bound: true }))] : mobs;
    },
  };
}
