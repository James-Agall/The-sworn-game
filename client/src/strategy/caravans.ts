// Q4.6: the clan's caravan roads on the strategy map (server: wagons.ts caravanRoutes, asked every ROUTE_ASK_MS while the
// view is up): the whole road from the Trading Post to the place it trades with, strong while the wagon is on it and
// faint while it waits at home, coloured by danger, with what the last trip brought home written half-way along.
import { Container, Graphics, Text } from "pixi.js";
import { TILE_SIZE } from "@colony/shared/protocol";
import type { CaravanRoute, CaravanTrip } from "@colony/shared/towns";
import { WAGON_DANGER_COLORS } from "../worldVisuals";

export const ROUTE_ASK_MS = 2000;
const px = (tile: number) => (tile + 0.5) * TILE_SIZE;

// "42 gold, 6 iron"; a lost wagon and an empty trip say so.
export function tripText(t: CaravanTrip): string {
  if (t.lost) return `lost, with ${t.value} gold of goods`;
  const goods = Object.entries(t.goods).filter(([, n]) => n).map(([g, n]) => `${n} ${g}`);
  return t.gold || goods.length ? [...(t.gold ? [`${t.gold} gold`] : []), ...goods].join(", ") : "sold nothing";
}

export class CaravanRoutes {
  readonly layer = new Container();
  private readonly g = new Graphics();
  private readonly labels: Text[] = [];
  private routes: CaravanRoute[] = [];
  private drawnZoom = 0;

  constructor() {
    this.layer.addChild(this.g);
  }
  set(routes: CaravanRoute[]) {
    this.routes = routes;
    this.drawnZoom = 0;
  }
  clear() {
    this.set([]);
    this.draw(1);
  }
  // Redrawn when the routes or the zoom changed (lines and text keep their size on screen).
  draw(zoom: number) {
    if (this.drawnZoom === zoom) return;
    this.drawnZoom = zoom;
    const k = 1 / zoom, g = this.g.clear();
    let n = 0;
    for (const r of this.routes) {
      if (r.route.length < 4) continue;
      const color = WAGON_DANGER_COLORS[r.danger], away = r.leg !== "home";
      g.moveTo(px(r.route[0]), px(r.route[1]));
      for (let i = 2; i + 1 < r.route.length; i += 2) g.lineTo(px(r.route[i]), px(r.route[i + 1]));
      g.stroke({ width: (away ? 4 : 2.5) * k, color, alpha: away ? 0.9 : 0.5, join: "round" });
      const ex = px(r.route[r.route.length - 2]), ey = px(r.route[r.route.length - 1]);
      g.circle(px(r.x), px(r.y), 5 * k).fill(color).stroke({ width: 1.5 * k, color: 0x1a0f06 });
      g.circle(ex, ey, 5 * k).fill(color).stroke({ width: 1.5 * k, color: 0x1a0f06 });
      const last = r.trips[r.trips.length - 1];
      const text = `${r.dest}${away ? " (on the road)" : ""}\n${last ? `Last trip: ${tripText(last)}` : "First trip"}${r.trips.length > 1 ? `\n${r.earned} gold in all` : ""}`;
      let t = this.labels[n];
      if (!t) {
        t = new Text({ text, style: { fontFamily: "Palatino Linotype, Palatino, Georgia, serif", fontSize: 12, fontWeight: "bold", align: "center", fill: 0xfbecc8, stroke: { color: 0x1a0f06, width: 3 } } });
        t.anchor.set(0.5, 1);
        this.layer.addChild(t);
        this.labels.push(t);
      }
      if (t.text !== text) t.text = text;
      // Half-way along; a second road over the same ground is labelled further on.
      const mid = Math.floor((r.route.length / 2) * (0.5 + 0.18 * (n % 3))) * 2;
      t.position.set(px(r.route[mid]), px(r.route[mid + 1]) - 6 * k);
      t.scale.set(k);
      n++;
    }
    for (const t of this.labels.splice(n)) t.destroy();
  }
}
