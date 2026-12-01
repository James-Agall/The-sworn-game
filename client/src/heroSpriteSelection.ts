import {sanitizeHeroAppearance,type HeroVisual} from '@colony/shared/protocol';
import type {HeroTool} from '@colony/shared/herolife';
import type {HeroPose,HeroSpriteClip,HeroSpriteManifest} from './heroSpriteTypes';

export const HERO_RIG_ALLOWED = false as const;
export const HERO_TOOL_ART:Readonly<Record<HeroTool,string>>=Object.freeze({hoe:'hoe',wateringCan:'wateringCan',seeds:'seeds',scythe:'scythe',axe:'toolAxe',pick:'pick',shears:'shears',milkPail:'milkPail',manure:'manure'});
export function heroArmourTier(v:HeroVisual){const raw=v.armour>0?v.armour:v.helmet?(v.helmTier||1):0;return Math.max(0,Math.min(3,Number.isFinite(raw)?Math.floor(raw):0));}
export function heroSpriteChoice(manifest:HeroSpriteManifest,v:HeroVisual,pose:HeroPose,mounted:boolean){
 const tier=heroArmourTier(v),tool=pose.tool&&HERO_TOOL_ART[pose.tool],candidate=tool??v.weapon,item=manifest.equipment[candidate]?candidate:'unarmed',definition=manifest.equipment[item],shield=!tool&&!!definition.shield&&!!v.shield;
 const appearance=sanitizeHeroAppearance(v.appearance),coat=mounted?(manifest.coats.includes(appearance.horse)?appearance.horse:'bay'):null;
 const key=`${mounted?'mounted':'foot'}-t${tier}-${item}${shield?'-shield':''}${coat?'-'+coat:''}`;
 const clip:'idle'|'walk'|'action'|'hurt'=pose.state==='attack'?(mounted&&definition.type==='tool'?'idle':'action'):pose.state;
 return {key,tier,item,shield,coat,clip,build:appearance.build};
}
export function heroClipFrame(clip:HeroSpriteClip,phase:number,oneShot:boolean){
 const value=Number.isFinite(phase)?phase:0,u=oneShot?Math.max(0,Math.min(.999999,value)):((value%1)+1)%1,total=clip.ms.reduce((a,b)=>a+b,0);
 let t=u*total,index=0;while(index<clip.frames.length-1&&t>=clip.ms[index])t-=clip.ms[index++];return clip.frames[index];
}
