import {Texture} from 'pixi.js';
import type {HeroVisual} from '@colony/shared/protocol';
import type {HeroTool} from '@colony/shared/herolife';
import type {HeroHelmetIndex,HeroPose,HeroSpriteFrame,HeroSpriteManifest,HeroSpriteSet} from './heroSpriteTypes';
import {warmOutfit,extraFrame,dressedExtra} from "./heroExtraFrames";
import {heroSpriteChoice,heroClipFrame} from './heroSpriteSelection';

const base='/hero-sprites/',images=new Map<string,HTMLImageElement>(),pending=new Map<string,Promise<void>>(),failed=new Set<string>(),frames=new Map<string,HeroSpriteFrame>();
const pinned=new Set<string>();
const MAX_LOOKS=4,MAX_IMAGES=12,MAX_FRAMES=128;
let helmets:HeroHelmetIndex|undefined;
let manifest:HeroSpriteManifest|undefined,loading:Promise<void>|undefined,finished=false,lastSet='';
function getImage(path:string){const image=images.get(path);if(image){images.delete(path);images.set(path,image);}return image;}
function request(path:string){
 if(images.has(path)||failed.has(path))return Promise.resolve();
 const existing=pending.get(path);if(existing)return existing;
 if(!/^(atlases|helmets)\/[a-zA-Z0-9-]+\.(png|webp)$/.test(path)){failed.add(path);return Promise.resolve();}
 const task=new Promise<void>(resolve=>{const image=new Image();image.onload=()=>{
  images.set(path,image);
  // The culture sheets (17 MB each once open) have room of their own: the last few looks seen.
  for(const old of Array.from(images.keys()).filter(key=>key.startsWith('helmets/')).slice(0,-MAX_LOOKS))images.delete(old);
  while(Array.from(images.keys()).filter(key=>!key.startsWith('helmets/')).length>MAX_IMAGES){const victim=Array.from(images.keys()).find(key=>!pinned.has(key));if(!victim)break;images.delete(victim);}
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
  void loadHelmets();
 }catch{manifest=undefined;}finally{finished=true;}
})();}
// The culture helmets: optional small pictures of only the pixels a helmet changes. Without them the hero keeps his own look.
async function loadHelmets(){
 try{const response=await fetch(base+'helmets/helmets.json');if(!response.ok)return;const data=await response.json() as HeroHelmetIndex;if(data.version===1&&data.looks)helmets=data;}catch{/* optional art */}
}
type Patch={sheet:HTMLImageElement;tile:[number,number,number,number];x:number;y:number};
function patchOf(look:HeroHelmetIndex['looks'][string],at:[number,number,number]|undefined):Patch|undefined{
 const tile=at&&look.tiles[at[0]];if(!at||!tile)return;
 const sheet=getImage(look.sheet);if(!sheet){void request(look.sheet);return;}
 return {sheet,tile,x:at[1],y:at[2]};
}
// The same gear on a drawing of the painted moves (heroExtraFrames.ts).
function movePatch(culture:string|undefined,tier:number,name:string){const look=culture&&helmets?.looks[`${culture}-t${tier}`];return look?patchOf(look,look.moves?.[name]):undefined;}
// The patch that puts `culture`'s helmet, shield and cloak on drawing `index` of a set, once its sheet is here.
function helmetPatch(culture:string|undefined,key:string,set:HeroSpriteSet,index:number){
 const look=culture&&helmets?.looks[`${culture}-t${set.tier}`];if(!look)return;
 const at=look.frames[set.coat?key.slice(0,-set.coat.length-1):key]?.[index];
 return patchOf(look,at);
}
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
   if(extra)return dressedExtra(extra,v.culture,movePatch(v.culture,choice.tier,`${pose.extra.name}${extra.frameIndex}`));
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
 const index=heroClipFrame(clip,pose.phase,pose.state==='attack'||pose.state==='hurt'),factor=[.93,1,1.07][choice.build],facing=pose.facing===-1?-1:1,helm=helmetPatch(v.culture,key,set,index),id=`${key}/${index}/${choice.build}/${facing}${helm?`/${v.culture}`:''}`;
 const cached=frames.get(id);if(cached){frames.delete(id);frames.set(id,cached);lastSet=key;return cached;}
 const [w,h]=manifest.cell,padX=32,padY=24,canvas=document.createElement('canvas');canvas.width=w+padX*2;canvas.height=h+padY*2;
 const g=canvas.getContext('2d');if(!g)return;
 const groundX=manifest.rootX+padX,groundY=(mounted?manifest.horseGround:manifest.footGround)+padY;
 let source:CanvasImageSource=image,sx=index%manifest.columns*w,sy=Math.floor(index/manifest.columns)*h;
 if(helm){
  // The whole drawing at its own size first, so it is scaled and turned as one finished picture.
  const whole=document.createElement('canvas');whole.width=w;whole.height=h;const p=whole.getContext('2d');
  if(p){const [tx,ty,tw,th]=helm.tile;p.drawImage(image,sx,sy,w,h,0,0,w,h);p.globalCompositeOperation='destination-out';p.drawImage(helm.sheet,tx,ty,tw,th,helm.x,helm.y,tw,th);p.globalCompositeOperation='source-over';p.drawImage(helm.sheet,tx+tw,ty,tw,th,helm.x,helm.y,tw,th);source=whole;sx=0;sy=0;}
 }
 g.imageSmoothingEnabled=false;g.translate(groundX,groundY);g.scale(facing*factor,factor);g.translate(-groundX,-groundY);
 g.drawImage(source,sx,sy,w,h,padX,padY,w,h);
 const texture=Texture.from(canvas,true);texture.source.scaleMode='nearest';
 const frame:HeroSpriteFrame={canvas,texture,bodyHeight:manifest.bodyHeight,buildScale:factor,groundX,groundY,anchorX:groundX/w,anchorY:groundY/h,renderer:'painted-sprite',setId:key,frameIndex:index};
 frames.set(id,frame);if(frames.size>MAX_FRAMES){const victim=frames.keys().next().value!;frames.get(victim)!.texture.destroy(true);frames.delete(victim);}lastSet=key;return frame;
}
export function heroToolDuration(v:HeroVisual|undefined,tool:HeroTool){if(!manifest||!v)return 600;const choice=heroSpriteChoice(manifest,v,{state:'attack',phase:0,tool},false),clip=manifest.sets[choice.key]?.clips.action;return clip?.ms.reduce((a,b)=>a+b,0)??600;}
export function heroSpriteDiagnostics(){return {renderer:'painted-sprite',rigAllowed:false,ready:heroSpritesReady(),finished,loadedAtlases:images.size,pending:Array.from(pending.keys()),failed:Array.from(failed),cachedFrames:frames.size,lastSet};}
