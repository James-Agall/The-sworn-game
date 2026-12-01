// Retired entry point. James forbids the hero rig without a new explicit instruction.
// Historical URLs and allowRig arguments cannot enable it: all calls use sprites.
export {heroFrame,loadHeroArt as loadHeroRig,heroSpriteScale as rigTextureScale,heroBuildFactor,HERO_RIG_ALLOWED} from './heroRenderer';
export type {HeroPose} from './heroSpriteTypes';
export const heroRigReady=()=>false;
