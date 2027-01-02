import { MEAL } from '@colony/shared/cooking';
import { attackSpec, combatWeapon, facingPoint, COMBAT_BUFFER_TICKS, COMBAT_CHARGE_TICKS, COMBAT_MAX_CHARGE_TICKS,
  COMBAT_DODGE_TICKS, COMBAT_DODGE_COOLDOWN, COMBAT_DODGE_IFRAME_TICKS, COMBAT_STAMINA, WEAPON_RULES, combatStaminaCost, type CombatLive, type CombatStrike, type ShoveKind, type ShoveResult } from '@colony/shared/combatRules';
import { SHOVE_RULES, ENEMY_SHOVE_RULES } from '@colony/shared/enemyCombat';
import { PLAYER_SPEED, TICK_RATE, type ClientMessage } from '@colony/shared/protocol';
import type { Player } from './types.js';
import { state } from './state.js';
import { heroProfileOf } from './heroes.js';
import { combatPracticeHero, heroGuardMult } from './personStats.js';
import { isMounted } from './animals.js';
import { resolvePlayerStrike,worldCombatSight,assistBow } from './worldPlayerStrike.js';
import { mineArrowClear,mineHeroAttack, mineStrike, mineShove } from './mines.js';
import { worldShove } from './shove.js';
import { withClan, clanOf } from './clans.js';
import { coachHooks } from './coachHooks.js';

import {adventureStrike,hasAdventureTrait} from "@colony/shared/expeditions";
interface Attack { spec:CombatStrike; start:number; contact:number; end:number; hit:boolean; weaponId:string; damageMult:number }
const ARROW_STEP=14; // pixels per simulation tick
interface Runtime {
  arrow?:{x:number;y:number;launch:{x:number;y:number};left:number;spec:CombatStrike;mult:number};
  context:string; angle:number; aimAt:number; chargeAt?:number; chargeWeapon?:string; attack?:Attack;
  guard:boolean; guardAt:number; parryReady:number; dodgeUntil:number; iframeUntil:number; dodgeReady:number; dodgeX:number; dodgeY:number;
  counterUntil:number; buffered?:{heavy:boolean;angle:number;until:number}; feedback?:CombatLive['feedback']; feedbackUntil:number;
  lastX:number;lastY:number;velocityX:number;velocityY:number;
  stam:number;stamPause:number;exhausted:boolean;hurtAt:number;
  // Shove (SHOVE-GUARDBREAK-2026-11-28.md): guardWanted = right mouse held (a shield guard, or a brace without one); guardSince: when the
  // current guard went up (turtling); guardLock: no guard before this tick (an enemy shove knocked it aside); skid*: bounced off a heavy.
  guardWanted:boolean;guardSince:number;guardLock:number;
  shove?:{kind:ShoveKind;start:number;contact:number;end:number;angle:number;done:boolean};shoveReady:number;
  skidUntil:number;skidX:number;skidY:number;
  fx?:{id:number;result:ShoveResult;kind:ShoveKind;x:number;y:number;until:number};fxSeq:number;
}
let runtime=new WeakMap<Player,Runtime>();
const clock=()=>state.spellTick;
const context=(p:Player)=>p.interior?`${p.interior.key}:${p.interior.variant}:${p.interior.storey}`:'world';
const position=(p:Player)=>p.interior??p;
const weaponId=(p:Player)=>heroProfileOf(p).equipment.weapon?.id??'unarmed';
export const WOUNDED_TICKS=1800;
const wounded=(p:Player)=>(p.woundedUntil??0)>state.cycleTick;
const staminaMeal=(p:Player)=>heroProfileOf(p).life?.meals?.find(m=>m.kind==='stamina'&&m.left>0);
const maxStam=(p:Player,meal=staminaMeal(p))=>(COMBAT_STAMINA.max+(meal?MEAL.staminaMax[meal.grade-1]:0))*(wounded(p)?COMBAT_STAMINA.woundedMaxMult:1);
function spend(p:Player,s:Runtime,n:number){s.stam=Math.max(0,Math.min(maxStam(p),s.stam)-n);s.stamPause=clock()+COMBAT_STAMINA.regenDelay;if(s.stam<=0)s.exhausted=true;}
// Hero stamina for the snapshot (undefined when full and rested: the client treats missing as full).
export function playerStamina(p:Player):{cur:number;max:number;exhausted?:boolean;wounded?:boolean}|undefined{
  if(p.dead)return;const s=get(p),max=maxStam(p);
  if(s.stam>=max-.01&&!s.exhausted&&!wounded(p)&&max===COMBAT_STAMINA.max)return;
  return{cur:Math.round(s.stam*10)/10,max:Math.round(max),...(s.exhausted?{exhausted:true}:{}),...(wounded(p)?{wounded:true}:{})};
}
// True while the hero was struck in the last few seconds (healing is weaker mid-fight).
export function playerInCombat(p:Player):boolean{const s=runtime.get(p);return !!s&&clock()-s.hurtAt<COMBAT_IN_COMBAT_TICKS;}
export const COMBAT_IN_COMBAT_TICKS=100;
export function spendPlayerStamina(p:Player,n:number):boolean{const s=get(p);if(s.exhausted||s.stam<n)return false;spend(p,s,n);return true;}
const graceTicks=(p:Player)=>Math.min(3,Math.round((p.combatRttMs??0)*TICK_RATE/2000));
function get(p:Player):Runtime {
  const key=context(p);let s=runtime.get(p);
  if(!s||s.context!==key){p.adventureSneak=false;const at=position(p);const prev=s;s={stam:prev?.stam??maxStam(p),stamPause:prev?.stamPause??0,exhausted:prev?.exhausted??false,hurtAt:prev?.hurtAt??-1000,context:key,angle:0,aimAt:-100,guard:false,guardAt:-100,parryReady:0,dodgeUntil:0,iframeUntil:0,dodgeReady:0,dodgeX:0,dodgeY:0,counterUntil:0,feedbackUntil:0,lastX:at.x,lastY:at.y,velocityX:0,velocityY:0,guardWanted:false,guardSince:0,guardLock:0,shoveReady:0,skidUntil:0,skidX:0,skidY:0,fxSeq:prev?.fxSeq??0};runtime.set(p,s);}
  return s;
}
export function resetPlayerCombat(){runtime=new WeakMap();}
export function combatAim(p:Player,angle:unknown){if(typeof angle==='number'&&Number.isFinite(angle)){const s=get(p);s.angle=Math.atan2(Math.sin(angle),Math.cos(angle));s.aimAt=clock();}}
export function queuePlayerAttack(p:Player,heavy=false,angle?:number):boolean {
  if(p.dead)return false;
  p.adventureSneak=false;const s=get(p),now=clock();if(angle!==undefined)combatAim(p,angle);
  if(s.dodgeUntil>now||s.shove)return false;
  if(s.attack||p.attackCooldownTicks>0){
    const left=s.attack?s.attack.end-now:p.attackCooldownTicks;
    if(left<=COMBAT_BUFFER_TICKS)s.buffered={heavy,angle:s.angle,until:now+COMBAT_BUFFER_TICKS+1};
    return false;
  }
  const prof=heroProfileOf(p),weapon=combatWeapon(prof.equipment.weapon?.kind),mounted=!p.interior&&isMounted(p);
  const rules=WEAPON_RULES[weapon];
  // Stamina: an exhausted or winded hero cannot throw a heavy blow; any swing spends breath, the last of it leaves the hero exhausted.
  if(heavy&&(s.exhausted||s.stam<rules.heavy))heavy=false;
  const tired=s.exhausted;
  if(mounted&&Math.hypot(s.velocityX,s.velocityY)>40){
    const heading=Math.atan2(s.velocityY,s.velocityX),delta=Math.atan2(Math.sin(s.angle-heading),Math.cos(s.angle-heading));
    const limit=weapon==='spear'?.6:1.4;s.angle=heading+Math.max(-limit,Math.min(limit,delta));
  }
  const spec=adventureStrike(prof.equipment,attackSpec(weapon,heavy,mounted,s.angle,prof.stats.attackSpeedMult));
  if(tired){spec.recovery+=COMBAT_STAMINA.exhaustedExtraRecovery;}
  spend(p,s,combatStaminaCost(heavy?'heavy':'light',weapon));
  const forward=s.velocityX*Math.cos(s.angle)+s.velocityY*Math.sin(s.angle);
  const bonus=mounted&&weapon!=='bow'?1+Math.min(.25,Math.max(0,forward-PLAYER_SPEED*.5)/(PLAYER_SPEED*4)):1;
  const counter=s.counterUntil>now?1.25:1;s.counterUntil=0;s.guard=false;s.chargeAt=undefined;
  s.attack={spec,start:now,contact:now+spec.windup,end:now+spec.windup+spec.recovery,hit:false,weaponId:weaponId(p),damageMult:spec.damageMult*bonus*counter*(tired?COMBAT_STAMINA.exhaustedDamageMult:1)};
  p.attackCooldownTicks=spec.windup+spec.recovery;
  return true;
}
export function handleCombatInput(p:Player,msg:Extract<ClientMessage,{type:'combat'}>){
  if(p.dead)return;const s=get(p),now=clock();combatAim(p,msg.angle);
  if(msg.action==='cancel'){s.guard=false;s.guardWanted=false;s.chargeAt=undefined;s.buffered=undefined;return;}
  if(msg.action==='guard'&&msg.on===false){s.guard=false;s.guardWanted=false;return;}
  if(state.isPaused){if(msg.action==='release')s.chargeAt=undefined;return;}
  if(msg.action==='aim')return;
  if(msg.action==='press'){
    // Guard / brace + Space: a shove instead of a swing (never mounted). Refused (cooldown, breath, mid-action): nothing happens.
    if(s.guardWanted&&(p.interior||!isMounted(p))){startShove(p,s,now);return;}
    if(s.chargeAt!==undefined||s.dodgeUntil>now||s.attack&&s.attack.end-now>COMBAT_BUFFER_TICKS)return;
    s.guard=false;s.chargeAt=now;s.chargeWeapon=weaponId(p);
  }else if(msg.action==='release'){
    if(s.chargeAt===undefined)return;
    const heavy=now-s.chargeAt>=COMBAT_CHARGE_TICKS,valid=s.chargeWeapon===weaponId(p);s.chargeAt=undefined;
    if(valid)queuePlayerAttack(p,heavy,s.angle);
  }else if(msg.action==='guard'){
    if(msg.on===false){s.guard=false;s.guardWanted=false;return;}
    s.guardWanted=true;
    if(s.attack||s.shove||s.dodgeUntil>now||s.exhausted||now<s.guardLock||heroProfileOf(p).equipment.offhand?.kind!=='shield')return;
    if(!s.guard){s.guard=true;s.chargeAt=undefined;s.guardAt=now;s.guardSince=now;if(s.parryReady<=now)s.parryReady=now+16;else s.guardAt=-100;}
  }else if(msg.action==='dodge'){
    if(!p.interior&&isMounted(p)||s.dodgeReady>now||s.attack||s.shove||s.chargeAt!==undefined||s.exhausted||s.stam<COMBAT_STAMINA.dodge)return;
    spend(p,s,combatStaminaCost('dodge'));
    const d=Math.hypot(p.input.dx,p.input.dy),a=d?Math.atan2(p.input.dy,p.input.dx):s.angle+Math.PI/2;
    coachHooks.dodged(p);s.dodgeX=Math.cos(a);s.dodgeY=Math.sin(a);s.dodgeUntil=now+COMBAT_DODGE_TICKS;s.iframeUntil=now+COMBAT_DODGE_IFRAME_TICKS+graceTicks(p);s.dodgeReady=now+COMBAT_DODGE_COOLDOWN-(hasAdventureTrait(heroProfileOf(p).equipment,"wayfarer")?4:0);s.guard=false;
  }
}
const hasShield=(p:Player)=>heroProfileOf(p).equipment.offhand?.kind==='shield';
function startShove(p:Player,s:Runtime,now:number):boolean{
  if(s.shove||s.attack||s.dodgeUntil>now||s.chargeAt!==undefined||now<s.shoveReady||s.exhausted)return false;
  const kind:ShoveKind=hasShield(p)?'bash':'kick',cost=SHOVE_RULES.stamina[kind];
  if(s.stam<cost)return false;
  spend(p,s,cost);p.adventureSneak=false;
  s.guard=false;s.buffered=undefined;s.shoveReady=now+SHOVE_RULES.cooldown;
  s.shove={kind,start:now,contact:now+SHOVE_RULES.windup,end:now+SHOVE_RULES.windup+SHOVE_RULES.recovery,angle:s.angle,done:false};
  p.attackCooldownTicks=Math.max(p.attackCooldownTicks,SHOVE_RULES.windup+SHOVE_RULES.recovery);
  return true;
}
function resolveShove(p:Player,s:Runtime,sh:NonNullable<Runtime['shove']>){
  const report=(result:ShoveResult,at:{x:number;y:number})=>{s.fx={id:++s.fxSeq,result,kind:sh.kind,x:Math.round(at.x),y:Math.round(at.y),until:clock()+10};};
  let result='miss' as ShoveResult;
  withClan(clanOf(p),()=>{result=mineShove(p,sh.angle,sh.kind,report)??(p.interior?'miss':worldShove(p,sh.angle,sh.kind,report));});
  if(result==='bounce'){
    // off a heavy (or a heavy wind-up's super-armour): the hero skids back and loses time
    const now=clock();s.skidUntil=now+SHOVE_RULES.bounceTicks;s.skidX=-Math.cos(sh.angle);s.skidY=-Math.sin(sh.angle);
    sh.end+=SHOVE_RULES.bounceLoss;p.attackCooldownTicks+=SHOVE_RULES.bounceLoss;
  }
}
// The hero has held a raised shield for long (enemy shielded / brutes answer it with a shove).
export function playerTurtling(p:Player):boolean{const s=runtime.get(p);return !!s&&s.guard&&clock()-s.guardSince>ENEMY_SHOVE_RULES.turtleTicks;}
// An enemy shove lands on the hero: a raised guard facing it is knocked aside (no damage). A sidestep's i-frames beat it.
export function shovePlayerGuard(p:Player,source:{x:number;y:number}):boolean{
  const s=get(p),now=clock();
  if(now<s.iframeUntil){s.feedback='dodge';s.feedbackUntil=now+6;return false;}
  if(!s.guard||!hasShield(p)||!facingPoint(s.angle,position(p),source,1.15))return false;
  s.guard=false;s.guardLock=now+ENEMY_SHOVE_RULES.guardLockTicks;spend(p,s,COMBAT_STAMINA.guardBrokenCost);
  s.feedback='guardBreak';s.feedbackUntil=now+8;p.attackCooldownTicks=Math.max(p.attackCooldownTicks,6);
  return true;
}
export function stepPlayerCombat(p:Player){
  const s=get(p),now=clock(),at=position(p);
  s.velocityX=(at.x-s.lastX)*20;s.velocityY=(at.y-s.lastY)*20;s.lastX=at.x;s.lastY=at.y;
  if(p.dead){s.arrow=undefined;s.attack=undefined;s.shove=undefined;s.guard=false;s.guardWanted=false;s.chargeAt=undefined;s.buffered=undefined;return;}
  if(s.aimAt<0&&Math.hypot(p.input.dx,p.input.dy)>.1)s.angle=Math.atan2(p.input.dy,p.input.dx);
  const meal=staminaMeal(p),max=maxStam(p,meal);
  if(s.guard&&heroProfileOf(p).equipment.offhand?.kind!=='shield')s.guard=false;
  if(s.guard){spend(p,s,COMBAT_STAMINA.guardHoldPerTick);if(s.exhausted)s.guard=false;}
  else if(now>=s.stamPause){s.stam=Math.min(max,s.stam+(COMBAT_STAMINA.regenPerTick+(meal?MEAL.staminaRegen[meal.grade-1]/TICK_RATE:0))*(s.exhausted?COMBAT_STAMINA.exhaustedRegenMult:1));}
  if(s.exhausted&&s.stam>=COMBAT_STAMINA.exhaustedRecover)s.exhausted=false;
  if(s.stam>max)s.stam=max;
  const sh=s.shove;
  if(sh){
    if(!sh.done&&now>=sh.contact){sh.done=true;resolveShove(p,s,sh);}
    // the shield comes back up after the shove if right mouse is still held (no parry window: that needs a fresh raise)
    if(now>=sh.end){s.shove=undefined;if(s.guardWanted&&hasShield(p)&&!s.exhausted&&now>=s.guardLock){s.guard=true;s.guardAt=-100;s.guardSince=now;}}
  }
  if(s.chargeAt!==undefined&&now-s.chargeAt>=COMBAT_MAX_CHARGE_TICKS){const valid=s.chargeWeapon===weaponId(p);s.chargeAt=undefined;if(valid)queuePlayerAttack(p,true,s.angle);}
  const arrow=s.arrow;
  if(arrow){
    const step=Math.min(ARROW_STEP,arrow.left), end={x:arrow.x+Math.cos(arrow.spec.angle)*step,y:arrow.y+Math.sin(arrow.spec.angle)*step};
    if(p.interior ? !mineArrowClear(p,end) : !worldCombatSight(arrow,end)) s.arrow=undefined;
    else {
      let hit=false;withClan(clanOf(p),()=>{if(p.interior){mineHeroAttack(p,{...arrow.spec,reach:step},arrow.mult,arrow);hit=mineStrike.hit;}else hit=resolvePlayerStrike(p,{...arrow.spec,reach:step},arrow.mult,arrow,arrow.launch);});
      Object.assign(arrow,end);arrow.left-=step;if(hit || arrow.left<=0)s.arrow=undefined;
    }
  }
  const a=s.attack;
  if(a){
    if(a.weaponId!==weaponId(p)||a.spec.mounted!==(!p.interior&&isMounted(p))){s.attack=undefined;p.attackCooldownTicks=Math.max(p.attackCooldownTicks,4);}
    else{
      if(!a.hit&&now>=a.contact){
        a.hit=true;let landed=true;
        if(a.spec.weapon==='bow'){const start=position(p);s.arrow={x:start.x,y:start.y,launch:{x:start.x,y:start.y},left:a.spec.reach,spec:{...a.spec,angle:p.interior?a.spec.angle:assistBow(p,a.spec.angle,a.spec.reach)},mult:a.damageMult};} else withClan(clanOf(p),()=>{if(mineHeroAttack(p,a.spec,a.damageMult))landed=mineStrike.hit;else landed=resolvePlayerStrike(p,a.spec,a.damageMult);});
        // Miss recovery: a swing that connects with nothing keeps the hero committed a little longer.
        if(!landed&&!p.interior||!landed&&p.interior?.templateId==='mine'){const extra=WEAPON_RULES[a.spec.weapon].miss;a.end+=extra;p.attackCooldownTicks+=extra;}
      }
      if(now>=a.end)s.attack=undefined;
    }
  }
  if(!s.attack&&s.buffered){const b=s.buffered;s.buffered=undefined;if(now<=b.until)queuePlayerAttack(p,b.heavy,b.angle);}
}
export function combatMotion(p:Player):{dx:number;dy:number;mult:number}{
  const s=get(p),now=clock();if(s.dodgeUntil>now)return{dx:s.dodgeX,dy:s.dodgeY,mult:2.5};
  if(s.skidUntil>now)return{dx:s.skidX,dy:s.skidY,mult:SHOVE_RULES.bounceSpeedMult};
  return{...p.input,mult:(p.adventureSneak&&p.interior?.templateId==='mine'?.55:1)*(s.guard?.48:s.shove?.4:s.chargeAt!==undefined?.65:s.attack?(s.attack.spec.mounted?.88:.72):1)};
}
export interface CombatDamageSource {x:number;y:number;heavy?:boolean;parry?:()=>void;unblockable?:boolean;mult?:number}
// The hero's current aim / facing angle (enemy flankers read it to find the hero's back).
export function playerFacing(p:Player):number{return get(p).angle;}
export function defendPlayer(p:Player,amount:number,source?:CombatDamageSource):number {
  const s=get(p),now=clock();s.hurtAt=now;
  if(!source)return amount;
  // Sidestep i-frames beat every enemy blow, bolt and slam (even an unblockable one): this is the counter to a telegraph.
  if(now<s.iframeUntil){s.feedback='dodge';s.feedbackUntil=now+6;return 0;}
  if(source.unblockable)return amount;
  if(!s.guard||heroProfileOf(p).equipment.offhand?.kind!=='shield'||!facingPoint(s.angle,position(p),source,1.15))return amount;
  s.feedbackUntil=now+6;
  const parryWindow=now-s.guardAt<=4+graceTicks(p)+(hasAdventureTrait(heroProfileOf(p).equipment,"steady")?1:0);
  // A well-timed guard parries even a heavy blow (the enemy staggers, long enough to punish); a late one is smashed.
  if(source.heavy&&!parryWindow){spend(p,s,COMBAT_STAMINA.guardBrokenCost);s.guard=false;s.feedback='guardBreak';p.attackCooldownTicks=Math.max(p.attackCooldownTicks,6);return amount*.8;}
  // Q3.16: a parry or a block is Defence practice, and Defence shrinks what a block lets through.
  combatPracticeHero(p,1);
  if(parryWindow){s.feedback='parry';s.counterUntil=now+(hasAdventureTrait(heroProfileOf(p).equipment,'counter')?26:18);source.parry?.();return 0;}
  s.feedback='block';spend(p,s,COMBAT_STAMINA.blockCost);if(s.exhausted){s.guard=false;s.feedback='guardBreak';spend(p,s,0);return amount*.8;}return amount*.4*heroGuardMult(p);
}
export function playerCombatLive(p:Player):CombatLive|undefined {
  const s=runtime.get(p);if(!s||s.context!==context(p)||p.dead)return;const now=clock(),a=s.attack;
  const sh=s.shove,fx=s.fx&&s.fx.until>now?s.fx:undefined;
  const phase=a?(now<a.contact?'windup':'recovery'):sh?'shove':s.chargeAt!==undefined?'charge':s.dodgeUntil>now?'dodge':s.guard?'guard':s.guardWanted&&!hasShield(p)?'brace':'ready';
  if(phase==='ready'&&s.dodgeReady<=now&&s.feedbackUntil<=now&&s.counterUntil<=now&&!fx&&!s.arrow&&s.shoveReady<=now)return;
  const progress=a?(now<a.contact?(now-a.start)/Math.max(1,a.contact-a.start):(now-a.contact)/Math.max(1,a.end-a.contact)):sh?(now-sh.start)/Math.max(1,sh.end-sh.start):s.chargeAt!==undefined?Math.min(1,(now-s.chargeAt)/COMBAT_CHARGE_TICKS):0;
  const shoveInfo={...(sh?{shove:sh.kind}:{}),...(s.shoveReady>now?{shoveCooldown:s.shoveReady-now}:{}),...(fx?{shoveFx:{id:fx.id,result:fx.result,kind:fx.kind,x:fx.x,y:fx.y}}:{})};
  return{...(s.arrow?{arrow:{x:s.arrow.x,y:s.arrow.y,angle:s.arrow.spec.angle}}:{}),...shoveInfo,phase,angle:a?.spec.angle??sh?.angle??s.angle,progress:Math.max(0,Math.min(1,progress)),heavy:a?.spec.heavy??(s.chargeAt!==undefined&&now-s.chargeAt>=COMBAT_CHARGE_TICKS),weapon:a?.spec.weapon??combatWeapon(heroProfileOf(p).equipment.weapon?.kind),dodgeCooldown:Math.max(0,s.dodgeReady-now),...(s.counterUntil>now?{counter:true}:{}),...(s.feedbackUntil>now?{feedback:s.feedback}:{})};
}
export function preparePlayerSpell(p:Player):boolean {const s=get(p);if(s.attack||s.shove||s.dodgeUntil>clock()||s.exhausted||s.stam<COMBAT_STAMINA.spell)return false;s.guard=false;s.chargeAt=undefined;s.buffered=undefined;return true;}
