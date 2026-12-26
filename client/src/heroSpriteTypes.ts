import type {Texture} from 'pixi.js';
import type {HeroTool} from '@colony/shared/herolife';

export type HeroExtra = {name:'fall'|'rise'|'dodge'|'kick'|'cast'|'build'|'gather';phase:number};
export type HeroPose = {extra?:HeroExtra;state:'idle'|'walk'|'attack'|'hurt';phase:number;facing?:number;tool?:HeroTool};
export type HeroSpriteFrame = {canvas:HTMLCanvasElement;texture:Texture;bodyHeight:number;buildScale:number;groundX:number;groundY:number;anchorX:number;anchorY:number;renderer:'painted-sprite';setId:string;frameIndex:number};
export type HeroSpriteClip = {frames:number[];ms:number[]};
export type HeroSpriteSet = {mode:'foot'|'mounted';tier:number;item:string;shield:boolean;coat:string|null;atlas:string;clips:Partial<Record<'idle'|'walk'|'action'|'hurt',HeroSpriteClip>>;frames:number;exactSelectedSource:boolean};
export type HeroSpriteManifest = {version:number;rigAllowed:false;cell:[number,number];columns:number;bodyHeight:number;rootX:number;footGround:number;horseGround:number;coats:string[];equipment:Record<string,{type:string;shield?:boolean}>;sets:Record<string,HeroSpriteSet>};
