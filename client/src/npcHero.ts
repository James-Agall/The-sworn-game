import {Texture} from 'pixi.js';
import {sanitizeHeroAppearance,type HeroVisual} from '@colony/shared/protocol';
import type {HeroPose,HeroSpriteFrame} from './heroSpriteTypes';
import {loadHeroSprites,paintedHeroFrame,heroSpritesReady} from './heroSprites';
const sheets=new Map<string,HTMLImageElement>();
const cache=new Map<string,HeroSpriteFrame>();
let loading:Promise<void>|undefined;
const legacyPending=new Map<string,Promise<void>>();
function loadLegacySheet(key:string){
 if(sheets.has(key))return Promise.resolve();const old=legacyPending.get(key);if(old)return old;
 const task=new Promise<void>(resolve=>{const image=new Image();image.onload=()=>{sheets.set(key,image);resolve();};image.onerror=()=>resolve();image.src=`/sprites/hero-npc/${key}.png?v=spear-shield-20261117`;});legacyPending.set(key,task);return task;
}
export function npcHeroReady(){return heroSpritesReady()||sheets.size>0;}
export function loadNpcHero(){return loading??=(async()=>{await loadHeroSprites();if(!heroSpritesReady())await Promise.all([0,1,2,3].flatMap(t=>['foot','mounted'].map(mode=>loadLegacySheet(`armour-${t}-${mode}`))));})();}
export function npcHeroFrame(v:HeroVisual,pose:HeroPose,mounted:boolean):HeroSpriteFrame|undefined{
 const selected=paintedHeroFrame(v,pose,mounted);if(selected)return selected;
 // Whole legacy NPC sheets are the only missing-file fallback; never a rig.
 const a=sanitizeHeroAppearance(v.appearance);
 // The pack is the one male hero art set: always use it. Gender/face/hair/skin/horse choices are not represented in it,
 // and gear that does not match a pack loadout snaps to the nearest one (armour tier from the chest piece, else the helmet).
 // Unarmed has no pack row: it uses the sword row. The rig is not used for the hero.
 const tier=Math.max(0,Math.min(3,v.armour>0?v.armour:v.helmet?(v.helmTier||1):0)),key=`armour-${tier}-${mounted?'mounted':'foot'}`,img=sheets.get(key);if(!img){void loadLegacySheet(key);return;}
 const base=({sword:0,club:0,mace:0,spear:2,pike:2,staff:2,axe:4,bow:6} as Record<string,number>)[v.weapon]??0;
 const row=base===6?6:base+(v.shield?1:0);
 const oneShot=pose.state==='attack'||pose.state==='hurt',phase=oneShot?Math.max(0,Math.min(.999999,pose.phase)):((pose.phase%1)+1)%1;
 const frames={idle:[0,1],walk:[2,3,4,5],attack:[6,7,8],hurt:[9]}[pose.state],col=frames[Math.floor(phase*frames.length)];
 const id=`${key}/${row}/${col}/${a.build}/${pose.facing??1}`;const old=cache.get(id);if(old)return old;
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=mounted?240:192;const g=canvas.getContext('2d')!;g.imageSmoothingEnabled=false;
 const ground=mounted?211:163,factor=[.93,1,1.07][a.build];g.translate(120,ground);g.scale((pose.facing===-1?-1:1)*factor,factor);g.translate(-120,-ground);
 g.drawImage(img,col*256,row*240,256,240,0,0,256,240);
 const texture=Texture.from(canvas);texture.source.scaleMode='nearest';const result:HeroSpriteFrame={canvas,texture,bodyHeight:89,buildScale:factor,groundX:120,groundY:ground,anchorX:120/256,anchorY:ground/canvas.height,renderer:"painted-sprite",setId:key,frameIndex:col};cache.set(id,result);if(cache.size>384)cache.delete(cache.keys().next().value!);return result;
}
