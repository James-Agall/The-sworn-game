// heroWork.ts (Q5.12): what the hero's own chopping, mining and building looks and sounds like: a swing every beat, and
// as it lands the sound, chips flying and the tree, rock or site shaking; a bar over it with how far it is; and what
// it gave rising from it. Driven by the life snapshot's `gather.work` (server/src/herolife.ts).
import { Container, Graphics, Text } from "pixi.js";
import type { HeroTool, HeroWorkAct } from "@colony/shared/herolife";
import { sound } from "../soundTriggers";

const LOOK: Partial<Record<HeroWorkAct, { tool: HeroTool; sound: string; chips: number[]; volume: number }>> = {
  chop: { tool: "axe", sound: "tree_chop", chips: [0xc89a5a, 0x8a5a30, 0x5f8a3a], volume: 1 },
  quarry: { tool: "pick", sound: "mine_pick", chips: [0xb8b4aa, 0x8a867c, 0xe0dccf], volume: 1 },
  mine: { tool: "pick", sound: "mine_pick", chips: [0xb87a50, 0x8a867c, 0xf0c890], volume: 1 },
  build: { tool: "axe", sound: "craft_hammer", chips: [0xd8b070, 0xa87840, 0xf0e0b8], volume: 0.8 },
};
const BEAT_MS = 800, HIT_AT = 0.5, SHAKE_MS = 180, STALE_MS = 700, CHIPS = 9, BAR_W = 34;

export interface LifeWork { gather?: { label: string; p: number; work?: { act: HeroWorkAct; tx: number; ty: number } }; pack: Partial<Record<string, number>> }
export interface HeroWorkDeps {
  worldLayer: Container;
  tileSize: () => number;
  // What stands on the tile, to shake it.
  spriteAt: (tx: number, ty: number) => { x: number } | undefined;
  // Starts the swing; its length in ms.
  swing: (tool: HeroTool, tx: number, ty: number) => number;
}

export function createHeroWork(deps: HeroWorkDeps) {
  const layer = new Container(), bar = new Graphics();
  const name = new Text({ text: "", style: { fontSize: 10, fill: 0xfff4d8, stroke: { color: 0x302019, width: 3 } } });
  name.anchor.set(0.5, 1);
  name.scale.set(0.8);
  layer.addChild(bar, name);
  deps.worldLayer.addChild(layer);
  let job: { act: HeroWorkAct; tx: number; ty: number; p: number; label: string } | null = null;
  let changedAt = 0, nextBeat = 0, hitAt = 0, hits = 0;
  let packWas: Partial<Record<string, number>> | null = null;
  let last: { tx: number; ty: number; at: number } | null = null;
  let shake: { sprite: { x: number }; x: number; from: number } | null = null;
  const bits: { g: Graphics; vx: number; vy: number; at: number; ms: number }[] = [];
  const rising: { t: Text; y: number; at: number }[] = [];

  function gain(text: string, tx: number, ty: number, now: number) {
    const ts = deps.tileSize();
    const t = new Text({ text, style: { fontSize: 13, fontWeight: "bold", fill: 0xffe9a8, stroke: { color: 0x302019, width: 3 } } });
    t.anchor.set(0.5, 1);
    t.position.set((tx + 0.5) * ts, ty * ts - 22 - rising.length * 12);
    layer.addChild(t);
    rising.push({ t, y: t.y, at: now });
  }
  function settle() {
    if (shake) shake.sprite.x = shake.x;
    shake = null;
  }
  function land(now: number) {
    if (!job) return;
    const look = LOOK[job.act]!, ts = deps.tileSize(), x = (job.tx + 0.5) * ts, y = (job.ty + 0.6) * ts;
    hits++;
    sound.play(look.sound, { x, y, volume: look.volume, priority: true });
    settle();
    const sprite = deps.spriteAt(job.tx, job.ty);
    if (sprite) shake = { sprite, x: sprite.x, from: now };
    for (let i = 0; i < CHIPS; i++) {
      const g = new Graphics().rect(-2, -1.5, 3 + Math.random() * 2, 2 + Math.random() * 2).fill(look.chips[i % look.chips.length]).stroke({ width: 0.6, color: 0x2a1c10, alpha: 0.7 });
      g.position.set(x, y);
      g.rotation = Math.random() * 3;
      layer.addChild(g);
      bits.push({ g, vx: (Math.random() - 0.5) * 0.19, vy: -0.07 - Math.random() * 0.09, at: now, ms: 420 + Math.random() * 180 });
    }
  }

  return {
    hits: () => hits,
    onLife(l: LifeWork) {
      const now = performance.now(), w = l.gather?.work;
      if (packWas && last && now - last.at < 1500) {
        for (const [good, n] of Object.entries(l.pack)) {
          const more = Math.floor((n ?? 0) + 1e-6) - Math.floor((packWas[good] ?? 0) + 1e-6);
          if (more > 0) gain(`+${more} ${good === "rock" ? "stone" : good}`, last.tx, last.ty, now);
        }
      }
      packWas = { ...l.pack };
      if (!w || !LOOK[w.act]) { job = null; hitAt = 0; return; }
      last = { tx: w.tx, ty: w.ty, at: now };
      const fresh = !job || job.tx !== w.tx || job.ty !== w.ty || job.act !== w.act;
      if (fresh || job!.p !== l.gather!.p) changedAt = now;
      job = { ...w, p: l.gather!.p, label: l.gather!.label };
      if (fresh) nextBeat = now;
    },
    frame(now: number) {
      // Nothing moves while the game is paused: the work's progress stands still.
      if (job && now >= nextBeat && now - changedAt < STALE_MS) {
        const ms = deps.swing(LOOK[job.act]!.tool, job.tx, job.ty);
        hitAt = now + ms * HIT_AT;
        nextBeat = now + Math.max(BEAT_MS, ms);
      }
      if (hitAt && now >= hitAt) { hitAt = 0; land(now); }
      // A site has its own bar under it.
      bar.visible = name.visible = !!job && job.act !== "build";
      if (job && bar.visible) {
        const ts = deps.tileSize(), x = (job.tx + 0.5) * ts - BAR_W / 2, y = job.ty * ts - 8;
        bar.clear().roundRect(x - 1, y - 1, BAR_W + 2, 7, 2).fill({ color: 0x20150c, alpha: 0.85 }).rect(x, y, Math.max(1, BAR_W * Math.min(1, job.p)), 5).fill(0xf2c94c);
        if (name.text !== job.label) name.text = job.label;
        name.position.set((job.tx + 0.5) * ts, y - 2);
      }
      if (shake) {
        const t = (now - shake.from) / SHAKE_MS;
        if (t >= 1) settle();
        else shake.sprite.x = shake.x + Math.sin(t * Math.PI * 4) * 1.6 * (1 - t);
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i], age = now - b.at;
        if (age >= b.ms) { b.g.destroy(); bits.splice(i, 1); continue; }
        b.g.x += b.vx * 16; b.g.y += (b.vy + age * 0.0004) * 16;
        b.g.alpha = 1 - (age / b.ms) ** 2;
      }
      for (let i = rising.length - 1; i >= 0; i--) {
        const r = rising[i], t = (now - r.at) / 1400;
        if (t >= 1) { r.t.destroy(); rising.splice(i, 1); continue; }
        r.t.y = r.y - 22 * t;
        r.t.alpha = t < 0.6 ? 1 : (1 - t) / 0.4;
      }
      // Above whatever was drawn since.
      if (layer.parent && layer.parent.children[layer.parent.children.length - 1] !== layer && (job || bits.length || rising.length)) layer.parent.addChild(layer);
    },
    // Another world.
    reset() { settle(); job = null; packWas = null; last = null; hitAt = 0; },
  };
}
