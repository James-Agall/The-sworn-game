import {Texture} from 'pixi.js';
import type {HeroVisual} from '@colony/shared/protocol';
import type {HeroTool} from '@colony/shared/herolife';
import type {HeroPose,HeroSpriteFrame,HeroSpriteManifest,HeroSpriteSet} from './heroSpriteTypes';
import {warmOutfit,extraFrame} from "./heroExtraFrames";
import {heroSpriteChoice,heroClipFrame} from './heroSpriteSelection';

const base='/hero-sprites/',images=new Map<string,HTMLImageElement>(),pending=new Map<string,Promise<void>>(),failed=new Set<string>(),frames=new Map<string,HeroSpriteFrame>();
const pinned=new Set<string>();
const MAX_IMAGES=12,MAX_FRAMES=128;
let manifest:HeroSpriteManifest|undefined,loading:Promise<void>|undefined,finished=false,lastSet='';
function getImage(path:string){const image=images.get(path);if(image){images.delete(path);images.set(path,image);}return image;}
function request(path:string){
 if(images.has(path)||failed.has(path))return Promise.resolve();
 const existing=pending.get(path);if(existing)return existing;
 if(!/^atlases\/[a-zA-Z0-9-]+\.(png|webp)$/.test(path)){failed.add(path);return Promise.resolve();}
 const task=new Promise<void>(resolve=>{const image=new Image();image.onload=()=>{
  images.set(path,image);
  while(images.size>MAX_IMAGES){const victim=Array.from(images.keys()).find(key=>!pinned.has(key));if(!victim)break;images.delete(victim);}
  resolve();
 };image.onerror=()=>{failed.add(path);resolve();};image.src=base+path;}).finally(()=>{pending.delete(path);});
 pending.set(path,task);return task;
}
export function loadHeroSprites(){return loading??=(async()=>{
 try{const response=await fetch(base+'manifest.json');if(!response.ok)return;const data=await response.json() as HeroSpriteManifest;
  if(data.version!==1||data.rigAllowed!==false||data.cell?.[0]!==320||data.cell[1]!==256||data.columns!==4||!data.sets?.['foot-t0-unarmed'])return;
  manifest=data;
  const keys=Array.from({length:4},(_,tier)=>[`foot-t${tier}-unarmed`,`mounted-t${tier}-unarmed-bay`]).flat();
  for(const key of keys){const set=data.sets[key];if(set)pinned.add(set.atlas);}
  await Promise.all(Array.from(pinned,request));
 }catch{manifest=undefined;}finally{finished=true;}
})();}
export const heroSpritesReady=()=>!!manifest&&images.has(manifest.sets['foot-t0-unarmed'].atlas);
export const heroSpriteLoadFinished=()=>finished;
export function paintedHeroFrame(v:HeroVisual,pose:HeroPose,mounted:boolean):HeroSpriteFrame|undefined{
 if(!manifest){void loadHeroSprites();return;}
 const choice=heroSpriteChoice(manifest,v,pose,mounted);let set=manifest.sets[choice.key],key=choice.key;
 if(!set)return;
 if(!mounted) {
  warmOutfit(choice.tier);
  if(pose.extra) {
   const extra=extraFrame(choice.tier,pose.extra);
   if(extra)return extra;
  }
 }
 let image=getImage(set.atlas);
 if(!image){void request(set.atlas);
  // During an optional atlas load, keep a complete sprite of the same outfit.
  // This fallback never assembles a body or enables the retired rig.
  const fallbackKeys=mounted?[`mounted-t${choice.tier}-unarmed-${choice.coat}`,`mounted-t${choice.tier}-unarmed-bay`,'mounted-t0-unarmed-bay']:[`foot-t${choice.tier}-unarmed`,'foot-t0-unarmed'];
  for(const candidate of fallbackKeys){const fallback=manifest.sets[candidate];if(!fallback)continue;const loaded=getImage(fallback.atlas);if(loaded){key=candidate;set=fallback;image=loaded;break;}void request(fallback.atlas);}
 }
 if(!image)return;
 const clip=set.clips[choice.clip]??set.clips.idle;if(!clip)return;
 const index=heroClipFrame(clip,pose.phase,pose.state==='attack'||pose.state==='hurt'),factor=[.93,1,1.07][choice.build],facing=pose.facing===-1?-1:1,id=`${key}/${index}/${choice.build}/${facing}`;
 const cached=frames.get(id);if(cached){frames.delete(id);frames.set(id,cached);lastSet=key;return cached;}
 const [w,h]=manifest.cell,padX=32,padY=24,canvas=document.createElement('canvas');canvas.width=w+padX*2;canvas.height=h+padY*2;
 const g=canvas.getContext('2d');if(!g)return;
 const groundX=manifest.rootX+padX,groundY=(mounted?manifest.horseGround:manifest.footGround)+padY;
 g.imageSmoothingEnabled=false;g.translate(groundX,groundY);g.scale(facing*factor,factor);g.translate(-groundX,-groundY);
 g.drawImage(image,index%manifest.columns*w,Math.floor(index/manifest.columns)*h,w,h,padX,padY,w,h);
 const texture=Texture.from(canvas,true);texture.source.scaleMode='nearest';
 const frame:HeroSpriteFrame={canvas,texture,bodyHeight:manifest.bodyHeight,buildScale:factor,groundX,groundY,anchorX:groundX/w,anchorY:groundY/h,renderer:'painted-sprite',setId:key,frameIndex:index};
 frames.set(id,frame);if(frames.size>MAX_FRAMES){const victim=frames.keys().next().value!;frames.get(victim)!.texture.destroy(true);frames.delete(victim);}lastSet=key;return frame;
}
export function heroToolDuration(v:HeroVisual|undefined,tool:HeroTool){if(!manifest||!v)return 600;const choice=heroSpriteChoice(manifest,v,{state:'attack',phase:0,tool},false),clip=manifest.sets[choice.key]?.clips.action;return clip?.ms.reduce((a,b)=>a+b,0)??600;}
export function heroSpriteDiagnostics(){return {renderer:'painted-sprite',rigAllowed:false,ready:heroSpritesReady(),finished,loadedAtlases:images.size,pending:Array.from(pending.keys()),failed:Array.from(failed),cachedFrames:frames.size,lastSet};}
