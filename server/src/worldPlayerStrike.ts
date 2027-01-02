import { TileType, TILE_SIZE, isGateTile, isSolidTile, isWaterTile } from '@colony/shared/protocol';
import { addItem } from "./items.js";
import { isNeutralSite, siteByNum } from "./siteLookup.js";
import {canStepPixel} from "./pathfinding.js";
import { fortAnchor } from '@colony/shared/fortifications';
import { sceneryRadius } from '@colony/shared/sceneryCollision';
import { strikeContains, WEAPON_RULES, type CombatStrike } from '@colony/shared/combatRules';
import { players, mobs, wildlife, hearths, gates, state } from './state.js';
import type { Player } from './types.js';
import { damagePlayer, damageMob, damageColonist, damageBuilding } from './combat.js';
import { playerDamage, heroEvent, heroProfileOf, wearHeroWeapon } from './heroes.js';
import { damageWildlife } from './wildlife.js';
import { WILDLIFE_CONFIG } from './wildlife.js';
import { campStructureHearth, damageHearth, hostileStructureAt } from './hearths.js';
import { activateGuardianSite } from './mobs.js';

import { anchorOfTile, footprintHitPoint, inBounds, ownerAt, placedFootprint, tileIndex } from './tiles.js';
import { hostileColonistInReach } from './creative.js';

import { noteHeroHunt } from './herolife.js';
import { coachHooks } from './coachHooks.js';
import { enemyGuardMultiplier } from './duelCombat.js';

export function worldCombatSight(a:{x:number;y:number},b:{x:number;y:number}):boolean {
  const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/4));
  for(let k=1;k<n;k++){
    const x=a.x+(b.x-a.x)*k/n,y=a.y+(b.y-a.y)*k/n,tx=Math.floor(x/TILE_SIZE),ty=Math.floor(y/TILE_SIZE);
    if(!inBounds(tx,ty))return false;
    const tile=state.tiles[tileIndex(tx,ty)],radius=sceneryRadius(tile,tx,ty);
    if(radius){if(Math.hypot(x-(tx+.5)*TILE_SIZE,y-(ty+.5)*TILE_SIZE)<radius)return false;continue;}
    if(isGateTile(tile)){const a=fortAnchor((x,y)=>inBounds(x,y)?state.tiles[tileIndex(x,y)]:-1,tx,ty),g=gates.get(tileIndex(a.x,a.y));if(!g?.open&&!g?.overrun)return false;continue;}
    if(isSolidTile(tile)&&!isWaterTile(tile)&&tile!==TileType.Moat)return false;
  }
  return true;
}
export function assistBow(p:Player,angle:number,reach:number){
  let best=reach, aim=angle;
  for(const m of mobs.values()){
    if(m.hp<=0||m.kind.startsWith('town'))continue;
    const dx=m.x-p.x,dy=m.y-p.y,d=Math.hypot(dx,dy);
    if(d>=best)continue;
    const a=Math.atan2(dy,dx),delta=Math.atan2(Math.sin(a-angle),Math.cos(a-angle));
    if(Math.abs(delta)<=Math.PI/24 && worldCombatSight(p,m)){aim=a;best=d;}
  }
  return aim;
}
export function resolvePlayerStrike(p:Player,s:CombatStrike,mult:number,origin:{x:number;y:number}=p,launch=origin):boolean{
  if(p.dead||p.interior)return true;
  const rules=WEAPON_RULES[s.weapon],base=playerDamage(p)*mult,damage=base;
  const near=(t:{x:number;y:number})=>rules.closeRange&&Math.hypot(t.x-launch.x,t.y-launch.y)<rules.closeRange?rules.closeMult!:1;
  const targets:{x:number;y:number;radius:number;hit:()=>void}[]=[];
  const nearby=(e:{x:number;y:number})=>Math.abs(e.x-origin.x)<=s.reach+24&&Math.abs(e.y-origin.y)<=s.reach+24;
  const effect=(at:{x:number;y:number},amount=damage)=>state.pendingEffects.push({fromX:origin.x,fromY:origin.y,toX:at.x,toY:at.y,melee:!s.ranged,heroImpact:{id:p.id,damage:Math.round(amount)}});
  for(const other of players.values())if(other!==p&&!other.dead&&!other.interior&&nearby(other))targets.push({...other,radius:10,hit:()=>{effect(other);damagePlayer(other,damage,false,{x:p.x,y:p.y,heavy:s.guardBreak});}});
  for(const m of mobs.values()){
    if(m.hp<=0||!nearby(m)||['townFarmer','townMiner','townPriest','townHerald'].includes(m.kind))continue;
    targets.push({x:m.x,y:m.y,radius:9,hit:()=>{const guarded=enemyGuardMultiplier(m,p,s)*near(m);effect(m,damage*guarded);heroEvent({type:'hit',key:p.profileKey,amount:damage*guarded,detail:m.id});damageMob(m,damage*guarded,'p:'+p.id);if(m.hp>0&&!s.ranged&&!m.boss&&guarded>=1){const step=s.heavy?5:2,x=m.x+Math.cos(s.angle)*step,y=m.y+Math.sin(s.angle)*step;if(canStepPixel(m.x,m.y,x,y)){m.x=x;m.y=y;}}}});
  }
  for(const a of wildlife.values())if(nearby(a))targets.push({x:a.x,y:a.y,radius:7,hit:()=>{effect(a);if(damageWildlife(a,damage,p.x,p.y,null)){state.stock.meat+=WILDLIFE_CONFIG[a.kind].meat;addItem('hide',1);noteHeroHunt(p);}}});
  const hostile=hostileColonistInReach(p,Infinity,s.reach);
  if(hostile)targets.push({x:hostile.x,y:hostile.y,radius:7,hit:()=>{effect(hostile);damageColonist(hostile,damage);}});
  const straw=coachHooks.target(p);
  if(straw&&nearby(straw))targets.push({...straw,radius:9,hit:()=>{effect(straw);straw.hit();}});
  const hits=targets.filter(t=>strikeContains(s,origin,t,t.radius)&&worldCombatSight(origin,t)).sort((a,b)=>Math.hypot(a.x-origin.x,a.y-origin.y)-Math.hypot(b.x-origin.x,b.y-origin.y)).slice(0,s.maxTargets);
  // Q3b.4: a swing that lands wears the weapon once.
  if(hits.length){for(const t of hits)t.hit();wearHeroWeapon(heroProfileOf(p));return true;}
  for(const h of hearths.values()){
    if(h.destroyed)continue;const at=footprintHitPoint(h.x,h.y,origin.x,origin.y);
    if(strikeContains(s,origin,at,8)&&worldCombatSight(origin,at)){effect(at);damageHearth(h,damage,'p:'+p.id);return true;}
  }
  // A building of a standing bandit camp, or of a hostile fort / settlement (never a neutral, cleared or captured one):
  // the nearest one the swing reaches. Aimed at the footprint's edge nearest the hero, so the building itself never blocks the sight line.
  let best:{x:number;y:number;tx:number;ty:number;siteId?:string}|null=null,bestD=Infinity;
  const T=TILE_SIZE,x0=Math.floor((origin.x-s.reach-T)/T),x1=Math.floor((origin.x+s.reach+T)/T),y0=Math.floor((origin.y-s.reach-T)/T),y1=Math.floor((origin.y+s.reach+T)/T);
  for(let ty=y0;ty<=y1;ty++)for(let tx=x0;tx<=x1;tx++){
    if(!inBounds(tx,ty)||!hostileStructureAt(tileIndex(tx,ty)))continue;
    const own=ownerAt(tileIndex(tx,ty)),site=own?siteByNum(own):undefined,siteId=own?site?.id:campStructureHearth(tx,ty)?.siteId;
    if(own&&(!site||isNeutralSite(site)||site.cleared||site.captured))continue;
    const a=anchorOfTile(tx,ty),fp=placedFootprint(a.x,a.y),at={x:Math.max(a.x*T,Math.min((a.x+fp.w)*T,origin.x)),y:Math.max(a.y*T,Math.min((a.y+fp.h)*T,origin.y))};
    const d=Math.hypot(at.x-origin.x,at.y-origin.y);
    if(d<bestD&&strikeContains(s,origin,at,8)&&worldCombatSight(origin,at)){bestD=d;best={...at,tx:a.x,ty:a.y,siteId};}
  }
  if(best){effect(best);if(best.siteId)activateGuardianSite(best.siteId);damageBuilding(best.tx,best.ty,damage);return true;}
  return false;
}
