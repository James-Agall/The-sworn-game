import assert from 'node:assert/strict';
import {TileType as T,TILE_SIZE,TICK_RATE} from '@colony/shared/protocol';
import {GAME_DAY_TICKS} from './src/constants.js';
import {buildingHp,colonists,hearths,mobs,parkedMobs,players,raidGroups,respawnQueue,sites,state} from './src/state.js';
import {markTileRegistryStale,setTile} from './src/chunks.js';
import {newPerson,spawnColonistForPost} from './src/colonists.js';
import {updateColonist} from './src/colonists.js';
import {spawnGuardian} from './src/worldgen.js';
import {restoreChronicle} from './src/chronicle.js';
import * as V from './src/village.js';import * as R from './src/romance.js';import * as TS from './src/threat.js';import * as PR from './src/prowlers.js';import * as C from './src/crier.js';import * as K from './src/court.js';
import {holdConversation,releaseConversation,touchConversation,conversationHeld,conversationActive,pruneConversations,interiorConversationHeld,TALK_IDLE_MS} from './src/conversationHold.js';
import {startTalk,closeTalk,updateHeroLife,heroLifeDebug,furnitureTalk} from './src/herolife.js';
import {spawnSoldierAt} from './src/creative.js';
import {rallyUnit} from './src/orders.js';
import {separateBodies} from './src/pathfinding.js';
import {updateSiteWorker} from './src/sites.js';
import {updatePeacefulGuard} from './src/townLife.js';
const sent:any[]=[],otherSent:any[]=[];
const W=200,H=160,TCX=100,TCY=80;
state.WORLD_TILES_X=W;state.WORLD_TILES_Y=H;state.worldWidth=W*TILE_SIZE;state.worldHeight=H*TILE_SIZE;
state.tiles=new Uint8Array(W*H);state.biomes=new Uint8Array(W*H);state.siteGrounds=new Uint8Array(W*H);
state.cellHead=new Int32Array(W*H).fill(-1);state.cellNext=new Int32Array(64);state.routeCost=new Float64Array(W*H);
state.explored=new Uint8Array(W*H);state.pendingExplored=[];state.seasonsOff=true;state.hostileMover=false;
colonists.clear();mobs.clear();parkedMobs.clear();players.clear();hearths.clear();buildingHp.clear();respawnQueue.length=0;raidGroups.clear();sites.clear();
markTileRegistryStale();state.townCenters=[{x:TCX,y:TCY,level:1,hp:1000,name:'Ashford'} as any];setTile(TCY*W+TCX,T.TownCenter);
state.buildingTargetsDirty=true;state.cycleTick=10*GAME_DAY_TICKS;state.colonyHappiness=70;state.difficulty='normal';
for(const key of Object.keys(state.stock))(state.stock as any)[key]=0;
Object.assign(state.stock,{grain:500,wood:200,gold:500,tools:10});
restoreChronicle(undefined);V.restoreVillage(undefined);V.setVillageRequestRoll(()=>.99);R.setRomanceRoll(()=>1);TS.restoreThreat(undefined);PR.restoreProwlers(undefined);C.restoreCrier(undefined);K.restoreCourt(undefined);
const hero:any={id:'p3-hero',profileKey:'phase3-test',clan:0,dead:false,hp:100,x:(TCX+.5)*TILE_SIZE,y:(TCY+3.5)*TILE_SIZE,input:{dx:0,dy:0},socket:{readyState:1,OPEN:1,send:(raw:string)=>sent.push(JSON.parse(raw))}};
const other:any={...hero,id:'other',profileKey:'other',clan:1,socket:{readyState:1,OPEN:1,send:(raw:string)=>otherSent.push(JSON.parse(raw))}};
players.set(hero.id,hero);players.set(other.id,other);
let born=0;
function person(name:string){const c=spawnColonistForPost(TCX,TCY,'villager');c.person=newPerson('start',-1000+born++);c.person.name=name;c.person.homeX=TCX;c.person.homeY=TCY;c.x=hero.x+TILE_SIZE;c.y=hero.y;V.ensureNamedVillagers();return c;}
const patron=person('Edda'),second=person('Bram');
const camp:any={id:'camp-p3',faction:'bandit',keepX:TCX+30,keepY:TCY+4,garrison:['bandit1'],garrisonMax:8,tier:2,cleared:false,captured:false,name:'Redfang'};
sites.set(camp.id,camp);mobs.set('bandit1',{id:'bandit1',hp:50,x:camp.keepX*32,y:camp.keepY*32} as any);

const ok=(value:unknown,label:string)=>{assert(value,label);console.log('PASS '+label);};
const soldier=spawnSoldierAt('militia',hero.x+20,hero.y,0)!;soldier.person=newPerson('start',-1000);soldier.person.name='Edda';V.ensureNamedVillagers();
rallyUnit(soldier,soldier.x+160,soldier.y,null);
startTalk(hero,{role:'folk',name:'Edda',d:1,colonist:soldier});
const anchor={x:soldier.x,y:soldier.y},path=JSON.stringify(soldier.path);
for(let i=0;i<80;i++){state.cycleTick++;updateColonist(soldier,.05);separateBodies();}
assert.equal(soldier.x,anchor.x);assert.equal(soldier.y,anchor.y);assert.equal(JSON.stringify(soldier.path),path);
ok(conversationHeld(soldier),'native scripted conversation holds a moving colony unit, including crowd separation');
state.cycleTick+=TICK_RATE*90;ok(conversationHeld(soldier),'game-clock acceleration does not expire an active session');
closeTalk(hero);for(let i=0;i<20;i++){state.cycleTick++;updateColonist(soldier,.05);}
ok(Math.hypot(soldier.x-anchor.x,soldier.y-anchor.y)>1,'closing dialogue resumes the original movement');
// An ordinary worker is also held, not only guards or cosmetic town residents.
const worker=patron;worker.kind='lumberjack';worker.path=[{x:TCX+5,y:TCY+3}];worker.state='returning';
holdConversation(hero,worker);const wx=worker.x,wy=worker.y,workPath=JSON.stringify(worker.path);
for(let i=0;i<40;i++){state.cycleTick++;updateColonist(worker,.05);}assert.equal(worker.x,wx);assert.equal(worker.y,wy);assert.equal(JSON.stringify(worker.path),workPath);
ok(true,'colony worker work/path state is preserved while speaking');
releaseConversation(hero);
const townSite:any={id:'human-town',faction:'human',awake:true,captured:false,cleared:false,provoked:false,workers:[],garrison:[]};sites.set(townSite.id,townSite);
const town=spawnGuardian('townFarmer',{x:TCX+1,y:TCY+3},townSite.id,'fort');town.siteWorker='farmer';town.workB=TCY*W+TCX+5;townSite.workers.push(town.id);townSite.garrison.push(town.id);

holdConversation(hero,town);const tx=town.x,ty=town.y;for(let i=0;i<20;i++)updateSiteWorker(town,.05);assert.equal(town.x,tx);assert.equal(town.y,ty);
assert(updatePeacefulGuard(town,.05));assert.equal(town.x,tx);assert.equal(town.y,ty);
ok(true,'town workers and guard placement cannot move/snap a held speaker');
releaseConversation(hero);for(let i=0;i<20;i++)updateSiteWorker(town,.05);ok(Math.hypot(town.x-tx,town.y-ty)>1,'town work resumes when the session ends');
// Every listener owns a hold; one player leaving must not free another player’s speaker.
other.clan=0;holdConversation(hero,worker);holdConversation(other,worker);releaseConversation(hero);ok(conversationHeld(worker),'second listener keeps the same speaker stopped');releaseConversation(other);ok(!conversationHeld(worker),'last listener releases the speaker');
holdConversation(hero,worker);pruneConversations(performance.now()+TALK_IDLE_MS+1);ok(!conversationHeld(worker),'real inactivity timeout releases an abandoned conversation');
holdConversation(hero,worker);players.delete(hero.id);pruneConversations();ok(!conversationHeld(worker),'disconnect cleanup releases the speaker');players.set(hero.id,hero);
holdConversation(hero,worker);worker.hp--;ok(!conversationHeld(worker),'damage immediately interrupts the hold');
holdConversation(hero,town);townSite.provoked=true;ok(!conversationHeld(town),'hostility overrides conversation, so dialogue cannot freeze combat');townSite.provoked=false;
holdConversation(hero,worker);const replacement={...worker};colonists.set(worker.id,replacement);pruneConversations();ok(!conversationHeld(worker),'loading/replacing an entity invalidates its old hold');colonists.set(worker.id,worker);
// Leaving range and changing to furniture release the actual native dialogue session.
worker.x=hero.x+20;worker.y=hero.y;startTalk(hero,{role:'folk',name:'Edda',d:1,colonist:worker});hero.x-=1000;state.cycleTick=Math.ceil(state.cycleTick/TICK_RATE)*TICK_RATE;updateHeroLife();ok(!conversationHeld(worker)&&!heroLifeDebug(hero).talking,'walking away closes dialogue and releases the worker');
hero.x=worker.x-20;startTalk(hero,{role:'folk',name:'Edda',d:1,colonist:worker});furnitureTalk(hero,'Chest','Storage',[],{world:true,x:hero.x,y:hero.y,key:'chest',anchor:{x:TCX,y:TCY}});ok(!conversationHeld(worker),'opening furniture cannot leak the previous NPC hold');closeTalk(hero);
// Interior sessions use the exact room and floor, including residents with no world body.
hero.interior={key:'house',storey:0,variant:0,x:80,y:80};
holdConversation(hero,undefined,{key:'house',room:'house:0',id:'resident'});
ok(interiorConversationHeld('house:0','resident')&&!interiorConversationHeld('house:1','resident'),'interior holds are scoped to the resident and exact room');
hero.interior.storey=1;pruneConversations();ok(!interiorConversationHeld('house:0','resident'),'changing floor releases an interior speaker');
hero.interior.storey=0;holdConversation(hero,undefined,{key:'house',room:'house:0',id:'resident'});hero.interior=undefined;pruneConversations();ok(!interiorConversationHeld('house:0','resident'),'leaving a building releases a virtual resident');
holdConversation(hero,worker);const tiles=state.tiles;state.tiles=tiles.slice();pruneConversations();ok(!conversationHeld(worker),'new/load world tiles invalidate even an otherwise identical speaker');state.tiles=tiles;
holdConversation(hero,worker);worker.poisonTicksRemaining=TICK_RATE+1;worker.poisonDamagePerTick=1;const poisonedHp=worker.hp;updateColonist(worker,.05);assert.equal(worker.hp,poisonedHp-1);ok(!conversationHeld(worker),'poison keeps ticking and interrupts conversation when it damages the speaker');
console.log('All conversation hold/lifecycle checks passed.');process.exit(0);
