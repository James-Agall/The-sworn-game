import { duelStyle, facingPoint, strikeContains, attackSpec, type CombatStrike, type DuelLive, type DuelStyle } from '@colony/shared/combatRules';
import { WEAPON_RULES } from '@colony/shared/combatRules';
import { ENEMY_ROLE, ROLE_RULES, RUSH, KITE_RULES, GUARD_TURN_PER_TICK, GUARD_HEAVY_PIERCE_MULT, GUARD_HEAVY_STAGGER, HEAVY_PUNISH_MULT, STAGGER_PUNISH_MULT,
  ENEMY_STYLE_LIGHT, ENEMY_SHOVE, ENEMY_SHOVE_RULES, SHOVE_RULES, enemyMoves, enemyPhase, pickEnemyAttack, type EnemyAttack, type EnemyMoves, type EnemyWeight } from '@colony/shared/enemyCombat';
import type { MobKind } from '@colony/shared/protocol';
import { state } from './state.js';
import type { CombatDamageSource } from './playerCombat.js';

// Enemy duel state machine. Attack shapes, timings and roles are DATA (shared/src/enemyCombat.ts); this file only runs them.
// Phases: windup (geometry committed, telegraphed) -> recovery (punishable) | stagger (interrupted / parried) ; guard (shielded idle).
interface Enemy {kind:MobKind;x:number;y:number;hp:number;path:unknown[];id?:string}
interface Shot {x:number;y:number;angle:number;left:number;attack:EnemyAttack}
interface Duel {
  style:DuelStyle;phase:'windup'|'recovery'|'stagger'|'guard';start:number;end:number;
  x:number;y:number;angle:number;reach:number;targetId:string;ready:number;scale:number;attack:EnemyAttack;tx?:number;ty?:number;
}
// brokenUntil: guard broken by a shove (no guard, no bash); holdUntil: no new attack before this tick (shoved / guard broken);
// shoveReady: the enemy's own shove is off cooldown.
interface Memo {attacks:number;orbit:number;shots:Shot[];scale:number;band:number;rushReady:number;lastD:number;brokenUntil:number;holdUntil:number;shoveReady:number}
let duels=new WeakMap<Enemy,Duel>();
let memos=new WeakMap<Enemy,Memo>();
const memoOf=(e:Enemy)=>{let m=memos.get(e);if(!m){m={attacks:0,orbit:0,shots:[],scale:1,band:0,rushReady:0,lastD:0,brokenUntil:0,holdUntil:0,shoveReady:0};memos.set(e,m);}return m;};
export function clearDuel(e:Enemy){duels.delete(e);}
export function resetDuels(){duels=new WeakMap();memos=new WeakMap();}
interface DuelHooks {
  id:string;target:{x:number;y:number};range:number;ranged:boolean;ready:boolean;scale:number;
  clear:(a:{x:number;y:number},b:{x:number;y:number})=>boolean;
  hit:(source:CombatDamageSource)=>void;cooldown:()=>void;
  retreat?:()=>void;
  // Role movement (optional): move one step toward a point in the same units as the enemy, and the target's facing angle.
  moveTo?:(x:number,y:number,speedMult?:number)=>void;facing?:number;
  // Enemy shove (shielded / brute): the hero has held a raised guard for long (turtling), and what the shove does when it lands.
  turtling?:boolean;shove?:(source:CombatDamageSource)=>void;
}
export function staggerDuel(e:Enemy,ticks=7){const d=duels.get(e);if(!d)return;d.phase='stagger';d.start=state.spellTick;d.end=state.spellTick+ticks;d.ready=d.end+4;e.path=[];}
// Stagger an enemy that may not be duelling yet (a slam, a bowled-over neighbour): the duel state is created for `heroId`.
export function forceStagger(e:Enemy,ticks:number,heroId:string,scale:number){
  const d=duels.get(e),now=state.spellTick;
  if(d&&d.targetId===heroId){if(d.phase!=='stagger'||d.end<now+ticks)staggerDuel(e,ticks);return;}
  const style=duelStyle(e.kind);memoOf(e).scale=scale;
  duels.set(e,{style,phase:'stagger',start:now,end:now+ticks,x:e.x*scale,y:e.y*scale,angle:0,reach:0,targetId:heroId,ready:0,scale,attack:enemyMoves(e.kind,style).light});e.path=[];
}
export const guardBroken=(e:Enemy)=>(memos.get(e)?.brokenUntil??0)>state.spellTick;
// A hero's shove lands on this enemy (from: the hero, in the enemy's scaled px space). Decides the outcome; the push itself is moved by
// shove.ts. Heavy weight or a heavy wind-up (super-armour): bounce. A raised guard / defender bash facing the hero: guard broken.
// A light wind-up: interrupted. Returns the push fraction (of SHOVE_RULES.pushPx) the slide should use.
export function shoveEnemy(e:Enemy,from:{x:number;y:number},weight:EnemyWeight):{result:'push'|'bounce'|'break'|'interrupt';push:number}{
  const d=duels.get(e),m=memoOf(e),now=state.spellTick,push=SHOVE_RULES.weightPush[weight];
  const bashing=d?.phase==='windup'&&d.attack.id==='bash';
  if(weight==='heavy'||d?.phase==='windup'&&d.attack.heavy&&!bashing)return{result:'bounce',push:0};
  const guarded=d?.phase==='guard'&&facingPoint(d.angle,{x:d.x,y:d.y},from,1.2);
  if(guarded||bashing){
    m.brokenUntil=now+SHOVE_RULES.guardBreakTicks;m.holdUntil=Math.max(m.holdUntil,now+SHOVE_RULES.brokenAttackDelay);
    if(bashing)staggerDuel(e,SHOVE_RULES.interruptStagger);else duels.delete(e);
    return{result:'break',push};
  }
  if(d?.phase==='windup'){staggerDuel(e,SHOVE_RULES.interruptStagger);return{result:'interrupt',push};}
  m.holdUntil=Math.max(m.holdUntil,now+SHOVE_RULES.pushTicks);if(d?.phase==='guard')duels.delete(e);
  return{result:'push',push};
}
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const turnToward=(from:number,to:number,max:number)=>{const d=wrap(to-from);return Math.abs(d)<=max?to:from+Math.sign(d)*max;};
function strikeOf(a:EnemyAttack,angle:number,reach:number):CombatStrike{
  const s=attackSpec(a.shape==='line'?'spear':'sword',false,false,angle);
  s.reach=reach;s.arc=a.arc??1.2;s.width=a.width??6;return s;
}
const reachOf=(a:EnemyAttack,range:number,scale:number)=>a.shape==='circle'?(a.offset??0)+(a.radius??0):range*scale*a.reachMult;
// Does the committed attack hit `target` (px, scaled space)? circle: ground disc; cone / line: strikeContains.
function attackHits(a:EnemyAttack,from:{x:number;y:number},angle:number,reach:number,target:{x:number;y:number}):boolean {
  if(a.shape==='circle'){const cx=from.x+Math.cos(angle)*(a.offset??0),cy=from.y+Math.sin(angle)*(a.offset??0);return Math.hypot(target.x-cx,target.y-cy)<=(a.radius??0)+8;}
  return strikeContains(strikeOf(a,angle,reach),from,target,8);
}
function stepShots(e:Enemy,h:DuelHooks){
  const m=memoOf(e);if(!m.shots.length)return;
  const target={x:h.target.x*h.scale,y:h.target.y*h.scale},keep:Shot[]=[];
  for(const s of m.shots){
    const speed=(s.attack.speed??12),px=s.x,py=s.y;s.x+=Math.cos(s.angle)*speed;s.y+=Math.sin(s.angle)*speed;s.left-=speed;
    // Closest approach of this tick's segment to the target, against the shot half width plus the body radius.
    const dx=s.x-px,dy=s.y-py,len2=dx*dx+dy*dy||1,t=Math.max(0,Math.min(1,((target.x-px)*dx+(target.y-py)*dy)/len2));
    const near=Math.hypot(px+dx*t-target.x,py+dy*t-target.y);
    if(near<=(s.attack.width??6)+8){h.hit({x:px,y:py,heavy:s.attack.heavy,mult:s.attack.damageMult,parry:()=>{}});continue;}
    if(s.left<=0||!h.clear({x:px/h.scale,y:py/h.scale},{x:s.x/h.scale,y:s.y/h.scale}))continue;
    keep.push(s);
  }
  m.shots=keep;
}
// Only actors duelling a player use this small state machine. It never requests a path.
export function stepDuel(e:Enemy,h:DuelHooks):boolean {
  const now=state.spellTick,style=duelStyle(e.kind,h.ranged),role=ENEMY_ROLE[e.kind],distance=Math.hypot(e.x-h.target.x,e.y-h.target.y);
  const moves:EnemyMoves=enemyMoves(e.kind,style),memo=memoOf(e);
  memo.scale=h.scale;stepShots(e,h);
  let d=duels.get(e);
  if(d&&d.targetId!==h.id){duels.delete(e);d=undefined;}
  const fleeing=(role==='archer'||role==='caller')&&distance<h.range*ROLE_RULES.archer.fleeFraction;
  if(d&&d.phase!=='guard'){
    e.path=[];
    if(fleeing && d.phase==='recovery' && now-d.start<4)h.retreat?.();
    if(d.phase==='windup'&&d.attack.id==='rush'&&d.end-now<=KITE_RULES.burstTicks&&d.tx!==undefined)h.moveTo?.(d.tx,d.ty!,KITE_RULES.burstSpeedMult);
    if(now<d.end)return true;
    if(d.phase==='windup'){
      const a=d.attack,from={x:d.x,y:d.y},target={x:h.target.x*h.scale,y:h.target.y*h.scale};
      if(a.shape==='bolt'){
        memo.shots.push({x:d.x,y:d.y,angle:d.angle,left:d.reach,attack:a});
      }else if(a.id===ENEMY_SHOVE.id){
        if(attackHits(a,from,d.angle,d.reach,target)&&h.clear({x:d.x/h.scale,y:d.y/h.scale},h.target))h.shove?.({x:d.x,y:d.y});
      }else if(attackHits(a,from,d.angle,d.reach,target)&&h.clear({x:d.x/h.scale,y:d.y/h.scale},h.target)){
        const behind=role==='flanker'&&h.facing!==undefined&&!facingPoint(h.facing,h.target,{x:d.x/h.scale,y:d.y/h.scale},Math.PI-ROLE_RULES.flanker.rearHalfArc);
        h.hit({x:d.x,y:d.y,heavy:a.heavy,mult:a.damageMult*(behind?ROLE_RULES.flanker.backstabMult:1),parry:()=>staggerDuel(e,a.parryStagger)});
      }
      h.cooldown();
      if(duels.get(e)?.phase!=='stagger'){d.phase='recovery';d.start=now;d.end=now+a.recovery;}
      return true;
    }
    duels.delete(e);memo.orbit=0;return false;
  }
  if(distance>h.range||!h.clear(e,h.target)){
    if(d)duels.delete(e);
    // Flankers circle to the back of the hero before closing in; the orbit is capped so a hero who keeps turning still gets lunged at.
    if(role==='flanker'&&h.moveTo&&h.facing!==undefined&&distance<=ROLE_RULES.flanker.orbitRangeTiles*32/h.scale&&memo.orbit<ROLE_RULES.flanker.orbitMaxTicks&&h.clear(e,h.target)){
      const behind=!facingPoint(h.facing,h.target,e,Math.PI-ROLE_RULES.flanker.rearHalfArc);
      if(!behind){
        memo.orbit++;
        const cur=Math.atan2(e.y-h.target.y,e.x-h.target.x),back=h.facing+Math.PI,sign=wrap(back-cur)>=0?1:-1,r=Math.max(h.range*ROLE_RULES.flanker.orbitMinRadius,distance*.96),a=cur+sign*.5;
        h.moveTo(h.target.x+Math.cos(a)*r,h.target.y+Math.sin(a)*r);
        return true;
      }
    }
    // Kite counter: held at the end of its reach for a second, a grunt or brute rushes in.
    if(!d&&KITE_RULES.roles.includes(role)&&h.moveTo&&distance>h.range*KITE_RULES.minMult&&distance<=h.range*KITE_RULES.bandMaxMult&&h.clear(e,h.target)){
      // only ticks in which the gap is NOT closing count (a hero walking up to fight is not kiting)
      if(distance>=memo.lastD-.6)memo.band++;else memo.band=Math.max(0,memo.band-1);
      memo.lastD=distance;
      if(memo.band>=KITE_RULES.bandTicks&&h.ready&&now>=memo.rushReady){
        memo.band=0;memo.rushReady=now+RUSH.windup+RUSH.recovery+KITE_RULES.cooldownTicks;memo.attacks++;
        const ang=Math.atan2(h.target.y-e.y,h.target.x-e.x);
        duels.set(e,{style,phase:'windup',start:now,end:now+RUSH.windup,x:e.x*h.scale,y:e.y*h.scale,angle:ang,reach:distance*h.scale+KITE_RULES.reachPad,targetId:h.id,ready:0,scale:h.scale,attack:RUSH,tx:h.target.x,ty:h.target.y});
        e.path=[];return true;
      }
    }else memo.band=0;
    return false;
  }
  memo.band=0;
  const angle=Math.atan2(h.target.y-e.y,h.target.x-e.x);
  const broken=memo.brokenUntil>now;
  if(!h.ready||now<memo.holdUntil){
    if(broken){if(d)duels.delete(e);}
    else if(style==='defender'||role==='shielded'){
      // The guard turns toward the hero at a limited rate: get round it and the back is open.
      const prev=d&&d.phase==='guard'?d.angle:angle,turned=turnToward(prev,angle,GUARD_TURN_PER_TICK);
      duels.set(e,{style,phase:'guard',start:now,end:now+1,x:e.x*h.scale,y:e.y*h.scale,angle:turned,reach:h.range*h.scale,targetId:h.id,ready:0,scale:h.scale,attack:moves.light});
    }
    // Ranged enemies plant their feet between shots after their short recovery step.
    return true;
  }
  let attack:EnemyAttack;
  // A hero turtling behind a raised shield is shoved (shielded / brute, never with a broken guard); it does not count toward the heavy cadence.
  if(h.turtling&&h.shove&&!broken&&ENEMY_SHOVE_RULES.roles.includes(role)&&now>=memo.shoveReady){attack=ENEMY_SHOVE;memo.shoveReady=now+ENEMY_SHOVE_RULES.cooldownTicks;}
  else{
    attack=pickEnemyAttack(moves,memo.attacks,enemyPhase(e.id,moves.heavyEvery));memo.attacks++;
    // a broken guard cannot bash: the shield is knocked aside, so it swings instead
    if(broken&&attack.id==='bash')attack=ENEMY_STYLE_LIGHT.reckless;
  }
  // A shielded enemy commits its swing toward where the hero stands now, not the lagging guard direction.
  duels.set(e,{style,phase:'windup',start:now,end:now+attack.windup,x:e.x*h.scale,y:e.y*h.scale,angle,reach:reachOf(attack,h.range,h.scale),targetId:h.id,ready:0,scale:h.scale,attack});
  e.path=[];return true;
}
// What a player strike does to an enemy before damage is applied: the multiplier on the damage, and side effects
// (stagger). Frontal guard of a shielded enemy; heavy blow interrupts a wind-up; recoveries and staggers are punishable.
export function enemyGuardMultiplier(e:Enemy,from:{x:number;y:number},s:CombatStrike):number {
  const d=duels.get(e);
  // axe light blows bite into a broken guard (a stagger / heavy-recovery punish window is bigger and wins)
  const open=guardBroken(e)&&s.weapon==='axe'&&!s.heavy?SHOVE_RULES.axeBrokenMult:1;
  if(!d)return open;
  if(d.phase==='guard'&&facingPoint(d.angle,{x:d.x,y:d.y},from,1.2)){
    if(s.guardBreak){staggerDuel(e,10);return 1.15;}
    if(s.heavy&&!s.ranged){staggerDuel(e,GUARD_HEAVY_STAGGER);return GUARD_HEAVY_PIERCE_MULT;}
    return s.heavy||s.ranged?.4:WEAPON_RULES[s.weapon].guardLight;
  }
  if(d.phase==='windup'&&(d.attack.interrupt==='heavy'&&s.heavy||d.attack.interrupt==='any')){staggerDuel(e,d.attack.interruptStagger);return 1;}
  if(d.phase==='stagger')return STAGGER_PUNISH_MULT;
  if(d.phase==='recovery'&&d.attack.heavy&&d.attack.interrupt==='heavy')return HEAVY_PUNISH_MULT;
  return open;
}
export function duelLive(e:Enemy):DuelLive|undefined {
  const d=duels.get(e),m=memos.get(e);if(e.hp<=0)return;
  const now=state.spellTick,brokenLeft=m?Math.max(0,m.brokenUntil-now):0,broken=brokenLeft>0?{broken:{left:brokenLeft,total:SHOVE_RULES.guardBreakTicks}}:{};
  if(!d&&!m?.shots.length&&!brokenLeft)return;
  const shots=m?.shots.length?m.shots.map(s=>({x:Math.round(s.x),y:Math.round(s.y),angle:s.angle,heavy:s.attack.damageMult>1,speed:s.attack.speed??12,width:s.attack.width??6})):undefined;
  if(!d)return{phase:'recovery',style:duelStyle(e.kind,!!shots),x:e.x*m!.scale,y:e.y*m!.scale,angle:0,reach:0,progress:1,left:0,total:1,role:ENEMY_ROLE[e.kind],...(shots?{shots}:{}),...broken};
  const a=d.attack;
  // a committed wind-up keeps its origin; every other phase follows the body (a shoved enemy slides while staggered)
  const live=d.phase!=='windup'?{x:e.x*d.scale,y:e.y*d.scale}:{x:d.x,y:d.y};
  return{phase:d.phase,style:d.style,x:live.x,y:live.y,angle:d.angle,reach:d.reach,progress:Math.max(0,Math.min(1,(state.spellTick-d.start)/Math.max(1,d.end-d.start))),left:Math.max(0,d.end-state.spellTick),total:Math.max(1,d.end-d.start),
    attack:{id:a.id,shape:a.shape,heavy:a.damageMult>1,...(a.arc!==undefined?{arc:a.arc}:{}),...(a.width!==undefined?{width:a.width}:{}),...(a.radius!==undefined?{radius:a.radius}:{}),...(a.offset!==undefined?{offset:a.offset}:{})},role:ENEMY_ROLE[e.kind],...(shots?{shots}:{}),...broken};
}
