import { Graphics } from 'pixi.js';
import { combatStanceActive,attackSpec, type CombatLive, type DuelLive, type ShoveKind } from '@colony/shared/combatRules';
import { SHOVE_RULES } from '@colony/shared/enemyCombat';
import type { PlayerSnapshot } from '@colony/shared/protocol';

// ---- Shove feel (SHOVE-GUARDBREAK-2026-11-28.md): client-only, Pixi Graphics, no art ----
// The press is drawn at once (predicted); the server's outcome (CombatLive.shoveFx) adds hit-stop, a small camera nudge, dust / chips /
// a skid ring, and a word the first time. Effects are kept in the space they happened in (world px or interior px).
const TICK_MS = 50;
type Burst = { kind: 'dust' | 'chips' | 'skid' | 'shards'; x: number; y: number; angle: number; t0: number; ms: number; color: number };
const bursts: Burst[] = [];
let predicted: { t0: number; angle: number; kind: ShoveKind } | undefined;
let stopFrames = 0, nudgeX = 0, nudgeY = 0, nudgeT0 = 0;
export const combatFx = {
  // hit-stop: while true the renderer holds the actors' glide (a few frames)
  frozen: () => stopFrames > 0,
  // a small camera offset toward the impact (world / interior px), decaying over 160 ms
  nudge: () => { const k = Math.max(0, 1 - (performance.now() - nudgeT0) / 160); return { x: nudgeX * k, y: nudgeY * k }; },
};
function hitStop(frames: number, from: { x: number; y: number }, to: { x: number; y: number }, px: number) {
  stopFrames = Math.max(stopFrames, frames);
  const d = Math.hypot(to.x - from.x, to.y - from.y) || 1; nudgeX = (to.x - from.x) / d * px; nudgeY = (to.y - from.y) / d * px; nudgeT0 = performance.now();
}
export function heroImpact(from:{x:number;y:number},to:{x:number;y:number}){hitStop(2,from,to,1.5);}
const shardsAt = (x: number, y: number, angle: number, color = 0xd24a3a) => bursts.push({ kind: 'shards', x, y, angle, t0: performance.now(), ms: 420, color });
function drawBursts(g: Graphics) {
  const now = performance.now();
  for (let n = bursts.length - 1; n >= 0; n--) {
    const b = bursts[n], t = (now - b.t0) / b.ms;
    if (t >= 1) { bursts.splice(n, 1); continue; }
    const a = 1 - t, ca = Math.cos(b.angle), sa = Math.sin(b.angle);
    if (b.kind === 'dust') { // puffs at the feet, sliding back with the target, and a short push trail
      for (let k = 0; k < 3; k++) { const back = 4 + k * 7 + t * 10, side = (k - 1) * 5; g.circle(b.x - ca * back - sa * side, b.y + 6 - sa * back + ca * side, 2.5 + t * 4).fill({ color: 0xcbb89a, alpha: .45 * a }); }
      for (const side of [-4, 4]) g.moveTo(b.x - ca * 6 - sa * side, b.y + 4 - sa * 6 + ca * side).lineTo(b.x - ca * (18 + 10 * t) - sa * side, b.y + 4 - sa * (18 + 10 * t) + ca * side).stroke({ width: 1.2, color: 0xe8e1c9, alpha: .5 * a });
    } else if (b.kind === 'chips') { // stone chips off the wall / the other body
      for (let k = 0; k < 6; k++) { const ang = b.angle + Math.PI + (k - 2.5) * .5, r = 4 + t * 18; g.rect(b.x + Math.cos(ang) * r - 1.5, b.y + Math.sin(ang) * r - 1.5 - 8 * t * (1 - t), 3, 3).fill({ color: 0x9a968c, alpha: a }); }
    } else if (b.kind === 'skid') { // bounced off a heavy: a dull grey ring and skid marks
      g.circle(b.x, b.y, 10 + 14 * t).stroke({ width: 2, color: 0x8d8d88, alpha: .8 * a });
      for (const side of [-5, 5]) g.moveTo(b.x - sa * side, b.y + 6 + ca * side).lineTo(b.x - ca * 14 * t - sa * side, b.y + 6 - sa * 14 * t + ca * side).stroke({ width: 1.5, color: 0x77746c, alpha: .6 * a });
    } else { // a guard knocked aside: three short shards flying off the guard arc
      for (let k = -1; k <= 1; k++) { const ang = b.angle + k * .55, r = 16 + t * 16, x = b.x + Math.cos(ang) * r, y = b.y - 5 + Math.sin(ang) * r + 10 * t * t, rot = ang + t * 4;
        g.moveTo(x - Math.cos(rot) * 3.5, y - Math.sin(rot) * 3.5).lineTo(x + Math.cos(rot) * 3.5, y + Math.sin(rot) * 3.5).stroke({ width: 2.5, color: b.color, alpha: a }); }
    }
  }
}
// The shove shape (predicted or confirmed): a short white arc in front, the shield face thrust forward (bash) or a kick line.
function drawShove(g: Graphics, x: number, y: number, angle: number, kind: ShoveKind, progress: number) {
  const reach = SHOVE_RULES.reach, wind = Math.min(1, progress * (SHOVE_RULES.windup + SHOVE_RULES.recovery) / SHOVE_RULES.windup), out = progress < .3 ? wind : 1 - (progress - .3) / .7;
  const ca = Math.cos(angle), sa = Math.sin(angle), alpha = Math.max(.15, out);
  g.arc(x, y, reach, angle - SHOVE_RULES.arc / 2, angle + SHOVE_RULES.arc / 2).stroke({ width: 2.5, color: 0xf4f1e6, alpha: .85 * alpha });
  const d = 8 + 12 * out;
  if (kind === 'bash') g.moveTo(x + ca * d - sa * 8, y + sa * d + ca * 8).lineTo(x + ca * d + sa * 8, y + sa * d - ca * 8).stroke({ width: 4, color: 0xd8d4bf, alpha });
  else g.moveTo(x, y + 6).lineTo(x + ca * (d + 4), y + 6 + sa * (d + 4)).stroke({ width: 3, color: 0xd8d4bf, alpha });
}

export function combatPose(c?:CombatLive):{state:'attack'|'idle';phase:number}|undefined {
  if(!c)return;
  if(c.phase==='shove')return{state:'attack',phase:.3+Math.min(1,c.progress*3)*.2};
  if(c.phase==='charge')return{state:'attack',phase:.08+c.progress*.18};
  if(c.phase==='windup')return{state:'attack',phase:.26+c.progress*.22};
  if(c.phase==='recovery')return{state:'attack',phase:.48+c.progress*.52};
  if(c.phase==='guard')return{state:'idle',phase:0};
}
export function drawPlayerCombat(g:Graphics,at:{x:number;y:number},c?:CombatLive,own=false){
  if(own){
    drawBursts(g);
    // predicted: drawn from the key press until the server's own shove phase takes over
    if(predicted&&c?.phase!=='shove'){const p=(performance.now()-predicted.t0)/((SHOVE_RULES.windup+SHOVE_RULES.recovery)*TICK_MS);if(p<1)drawShove(g,at.x,at.y-6,predicted.angle,predicted.kind,p);else predicted=undefined;}
  }
  if(!c)return;const x=at.x,y=at.y-6,angle=c.angle;
  if(c.arrow){const {x,y,angle:a}=c.arrow;g.moveTo(x-Math.cos(a)*12,y-6-Math.sin(a)*12).lineTo(x,y-6).stroke({width:2,color:0xe7cea4});}
  if(c.phase==='shove'){drawShove(g,x,y,angle,c.shove??'bash',c.progress);return;}
  if(c.phase==='guard'||c.feedback){
    const color=c.feedback==='parry'?0xffe5a0:c.feedback==='guardBreak'?0xc95742:c.feedback==='dodge'?0x9fd6ff:0xbdbeb5;
    g.arc(x,y,18,angle-1.1,angle+1.1).stroke({width:c.feedback?3:2,color,alpha:.8});
    if(c.feedback)for(let n=-2;n<=2;n++){const a=angle+n*.23;g.moveTo(x+Math.cos(a)*20,y+Math.sin(a)*20).lineTo(x+Math.cos(a)*26,y+Math.sin(a)*26).stroke({width:1.5,color});}
  }
  if(c.phase==='charge'){
    g.arc(x,y,12,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.max(.02,c.progress)).stroke({width:2,color:c.heavy?0xe4b86c:0xd8d4bf,alpha:.8});
  }
  if(c.phase==='windup'||c.phase==='recovery'&&c.progress<.3){
    const s=attackSpec(c.weapon,c.heavy,false,angle),r=Math.min(s.reach,c.weapon==='bow'?65:48),alpha=c.phase==='windup'?.25:Math.max(0,.8-c.progress*2);
    if(c.weapon==='spear'||c.weapon==='bow')g.moveTo(x,y).lineTo(x+Math.cos(angle)*r,y+Math.sin(angle)*r).stroke({width:c.phase==='windup'?1:3,color:0xe8e1c9,alpha});
    else g.arc(x,y,r*.75,angle-s.arc/2,angle+s.arc/2).stroke({width:c.phase==='windup'?1:3,color:0xe8e1c9,alpha});
  }
  if(c.phase==='dodge')for(const n of [-1,1])g.moveTo(x-8,y+n*5).lineTo(x-15,y+n*7).stroke({width:1,color:0xc9bfa7,alpha:.55});
}
// Ground telegraph of an enemy attack (server data: shared/src/enemyCombat.ts). A thin outline marks the committed shape for the
// whole wind-up and a translucent fill grows across it; the blow lands when the fill is full. Heavy attacks are red and bigger,
// light ones amber. After a heavy blow a pale ring marks the punishable recovery; shots in flight are drawn as small bolts.
const guardSeen=new Map<string,{angle:number;broken:boolean;heavy:boolean;at:number}>();
export function drawDuelCue(g:Graphics,d?:DuelLive,offset=0,key?:string,onHeavy?:()=>void){
  if(!d)return;const x=d.x+offset,y=d.y+offset;
  if(key){
    // the guard arc shatters into red shards the moment it is broken
    const seen=guardSeen.get(key),now=performance.now();
    if(d.broken&&seen&&!seen.broken)shardsAt(x,y,seen.angle);
    const heavy=d.phase==="windup" && !!d.attack?.heavy;if(heavy&&!seen?.heavy)onHeavy?.();
    guardSeen.set(key,{heavy,angle:d.phase==='guard'?d.angle:seen?.angle??d.angle,broken:!!d.broken,at:now});
    if(guardSeen.size>400)for(const [k,v] of guardSeen)if(now-v.at>5000)guardSeen.delete(k);
  }
  if(d.broken){ // broken guard: a red pulsing outline, fading out over its last half second
    const fade=Math.min(1,d.broken.left/10),pulse=.45+.3*Math.sin(performance.now()/90);
    g.circle(x,y-8,15).stroke({width:2,color:0xd24a3a,alpha:pulse*fade});g.circle(x,y-8,18).stroke({width:1,color:0xd24a3a,alpha:.35*pulse*fade});
  }
  for(const s of d.shots??[]){
    const sx=s.x+offset,sy=s.y+offset,c=s.heavy?0xd24a3a:0xe7bd79;
    g.moveTo(sx,sy).lineTo(sx-Math.cos(s.angle)*9,sy-Math.sin(s.angle)*9).stroke({width:s.heavy?3:2,color:c,alpha:.9});
    g.circle(sx,sy,s.heavy?3:2).fill({color:c,alpha:.95});
  }
  const a=d.attack,heavy=!!a?.heavy,col=heavy?0xd24a3a:0xe7bd79;
  if(d.phase==='windup'&&a?.id==='shove'){ // the enemy shove: a short pale wedge with chevrons (it knocks a raised shield aside)
    const p=Math.max(.04,d.progress),half=(a.arc??1)/2,w=0xf2ead2;
    g.moveTo(x,y).arc(x,y,d.reach,d.angle-half,d.angle+half).closePath().stroke({width:1.5,color:w,alpha:.85});
    g.moveTo(x,y).arc(x,y,d.reach*p,d.angle-half,d.angle+half).closePath().fill({color:w,alpha:.12+.25*p});
    for(const r of [.45,.75]){const cx=x+Math.cos(d.angle)*d.reach*r,cy=y+Math.sin(d.angle)*d.reach*r,b=d.angle+Math.PI;
      g.moveTo(cx+Math.cos(b-.6)*5,cy+Math.sin(b-.6)*5).lineTo(cx,cy).lineTo(cx+Math.cos(b+.6)*5,cy+Math.sin(b+.6)*5).stroke({width:1.5,color:w,alpha:.9});}
    return;
  }
  if(d.phase==='windup'){
    const p=Math.max(.04,d.progress),shape=a?.shape??(d.style==='archer'||d.style==='keeper'?'line':'cone'),fill=.14+.26*p;
    if(shape==='circle'){
      const cx=x+Math.cos(d.angle)*(a?.offset??0),cy=y+Math.sin(d.angle)*(a?.offset??0),r=a?.radius??40;
      g.circle(cx,cy,r).stroke({width:1.5,color:col,alpha:.8});g.circle(cx,cy,r*p).fill({color:col,alpha:fill});
    }else if(shape==='line'||shape==='bolt'){
      const w=a?.width??(d.style==='keeper'?8:6),ex=Math.cos(d.angle),ey=Math.sin(d.angle),nx=-ey*w,ny=ex*w,len=d.reach,ln=len*p;
      g.poly([x+nx,y+ny,x+ex*len+nx,y+ey*len+ny,x+ex*len-nx,y+ey*len-ny,x-nx,y-ny]).stroke({width:1.2,color:col,alpha:.7});
      g.poly([x+nx,y+ny,x+ex*ln+nx,y+ey*ln+ny,x+ex*ln-nx,y+ey*ln-ny,x-nx,y-ny]).fill({color:col,alpha:fill});
    }else{
      const half=(a?.arc??(d.style==='reckless'?1.6:1.2))/2;
      g.moveTo(x,y).arc(x,y,d.reach,d.angle-half,d.angle+half).closePath().stroke({width:1.2,color:col,alpha:.7});
      g.moveTo(x,y).arc(x,y,d.reach*p,d.angle-half,d.angle+half).closePath().fill({color:col,alpha:fill});
    }
    g.circle(x,y,5+p*3).stroke({width:1,color:col,alpha:.65});
  }else if(d.phase==='recovery'&&heavy){
    g.circle(x,y,14+8*(1-d.progress)).stroke({width:1.5,color:0x9fd6ff,alpha:.7*(1-d.progress)+.15});
  }else if(d.phase==='stagger')g.circle(x,y-28,5).stroke({width:1.5,color:0xeee2c0});
  else if(d.phase==='guard')g.arc(x,y-5,15,d.angle-1,d.angle+1).stroke({width:1.5,color:0xb7bbb8,alpha:.65});
}
interface CombatDeps {
  send:(m:object)=>void;
  context:()=>{enabled:boolean;me:PlayerSnapshot|undefined;inside:boolean};
  swing:()=>void;
  // the hero carries a shield (shove = shield bash; without one, right mouse is a brace and Space kicks)
  shield:()=>boolean;
  armed:()=>boolean;
  // a left click the world should take instead of a strike (your building under the cursor, no foe in reach)
  clickThrough?:(e:PointerEvent)=>boolean;
  // the right button selects soldiers now instead of raising the shield (combatRules rightMouseSelects)
  selects?:(ctrl:boolean)=>boolean;
}
// First-use hints and words (client-side, best effort: storage may be unavailable)
const store={get:(k:string)=>{try{return localStorage.getItem(k);}catch{return null;}},set:(k:string,v:string)=>{try{localStorage.setItem(k,v);}catch{/* private mode: hints just show again */}}};
const SHOVE_HINT_USES=3;
export function setupPlayerCombat(deps:CombatDeps){
  let held=false,mouseHeld=false,guarding=false,pointer=-1,angle:number|undefined,lastAim=0,inside=false;
  const guide=document.createElement('div');guide.id='combat-guide';guide.hidden=true;document.body.append(guide);
  const word=document.createElement('div');word.id='combat-word';document.body.append(word);
  let shoveUses=Number(store.get('sworn.shoveUses')??0)||0,lastFx=-1,lastFeedback:string|undefined;
  const css=document.createElement('style');css.textContent=`#combat-guide{position:fixed;bottom:92px;left:50%;transform:translateX(-50%);z-index:17;padding:6px 12px;max-width:70vw;box-sizing:border-box;background:#eadcbbef;border:1px solid #907953;box-shadow:0 2px 5px #0005;color:#382e21;text-align:center;font:12px Georgia;pointer-events:none}#combat-guide[hidden]{display:none}body.interior-mode #combat-guide{bottom:18px}#combat-word{position:fixed;top:30%;left:50%;transform:translate(-50%,-50%) scale(.9);z-index:17;color:#f4e3b8;font:bold 26px Georgia;text-shadow:0 2px 0 #000a,0 0 8px #000a;pointer-events:none;opacity:0;transition:opacity .25s,transform .25s}#combat-word.show{opacity:1;transform:translate(-50%,-50%) scale(1)}`;document.head.append(css);
  const send=(action:string,extra:object={})=>deps.send({type:'combat',action,...(angle===undefined?{}:{angle}),...extra});
  function cancel(){if(held||guarding)send('cancel');held=mouseHeld=guarding=false;angle=undefined;}
  function press(){
    const c=deps.context();if(!c.enabled||held)return false;held=true;
    // guard / brace + Space: play the shove at once (the server confirms the hit)
    const s=c.me?.combat;
    if(guarding&&!c.me?.mounted&&!s?.shoveCooldown&&!c.me?.stamina?.exhausted&&s?.phase!=='windup'&&s?.phase!=='recovery'&&s?.phase!=='shove'&&s?.phase!=='dodge'){
      predicted={t0:performance.now(),angle:angle??s?.angle??0,kind:deps.shield()?'bash':'kick'};
    }
    send('press');return true;
  }
  function release(){if(!held)return;held=false;if(deps.context().enabled){send('release');}else send('cancel');}
  function aim(x:number,y:number){const c=deps.context(),p=c.me?.inside??c.me;if(!p||!c.enabled)return;const dx=x-p.x,dy=y-p.y;if(Math.hypot(dx,dy)<3)return;angle=Math.atan2(dy,dx);if(performance.now()-lastAim>100){send('aim');lastAim=performance.now();}}
  window.addEventListener('keyup',e=>{if(e.code==='Space')release();});
  window.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.repeat||e.ctrlKey||e.altKey||e.metaKey||!(e.code==='ShiftLeft'||e.code==='ShiftRight')||!deps.context().enabled)return;
    if(e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,button,[contenteditable=true]'))return;
    // Shift+Space remains pause. The sidestep is triggered on release of Shift, below.
    shiftAt=performance.now();shiftUsed=false;
  });
  let shiftAt=0,shiftUsed=false;
  window.addEventListener('keydown',e=>{if(e.shiftKey&&e.code!=='ShiftLeft'&&e.code!=='ShiftRight'&&!['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))shiftUsed=true;});
  window.addEventListener('keyup',e=>{
    if((e.code==='ShiftLeft'||e.code==='ShiftRight')&&shiftAt&&performance.now()-shiftAt<450&&!shiftUsed&&deps.context().enabled){e.preventDefault();send('dodge');}
    if(e.code==='ShiftLeft'||e.code==='ShiftRight')shiftAt=0;
  });
  const inStance=()=>combatStanceActive(deps.armed(),deps.context().enabled);
  window.addEventListener('keydown',e=>{
    if(!inStance() || e.code!=="Space" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,button,[contenteditable=true]")))return;
    e.preventDefault(); e.stopImmediatePropagation();
    if(!e.repeat){if(guarding)press();else send("dodge");}
  },true);
  window.addEventListener('pointerdown',e=>{
    if(!inStance() || !(e.target instanceof HTMLCanvasElement) || (e.button!==0 && e.button!==2))return;
    if(e.button===0&&deps.clickThrough?.(e))return;
    if(e.button===2&&!deps.context().inside&&deps.selects?.(e.ctrlKey))return;
    e.preventDefault();e.stopImmediatePropagation();
    // a second finger during a hold must not take over tracking: the first finger's lift ends the strike
    if(e.button===0&&mouseHeld&&e.pointerId!==pointer)return;
    pointer=e.pointerId;
    if(e.button===0)mouseHeld=press();else {guarding=true;send('guard',{on:true});}
  },true);
  window.addEventListener('pointerup',e=>{
    if(e.button===0&&held){e.preventDefault();e.stopImmediatePropagation();}
    if(e.pointerId===pointer)letGo(0);
  },true);
  // With both buttons down the browser sends no pointerup for the first one let go, only a move with the buttons left.
  function letGo(buttons:number){
    if(mouseHeld&&!(buttons&1)){mouseHeld=false;release();}
    if(guarding&&!(buttons&2)){guarding=false;send('guard',{on:false});}
  }
  window.addEventListener('pointermove',e=>{if(e.pointerId===pointer)letGo(e.buttons);},true);
  window.addEventListener('contextmenu',e=>{if(inStance()&&e.target instanceof HTMLCanvasElement){e.preventDefault();e.stopImmediatePropagation();}},true);
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  let lastText='',lastPhase='',wordUntil=0;
  function flashWord(text:string,flag:string){if(store.get(flag))return;store.set(flag,'1');word.textContent=text;word.classList.add('show');wordUntil=performance.now()+900;}
  function onShove(me:PlayerSnapshot,fx:NonNullable<CombatLive['shoveFx']>){
    const at=me.inside??me,dir=Math.atan2(fx.y-at.y,fx.x-at.x);predicted=undefined;
    if(fx.result==='bounce'){hitStop(2,fx,at,2);bursts.push({kind:'skid',x:at.x,y:at.y,angle:dir,t0:performance.now(),ms:380,color:0});return;}
    if(fx.result==='miss')return;
    if(fx.result==='slam'){hitStop(4,at,fx,4);bursts.push({kind:'chips',x:fx.x,y:fx.y,angle:dir,t0:performance.now(),ms:420,color:0});flashWord('Slammed!','sworn.word.slam');}
    else{hitStop(3,at,fx,2);bursts.push({kind:'dust',x:fx.x,y:fx.y,angle:dir,t0:performance.now(),ms:360,color:0});if(fx.result==='break')flashWord('Guard broken!','sworn.word.break');}
    // a slam is reported after the push that caused it: count the shove once
    if(fx.result!=='slam'&&shoveUses<SHOVE_HINT_USES){shoveUses++;store.set('sworn.shoveUses',String(shoveUses));}
  }
  function update(){
    if(stopFrames>0)stopFrames--;
    if(wordUntil&&performance.now()>wordUntil){word.classList.remove('show');wordUntil=0;}
    const c=deps.context();guide.hidden=!c.enabled;
    if(!c.enabled||inside!==c.inside){cancel();inside=c.inside;}
    if(!c.enabled)return;
    const s=c.me?.combat;
    if(s?.phase==="windup"&&lastPhase!=="windup")deps.swing();lastPhase=s?.phase??"";
    if(c.me&&s?.shoveFx&&s.shoveFx.id!==lastFx){if(lastFx>=0)onShove(c.me,s.shoveFx);lastFx=s.shoveFx.id;}
    // your own guard knocked aside (an enemy shove or a heavy blow): your shield shards fly the same way
    if(c.me&&s?.feedback==='guardBreak'&&lastFeedback!=='guardBreak'){const at=c.me.inside??c.me;shardsAt(at.x,at.y-6,s.angle);}
    lastFeedback=s?.feedback;
    const shoveHint=shoveUses>=SHOVE_HINT_USES||!deps.armed()||c.me?.mounted||s?.phase==='brace'?'':deps.shield()?'Shield up + Space: shove':'Hold right mouse + Space: kick';
    const action=s?.phase==='shove'?(s.shove==='kick'?'Kick!':'Shield bash!'):s?.phase==='brace'?'Bracing · Space: kick':s?.feedback==='parry'?'Perfect block — counterattack!':s?.feedback==='guardBreak'?'Guard broken':s?.phase==='charge'?(s.heavy?'Heavy ready — release Space':'Preparing strike…'):s?.phase==='guard'?'Guarding — protect your front':s?.phase==='windup'?'Striking…':s?.phase==='recovery'?'Recovering…':s?.counter?'Counterattack ready':'';
    const dodge=c.me?.mounted?'Mounted · keep moving':s?.dodgeCooldown?`Sidestep ${(s.dodgeCooldown/20).toFixed(1)}s`:'Tap Shift · sidestep';
    const text=[action,deps.armed()?'LMB · strike / hold for heavy (on your building, no foe near: open it) · Space dodge':'Space · strike / hold for heavy',deps.armed()&&!c.inside?deps.selects?.(false)?'RMB · select soldiers (drag a box)':'RMB · shield (Ctrl: select soldiers)':deps.armed()?'RMB · shield':c.inside?'':'RMB · select soldiers (drag a box)',dodge,shoveHint].filter(Boolean).join('   ·   ');
    if(text!==lastText){guide.textContent=text;lastText=text;}
  }
  return{press,release,aim,update,cancel,active:inStance};
}
