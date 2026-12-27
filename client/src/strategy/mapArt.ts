// The world map's painted marks (client/public/sprites/worldmap). Each returns false until its picture has loaded, and
// worldMap.ts then draws the inked shape instead. worldMap.ts also asks mapArtLoaded() so its cached ground is redrawn.
import type { Land, MapPlace } from "@colony/shared/campaign";

const NAMES = ["land_forest", "land_hills", "land_marsh", "land_water", "place_home", "place_town", "place_camp_bandit", "place_camp_orc", "place_hostcamp", "place_caravan", "band_bandit", "band_orc", "band_human", "army_marker"] as const;
type Name = (typeof NAMES)[number];
const images = new Map<Name, HTMLImageElement>();
let loaded = 0;
export function mapArtLoaded(): number {
  if (!images.size) for (const n of NAMES) {
    const img = new Image();
    img.onload = () => loaded++;
    img.src = `/sprites/worldmap/${n}.png`;
    images.set(n, img);
  }
  return loaded;
}
function put(ctx: CanvasRenderingContext2D, name: Name, x: number, y: number, h: number, foot: boolean): boolean {
  mapArtLoaded();
  const img = images.get(name)!;
  if (!img.complete || !img.naturalWidth) return false;
  const w = (h * img.naturalWidth) / img.naturalHeight;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x - w / 2, foot ? y - h : y - h / 2, w, h);
  return true;
}
// A land mark, its foot at (x, y), for a mark `s` px tall.
export const landArt = (ctx: CanvasRenderingContext2D, land: Land, x: number, y: number, s: number) =>
  land !== "plains" && put(ctx, land === "sea" || land === "lake" ? "land_water" : `land_${land}` as Name, x, y + s * 0.25, s * 1.7, true);
// A place's icon centred on (x, y). `ring`: how a town stands with you, shown as a coloured ring under it.
export function placeArt(ctx: CanvasRenderingContext2D, p: { kind: string; faction?: MapPlace["faction"] }, x: number, y: number, s: number, ring?: string): boolean {
  const side = p.faction === "orc" ? "orc" : p.faction === "human" ? "human" : "bandit";
  const name = p.kind === "band" ? `band_${side}` : p.kind === "camp" ? `place_camp_${side === "orc" ? "orc" : "bandit"}` : `place_${p.kind}`;
  if (!images.get(name as Name)?.naturalWidth) { mapArtLoaded(); return false; }
  if (ring) {
    ctx.beginPath();
    ctx.ellipse(x, y + s * 0.9, s * 1.7, s * 0.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = `${ring}66`; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = ring; ctx.stroke();
  }
  return put(ctx, name as Name, x, y, s * 3.8, false);
}
export const hostArt = (ctx: CanvasRenderingContext2D, x: number, y: number) => put(ctx, "army_marker", x, y - 6, 38, false);
