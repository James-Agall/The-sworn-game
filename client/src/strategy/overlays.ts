// Q4.14: the strategy view's overlays (F6 to F10, or the bar's Overlay button for the next one): tinted tiles, marks and
// reach outlines from the server (server/src/overlays.ts), asked for every ASK_MS while one is on, and a legend.
import { Container, Graphics, Text } from "pixi.js";
import { TILE_SIZE } from "@colony/shared/protocol";
import { OVERLAYS, type OverlayKind, type StrategyOverlay } from "@colony/shared/overlays";

const ASK_MS = 2000;
// Red through yellow to green.
function toneColor(tone: number): number {
  const t = Math.max(0, Math.min(100, tone)) / 50;
  const mix = (a: number, b: number, k: number) => Math.round(a + (b - a) * k);
  const [r, g, b] = t < 1 ? [mix(255, 242, t), mix(70, 201, t), mix(50, 76, t)] : [mix(242, 80, t - 1), mix(201, 210, t - 1), mix(76, 100, t - 1)];
  return (r << 16) | (g << 8) | b;
}

export class StrategyOverlays {
  readonly layer = new Container();
  private readonly g = new Graphics();
  private readonly texts: Text[] = [];
  private readonly legend = document.createElement("div");
  private kind: OverlayKind | null = null;
  private data: StrategyOverlay | null = null;
  private drawnZoom = 0;
  private askedAt = 0;

  constructor(private readonly send: (msg: { type: "overlay"; kind: OverlayKind }) => void, private readonly active: () => boolean) {
    this.layer.addChild(this.g);
    this.legend.id = "overlay-legend";
    this.legend.hidden = true;
    const style = document.createElement("style");
    style.textContent = `#overlay-legend{position:fixed;right:44px;top:var(--manage-top);z-index:8;width:210px;padding:8px 10px;border:1px solid #4c443a;border-radius:4px;background:#241b10e0;color:#fbecc8;font:13px/1.45 var(--font-sans);pointer-events:none}
#overlay-legend b{display:block;margin-bottom:3px;color:#f3da98}
#overlay-legend div{overflow-wrap:anywhere}
body:not(.strategy-mode) #overlay-legend,body.interior-mode #overlay-legend{display:none}`;
    document.head.append(style);
    document.body.append(this.legend);
    window.addEventListener("keydown", (e) => {
      const o = OVERLAYS.find((x) => x.key === e.code);
      if (!o || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !this.active()) return;
      e.preventDefault();
      if (!e.repeat) this.show(this.kind === o.kind ? null : o.kind);
    });
  }
  // The bar's button: the next overlay, then none.
  next() {
    this.show(OVERLAYS[OVERLAYS.findIndex((o) => o.kind === this.kind) + 1]?.kind ?? null);
  }
  show(kind: OverlayKind | null) {
    this.kind = kind;
    this.data = null;
    this.drawnZoom = 0;
    this.askedAt = 0;
    this.renderLegend();
  }
  onMessage(data: StrategyOverlay) {
    if (data.kind !== this.kind) return;
    this.data = data;
    this.drawnZoom = 0;
    this.renderLegend();
  }
  private renderLegend() {
    const o = OVERLAYS.find((x) => x.kind === this.kind);
    this.legend.hidden = !o;
    if (!o) return;
    const title = document.createElement("b");
    title.textContent = `${o.label} (${o.key})`;
    this.legend.replaceChildren(title, ...(this.data?.lines ?? ["..."]).map((l) => {
      const d = document.createElement("div");
      d.textContent = l;
      return d;
    }));
  }
  // Every frame of the strategy view.
  draw(zoom: number) {
    if (this.kind && performance.now() - this.askedAt >= ASK_MS) {
      this.askedAt = performance.now();
      this.send({ type: "overlay", kind: this.kind });
    }
    if (this.drawnZoom === zoom) return;
    this.drawnZoom = zoom;
    const g = this.g.clear(), k = 1 / zoom, d = this.data;
    let n = 0;
    if (d) {
      const byTone = new Map<number, number[]>();
      for (let i = 0; i + 2 < d.tiles.length; i += 3) {
        const tone = Math.round(d.tiles[i + 2] / 5) * 5;
        const at = byTone.get(tone);
        if (at) at.push(d.tiles[i], d.tiles[i + 1]); else byTone.set(tone, [d.tiles[i], d.tiles[i + 1]]);
      }
      for (const [tone, at] of byTone) {
        for (let i = 0; i < at.length; i += 2) g.rect(at[i] * TILE_SIZE, at[i + 1] * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        g.fill({ color: toneColor(tone), alpha: 0.55 });
      }
      for (const r of d.rings) {
        const x = (r.x + 0.5) * TILE_SIZE, y = (r.y + 0.5) * TILE_SIZE, half = (r.r + 0.5) * TILE_SIZE;
        if (r.square) g.rect(x - half, y - half, half * 2, half * 2); else g.circle(x, y, half);
        g.fill({ color: toneColor(r.tone), alpha: 0.08 }).stroke({ width: 2 * k, color: toneColor(r.tone), alpha: 0.8 });
      }
      for (const m of d.marks) {
        const x = (m.x + 0.5) * TILE_SIZE, y = (m.y + 0.5) * TILE_SIZE;
        g.circle(x, y, 5 * k).fill(toneColor(m.tone)).stroke({ width: 1.5 * k, color: 0x1a0f06 });
        if (!m.text) continue;
        let t = this.texts[n];
        if (!t) {
          t = new Text({ text: m.text, style: { fontFamily: "Palatino Linotype, Palatino, Georgia, serif", fontSize: 12, fontWeight: "bold", fill: 0xfbecc8, stroke: { color: 0x1a0f06, width: 3 } } });
          t.anchor.set(0.5, 1);
          this.layer.addChild(t);
          this.texts.push(t);
        }
        if (t.text !== m.text) t.text = m.text;
        t.position.set(x, y - 6 * k);
        t.scale.set(k);
        n++;
      }
    }
    for (const t of this.texts.splice(n)) t.destroy();
  }
}
