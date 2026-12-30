// The hero as a unit of strategy mode: picked with a click or a box, ordered with a right-click. The server walks them
// (server/src/heroOrders.ts); this keeps the pick and draws its ring and where they are headed.
import { Graphics, type Container } from "pixi.js";

interface HeroPickDeps {
  worldLayer: Container;
  hero: () => { x: number; y: number } | undefined;
  at: () => { x: number; y: number } | undefined; // as drawn
  enemy: (id: string) => { x: number; y: number } | undefined;
  active: () => boolean;
  paused: () => boolean; // the day waits while you plan: the order stands until it goes on
  zoom: () => number;
  send: (msg: object) => void;
}
const RING = 0xffd08a, MOVE = 0x86b89f, ATTACK = 0xe5533d;
const AGAIN_MS = 400, ARRIVED_PX = 14, SETTLE_MS = 1500;

export function createHeroPick(deps: HeroPickDeps) {
  const ring = new Graphics();
  let picked = false, clickedAt = -Infinity, order: { x: number; y: number; foe?: string } | null = null;
  let last = { x: 0, y: 0, at: 0 };
  const ordered = (o: typeof order) => { order = o; last.at = performance.now(); };
  const api = {
    get picked() { return picked && deps.active() && !!deps.hero(); },
    set picked(on: boolean) { picked = on; },
    pick() { picked = true; clickedAt = performance.now(); },
    clickedAgain: () => performance.now() - clickedAt < AGAIN_MS,
    box(x0: number, y0: number, x1: number, y1: number) {
      const h = deps.hero();
      if (h && h.x >= Math.min(x0, x1) && h.x <= Math.max(x0, x1) && h.y >= Math.min(y0, y1) && h.y <= Math.max(y0, y1)) picked = true;
    },
    move(x: number, y: number) { deps.send({ type: "heroOrder", x, y }); ordered({ x, y }); },
    attack(id: string) { deps.send({ type: "heroOrder", targetId: id }); const m = deps.enemy(id); if (m) ordered({ x: m.x, y: m.y, foe: id }); },
    draw() {
      ring.clear();
      const me = deps.at();
      if (!deps.active()) { picked = false; order = null; return; }
      if (!me) return;
      // Above the ground, wherever the world's layers were rebuilt.
      if (ring.parent !== deps.worldLayer) deps.worldLayer.addChild(ring);
      const w = Math.max(1.5, 1.6 / deps.zoom()), now = performance.now();
      if (order) {
        const foe = order.foe ? deps.enemy(order.foe) : undefined;
        if (foe) { order.x = foe.x; order.y = foe.y; }
        if (deps.paused() || Math.hypot(me.x - last.x, me.y - last.y) > 1) last = { x: me.x, y: me.y, at: now };
        const done = order.foe ? !foe : Math.hypot(me.x - order.x, me.y - order.y) < ARRIVED_PX || now - last.at > SETTLE_MS;
        if (done) order = null;
        else {
          const c = order.foe ? ATTACK : MOVE, r = Math.max(7, 7 / deps.zoom());
          if (api.picked) ring.moveTo(me.x, me.y + 8).lineTo(order.x, order.y).stroke({ width: w, color: c, alpha: 0.45 });
          ring.ellipse(order.x, order.y, r, r * 0.5).stroke({ width: w, color: c, alpha: 0.95 });
        }
      }
      if (api.picked) { const r = Math.max(17, 13 / deps.zoom()); ring.ellipse(me.x, me.y + 10, r, r * 0.42).stroke({ width: w * 1.6, color: RING }); }
    },
  };
  return api;
}
