import { Texture } from "pixi.js";
import type { HeroExtra, HeroSpriteFrame } from "./heroSpriteTypes";

export const lengths = { fall:5, rise:4, dodge:5, kick:4, cast:6, build:6, gather:5 } as const;
const sets = new Map<number, Map<string, HeroSpriteFrame[]>>();
export function warmOutfit(tier: number) {
  if (sets.has(tier)) return;
  const rows = new Map<string, HeroSpriteFrame[]>();
  sets.set(tier, rows);
  for (const [name,count] of Object.entries(lengths)) {
    const setId = "t"+tier+"-"+name;
    // A group only becomes available when all frames decoded. Failed rows keep the usual pose.
    void Promise.all(Array.from({length:count}, async (_,i) => {
      const image = new Image();
      image.src = "/hero-sprites/extra/"+setId+i+".png";
      await image.decode();
      if (image.width !== 320 || image.height !== 256) throw Error(setId);
      return image;
    })).then(images => {
      rows.set(name, images.map((image,frameIndex) => {
        const canvas=document.createElement("canvas");
        canvas.width=320; canvas.height=256;
        const ctx=canvas.getContext("2d")!;
        ctx.drawImage(image,0,0);
        const texture=Texture.from(canvas, true);
        texture.source.scaleMode="nearest";
        return {texture, canvas, groundX:152, groundY:163, anchorX:152/320, anchorY:163/256,
          bodyHeight:89, buildScale:1, renderer:"painted-sprite", setId, frameIndex};
      }));
    }).catch(()=>{ /* Optional art. */ });
  }
}
// The move in a culture's gear: one finished picture, made the first time it is seen.
const dressed = new Map<string, HeroSpriteFrame>();
export function dressedExtra(frame: HeroSpriteFrame, culture: string | undefined, patch: { sheet: HTMLImageElement; tile: [number, number, number, number]; x: number; y: number } | undefined): HeroSpriteFrame {
  const id = `${frame.setId}/${frame.frameIndex}/${culture}`, have = dressed.get(id);
  if (have) return have;
  if (!patch) return frame;
  const canvas = document.createElement("canvas"), [tx, ty, w, h] = patch.tile;
  canvas.width = 320; canvas.height = 256;
  const g = canvas.getContext("2d");
  if (!g) return frame;
  g.drawImage(frame.canvas, 0, 0);
  g.globalCompositeOperation = "destination-out"; g.drawImage(patch.sheet, tx, ty, w, h, patch.x, patch.y, w, h);
  g.globalCompositeOperation = "source-over"; g.drawImage(patch.sheet, tx + w, ty, w, h, patch.x, patch.y, w, h);
  const texture = Texture.from(canvas, true);
  texture.source.scaleMode = "nearest";
  const made = { ...frame, canvas, texture };
  dressed.set(id, made);
  return made;
}
export function extraFrame(tier:number, extra:HeroExtra) {
  const row=sets.get(tier)?.get(extra.name);
  return row?.[Math.min(row.length-1,Math.max(0,Math.floor(extra.phase*row.length)))];
}
