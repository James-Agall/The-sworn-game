import type {Texture} from 'pixi.js';
import {sanitizeHeroAppearance,type HeroVisual} from '@colony/shared/protocol';
import {loadNpcHero,npcHeroFrame,npcHeroReady} from './npcHero';
import type {HeroPose,HeroSpriteFrame} from './heroSpriteTypes';
export type {HeroPose,HeroSpriteFrame} from './heroSpriteTypes';
export {HERO_RIG_ALLOWED} from './heroSpriteSelection';
export {heroToolDuration,heroSpriteDiagnostics} from './heroSprites';

const metadata=new WeakMap<Texture,{scale:number;anchor:[number,number]}>();
export const loadHeroArt=()=>loadNpcHero();
export const heroArtReady=()=>npcHeroReady();
export const heroBuildFactor=(v:HeroVisual)=>[.93,1,1.07][sanitizeHeroAppearance(v.appearance).build];
export const heroSpriteScale=(texture:Texture)=>metadata.get(texture)?.scale;
export const heroSpriteAnchor=(texture:Texture)=>metadata.get(texture)?.anchor;
// James explicitly requires complete painted sprites. The historical fourth
// argument is ignored, including true; URLs and preferences cannot select a rig.
export function heroFrame(v:HeroVisual,pose:HeroPose,mounted=false,_retiredAllowRig=false){
 const art=npcHeroFrame(v,pose,mounted);if(!art)return;
 const groundX='groundX'in art?art.groundX:120,groundY='groundY'in art?art.groundY:(mounted?211:163);
 const frame={...art,groundX,groundY,anchorX:groundX/art.canvas.width,anchorY:groundY/art.canvas.height};
 metadata.set(frame.texture,{scale:25/frame.bodyHeight,anchor:[frame.anchorX,frame.anchorY]});return frame;
}
