import assert from 'node:assert/strict';
import {TileType as T,PLAYER_GEAR_SLOTS} from '@colony/shared/protocol';
import {CONTRACTS,ADVENTURE_GEAR,adventureGear,adventureStrike,adventureTrait} from '@colony/shared/expeditions';
import {attackSpec} from '@colony/shared/combatRules';
import {explorationPlan} from '@colony/shared/adventure';
import {encounterMap} from '@colony/shared/encounters';
import {interiorLayoutAccessible,interiorSolidGrid,buildInteriorMap} from '@colony/shared/interiors';
import {state,players,heroProfiles,colonists,sites,tileOwner,ownerSiteIds} from './src/state.js';
import {markTileRegistryStale,setTile} from './src/chunks.js';
import {heroProfileOf,serializeHeroProfiles,restoreHeroProfiles,computeHeroStats,handleEquipItem} from './src/heroes.js';
import {specialResidences,resetSpecialResidences} from './src/specialCast.js';
import {expeditionEntries,expeditionAction,expeditionEvent,adventureRecipes,expeditionRoomMap} from './src/expeditions.js';
import {explorationView,explorationInteract,explorationAttack,explorationSave,restoreExploration,resetExploration,explorationDetection,stepExplorationAlarms} from './src/adventureLoot.js';
import {ensureEnteredEncounter,mineInteriorMap,resetMines,minesForSave,restoreMines,interiorBlast,updateMines} from './src/mines.js';
import {companionAction,stepCompanions,companionSnapshots,companionTargets} from './src/companions.js';
import {damageColonist} from './src/combat.js';
import {restoreLivestock,livestockForSave,trainAdventureHorse,horseAdventureEntries,handleAnimalAction,dismountHero} from './src/animals.js';
import {lifeOf} from './src/herolife.js';
import {resetPlayerCombat,combatMotion,queuePlayerAttack,stepPlayerCombat,defendPlayer,handleCombatInput,playerCombatLive} from './src/playerCombat.js';
import type {Player} from './src/types.js';
import {partyActors,partyBond,partyEvent,partyTalk,handlePartyCommand,stepPartyLife,sendParty,partyFacts} from './src/partyLife.js';
import {cleanPartyLife,rememberParty} from '@colony/shared/partyLife';
import {STORIES} from '@colony/shared/stories';
import {SPECIAL_BY_ID} from '@colony/shared/specialCast';
import {storyDialogue,storyOnMeet,storyEvent,journalSnapshot} from './src/story.js';
import {conversationHeld} from './src/conversationHold.js';
import {closeTalk} from './src/herolife.js';
import {followersOf,handleFollow,stepFollowersInside} from './src/followers.js';
let checks=0;const check=(name:string,fn:()=>void)=>{fn();checks++;console.log('PASS '+name);};
const W=96;Object.assign(state,{WORLD_TILES_X:W,WORLD_TILES_Y:W,worldWidth:W*32,worldHeight:W*32,tiles:new Uint8Array(W*W),biomes:new Uint8Array(W*W),siteGrounds:new Uint8Array(W*W),isPaused:false,spellTick:0,cycleTick:200,worldNoiseSalt:42});markTileRegistryStale();players.clear();colonists.clear();heroProfiles.clear();sites.clear();tileOwner.clear();ownerSiteIds.length=0;
const messages:any[]=[],p={id:'adventurer',profileKey:'adventurer',clan:0,x:336,y:368,hp:100,dead:false,input:{dx:0,dy:0},attackCooldownTicks:0,poisonTicksRemaining:0,socket:{OPEN:1,readyState:1,send:(s:string)=>messages.push(JSON.parse(s))}} as unknown as Player;players.set(p.id,p);
const town={id:'test-town',num:1,faction:'human',name:'Testford',cleared:false,captured:false} as any;sites.set(town.id,town);ownerSiteIds.push(town.id);
for(const[x,y,t]of [[10,10,T.Blacksmith],[15,10,T.House],[20,10,T.ChurchPost],[25,10,T.KnightPost],[30,10,T.Tavern],[35,10,T.SiteKeep]] as const){setTile(y*W+x,t);tileOwner.set(y*W+x,1);}
for(const[x,y,t]of [[16,32,T.CampEntrance],[48,32,T.CampEntrance],[80,32,T.CampEntrance],[16,64,T.RuinEntrance],[48,64,T.RuinEntrance],[80,64,T.RuinEntrance],[8,82,T.CaveEntrance],[40,82,T.CaveEntrance],[72,82,T.CaveEntrance]] as const)setTile(y*W+x,t);
resetSpecialResidences();const prof=heroProfileOf(p),home=specialResidences().find(h=>h.id==='hesta-ironroot')!;assert(home);p.x=(home.tx+.5)*32;p.y=(home.ty+.5)*32;

const hire=(role:string)=>{if(heroProfileOf(p).companion)companionAction(p,'party:dismiss');p.interior=undefined;const def={guard:'ser-alden',ranger:'neri-bow',healer:'mother-aveline'}[role]!,h=specialResidences().find(h=>h.id===def)!;assert(h);p.x=(h.tx+.5)*32;p.y=(h.ty+.5)*32;lifeOf(p).flags['adv:rescue-0:done']=1;state.stock.gold=500;companionAction(p,'party:hire:'+role);const r=heroProfileOf(p).companion!;assert(r);return r;};
check('all three questlines reference actual people, have journeys, decisions and aftermath',()=>{const qs=STORIES.filter(s=>s.companion);assert.equal(qs.length,3);for(const s of qs){assert(s.steps.some(q=>q.kind==='rescue'||q.kind==='clue'));assert(s.steps.some(q=>q.kind==='choice'));assert.equal(s.steps.at(-1)?.kind,'talk');for(const id of s.members)assert(SPECIAL_BY_ID.has(id),id);}});
check('bounded and sanitized relationship data; duplicate milestones never give bond twice',()=>{const a=cleanPartyLife({people:Array.from({length:100},(_,i)=>({id:'id'+i,bond:999,memories:Array.from({length:30},()=>({key:'a',day:1,text:'x'.repeat(900)})),milestones:Array(200).fill('a')}))});assert.equal(a.people.length,32);assert.equal(a.people[0].memories.length,8);assert.equal(a.people[0].memories[0].text.length,200);assert.equal(a.people[0].bond,100);const b={id:'test',bond:0,memories:[],milestones:[]} as any;rememberParty(b,{key:'rescue:1',text:'Rescue',day:1},3);rememberParty(b,{key:'rescue:1',text:'Rescue',day:1},3);assert.equal(b.bond,3);});
let c=hire('guard').actor;
check('recruited named identity, portrait ID and persistent relationship survive native saves',()=>{assert.equal(c.partyCastId,'ser-alden');assert.equal(c.heroName,SPECIAL_BY_ID.get('ser-alden')!.name);assert(lifeOf(p).flags['party:known:ser-alden']);partyEvent(p,'rescue','one');const bond=partyBond(p,c).bond;restoreHeroProfiles(JSON.parse(JSON.stringify(serializeHeroProfiles())));c=heroProfileOf(p).companion!.actor;assert.equal(partyBond(p,c).bond,bond);assert.equal(c.partyCastId,'ser-alden');});
check('commands are owner scoped; unknown commands and foreign IDs change nothing',()=>{const other={...p,id:'foreign',profileKey:'foreign',socket:p.socket} as Player;const before=JSON.stringify(heroProfileOf(p).companion);handlePartyCommand(other,c.id,'dismiss');handlePartyCommand(p,c.id,{toString:false});assert.equal(JSON.stringify(heroProfileOf(p).companion),before);});
check('hold, follow, retreat and regroup use native command state',()=>{for(const [cmd,expected]of [['hold','hold'],['retreat','retreat'],['regroup','follow'],['follow','follow']]){handlePartyCommand(p,c.id,cmd);assert.equal(heroProfileOf(p).companion!.command,expected);assert.equal(c.holdFire,expected==='retreat');}});
check('conversation stops a named follower and includes real background and shared events',()=>{c.x=p.x+32;c.y=p.y;handlePartyCommand(p,c.id,'talk');assert(conversationHeld(c));assert(partyTalk(p,c.id,'party:background')!.text.includes(SPECIAL_BY_ID.get(c.partyCastId!)!.bio));assert(partyFacts(p,c).some(x=>x.includes('freed people')));assert(partyTalk(p,c.id,'party:memory')!.text.includes('freed'));closeTalk(p);assert(!conversationHeld(c));});
check('dismissal and re-recruitment retain shared memory without duplicate actors',()=>{const before=partyBond(p,c).bond;companionAction(p,'party:dismiss');assert(!colonists.has(c.id));const next=hire('guard');c=next.actor;assert.equal(partyBond(p,c).bond,before);assert.equal(partyActors(p).filter(q=>q.partyCastId==='ser-alden').length,1);});
check('private roster updates are deduplicated; mute prevents new chatter',()=>{messages.length=0;sendParty(p);const n=messages.filter(m=>m.type==='partyState').length;sendParty(p);assert.equal(messages.filter(m=>m.type==='partyState').length,n);handlePartyCommand(p,'','mute');state.spellTick+=1000;partyEvent(p,'clear','muted');sendParty(p);assert.equal(messages.filter(m=>m.type==='partyState').at(-1).party.remark,undefined);handlePartyCommand(p,'','mute');});
check('all personal quests complete through native objectives and give rewards exactly once',()=>{
 for(const s of STORIES.filter(s=>s.companion)){
  const role=s.companion==='ser-alden'?'guard':s.companion==='neri-bow'?'ranger':'healer';c=hire(role).actor;
  storyDialogue(p,s.companion!,'story:'+s.id+':accept');
  for(let safety=0;safety<20&&!lifeOf(p).flags['story:'+s.id+':done'];safety++){
   const step=s.steps[(lifeOf(p).flags['story:'+s.id+':step']??1)-1];assert(step);
   if(step.actor){p.interior=undefined;stepCompanions();const h=specialResidences().find(h=>h.id===step.actor);assert(h||step.actor===c.partyCastId,step.actor);if(h){p.x=(h.tx+.5)*32;p.y=(h.ty+.5)*32;}c.x=p.x+16;c.y=p.y;
    if(step.kind==='talk')storyOnMeet(p,step.actor);
    else if(step.kind==='supply'){(state.stock as any)[step.good!]=100;storyDialogue(p,step.actor,'story:'+s.id+':deliver');}
    else if(step.kind==='choice')storyDialogue(p,step.actor,'story:'+s.id+':choice:'+step.choices![0].id);
   }else{
    const h=specialResidences().find(h=>h.id===step.target)!;assert(h,step.target);const rec=ensureEnteredEncounter(h.tx,h.ty)!,g=mineInteriorMap(h.tx,h.ty,1,rec.variant??0);p.interior={key:`${h.tx},${h.ty}`,tx:h.tx,ty:h.ty,tile:state.tiles[h.ty*W+h.tx],templateId:'mine',level:1,variant:rec.variant??0,storey:0,x:(g.map.spawn.x+.5)*32,y:(g.map.spawn.y+.5)*32,sent:'',nextRefresh:0};stepCompanions();
    const view=explorationView(p,false)!,o=view.objects.find(q=>q.kind===(step.kind==='rescue'?'cage':'note'));assert(o);p.interior.x=(o.x+.5)*32;p.interior.y=(o.y+.5)*32;heroProfileOf(p).companion!.inside!.x=o.x;heroProfileOf(p).companion!.inside!.y=o.y;lifeOf(p).flags['keys:'+p.interior.key]=1;
    explorationInteract(p,o.x,o.y,{hostileNear:()=>false});storyEvent(p,step.kind==='rescue'?'rescue':'clue',p.interior.key,o.id);
   }
  }
  assert(lifeOf(p).flags['story:'+s.id+':done'],s.id);const gold=state.stock.gold;storyOnMeet(p,s.companion!);storyDialogue(p,s.companion!,'story:'+s.id+':choice:'+s.steps.find(q=>q.kind==='choice')!.choices![0].id);assert.equal(state.stock.gold,gold,'quest rewards duplicated');assert(journalSnapshot(p).entries.find(e=>e.id===s.id)?.status==='complete');assert(partyBond(p,c).memories.some(m=>m.key==='story:'+s.id),'missing aftermath memory');
 }
});
check('bond lessons require trust and a safe place and cannot repeat that day',()=>{p.interior=undefined;c.x=p.x;c.y=p.y;const b=partyBond(p,c);b.bond=60;assert(partyTalk(p,c.id,'party:lesson')!.text.includes('safe'));const h={tx:20,ty:10};p.interior={key:`${h.tx},${h.ty}`,tx:h.tx,ty:h.ty,tile:T.ChurchPost,templateId:'church',level:1,variant:0,storey:0,x:80,y:80,sent:'',nextRefresh:0};const r=heroProfileOf(p).companion!;r.inside={key:p.interior.key,variant:0,storey:0,x:2,y:2,path:[],repath:0,act:'idle'};const first=partyTalk(p,c.id,'party:lesson');assert(first?.text.includes('+5'));assert(partyTalk(p,c.id,'party:lesson')!.text.includes('today'));});
check('relationship memory and lesson cooldown survive save/load',()=>{const saved=JSON.parse(JSON.stringify(serializeHeroProfiles())),before=JSON.stringify(lifeOf(p).partyLife);restoreHeroProfiles(saved);assert.deepEqual(lifeOf(p).partyLife,JSON.parse(before));});
check('full-party social update remains bounded with a thousand background actors',()=>{
 p.interior=undefined;const companion=heroProfileOf(p).companion!;delete companion.inside;companion.actor.hp=companion.actor.maxHp;companion.actor.x=p.x+16;companion.actor.y=p.y;colonists.set(companion.actor.id,companion.actor);
 for(let i=0;i<1000;i++){const clone={...companion.actor,id:'background-'+i,adventureOwner:undefined,partyCastId:undefined,follow:i<6?p.profileKey:undefined,person:undefined};colonists.set(clone.id,clone);}
 const costs:number[]=[];for(let i=0;i<150;i++){state.cycleTick+=20;state.spellTick+=20;const start=performance.now();stepPartyLife();costs.push(performance.now()-start);}costs.sort((a,b)=>a-b);const avg=costs.reduce((a,b)=>a+b)/costs.length,p95=costs[Math.floor(costs.length*.95)];assert(p95<10,`party update p95 ${p95.toFixed(2)} ms`);assert(lifeOf(p).partyLife!.people.length<=32);console.log('PERF party social, 1000 background actors / seven party members: '+JSON.stringify({avgMs:avg,p95Ms:p95,samples:costs.length}));
});
console.log(`PASS ${checks} companion immersion scenarios`);
process.exit(0);
