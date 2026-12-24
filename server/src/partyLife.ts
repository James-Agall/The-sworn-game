import { stewardView } from './stewardOrders.js';
import { gameDay } from "./today.js";
import { sendTo, broadcastEvent } from "./net.js";
import {PARTY_ROLES,type PartyRolesView} from '@colony/shared/partyLife';
import {heroProfiles,type Clan} from './state.js';
import {heroRoster,heroKey} from './heroes.js';
import {withClan,clanOf,forEachClan} from './clans.js';
import {assignRole,captainSlot,clearRole,heroRoleLevel,quartermasterFoodMult,roleHolder,roleOf,roleSkillLevels} from './companionRoles.js';
import {armySoldiers,armyDays} from './armyUpkeep.js';
import {foodSnapshot} from './colonists.js';
import {specialResidences} from './specialCast.js';
// One view over native followers and the expedition companion; all decisions/effects remain code-owned.
import {type PartyView,cleanPartyLife,rememberParty,bondStage} from '@colony/shared/partyLife';
import {SPECIAL_BY_ID} from '@colony/shared/specialCast';
import {STORIES} from '@colony/shared/stories';
import {TILE_SIZE,TileType,TICK_RATE} from '@colony/shared/protocol';
import {state,players,wildlife} from './state.js';
import type {Player,Colonist} from './types.js';
import {heroProfileOf} from './heroes.js';
import {lifeOf,toast,startTalk,closeTalk,gainSkill,handleHeroAction} from './herolife.js';
import {followersInsideForSave,followersOf,followerInside,stopFollowing,partySnapshot,recoverDaysLeft} from './followers.js';
import {companionAction} from './companions.js';


import {storyOffers,storyDialogue,storyOnMeet} from './story.js';
import {companionRoomGrid} from './interiors.js';
import {clearSight} from './mines.js';
import {explorationView} from './adventureLoot.js';
import {setConversationPartyLookup,conversationHeld} from './conversationHold.js';
export function partyActors(p:Player){const f=followersOf(p),r=heroProfileOf(p).companion;return r&&!f.some(c=>c.id===r.actor.id)?[r.actor,...f]:f;}
export function partyActor(p:Player,id:string){return partyActors(p).find(c=>c.id===id);}
setConversationPartyLookup((p,s)=>partyActor(p,s.id)===s);
const castOf=(c:Colonist)=>c.partyCastId;
const nameOf=(c:Colonist)=>SPECIAL_BY_ID.get(castOf(c)??'')?.name??c.heroName??c.person?.name??`Your ${c.kind}`;
function social(p:Player){const life=lifeOf(p);return life.partyLife??(life.partyLife=cleanPartyLife(undefined));}
export function partyBond(p:Player,c:Colonist){const s=social(p),id=castOf(c)??c.id;let b=s.people.find(b=>b.id===id);if(!b){b={id,bond:10,memories:[],milestones:[]};s.people=[...s.people,b].slice(-32);}return b;}
export function partyPosition(p:Player,c:Colonist){const r=heroProfileOf(p).companion,a=r?.actor.id===c.id?r.inside:followerInside(c.id);if(p.interior)return a&&a.key===p.interior.key&&a.variant===p.interior.variant&&a.storey===p.interior.storey?{x:(a.x+.5)*32,y:(a.y+.5)*32}:undefined;return a?undefined:{x:c.x,y:c.y};}
export function partyNear(p:Player,c:Colonist,range=4){const a=partyPosition(p,c),at=p.interior??p;return !!a&&c.hp>0&&Math.hypot(a.x-at.x,a.y-at.y)<=range*TILE_SIZE;}
interface Runtime {sent:string;location:string;hp:number;combat:boolean;lastRemark:number;remark?:{id:string;text:string};serial:number;tiles:Uint8Array}
const runtime=new WeakMap<Player,Runtime>();
function rt(p:Player){let r=runtime.get(p);if(!r||r.tiles!==state.tiles){r={sent:'',location:'',hp:p.hp,combat:false,lastRemark:-1e9,serial:0,tiles:state.tiles};runtime.set(p,r);}return r;}
function remark(p:Player,text:string){const r=rt(p);if(social(p).muted||state.spellTick-r.lastRemark<30*TICK_RATE)return;r.lastRemark=state.spellTick;r.remark={id:p.id+':'+(++r.serial),text};}
export function partyEvent(p:Player,type:string,key:string){
 const labels:Record<string,string>={rescue:'We freed people held captive.',clue:'We read an account together.',clear:'We made it through a dangerous place.',decision:'We made an important decision together.',story:'We saw a quest through together.',recovery:'You helped me recover.',defeat:'We faced a powerful enemy together.'};
 const text=labels[type];if(!text)return;const actors=partyActors(p).filter(c=>partyNear(p,c,10));if(!actors.length)return;
 for(const c of actors)rememberParty(partyBond(p,c),{key:type+':'+key,day:gameDay(),text:type==='decision'?(castOf(c)==='mother-aveline'&&key.endsWith(':law')?'I respect keeping an account. Let us make sure families receive help too.':castOf(c)==='ser-alden'&&key.endsWith(':aid')?'I favour a watch as well, but shelter matters. We chose to help travellers first.':text):text},type==='story'?12:type==='decision'?5:3);
 if(actors.length>1&&['clear','rescue'].includes(type))remark(p,`${nameOf(actors[0])}: ${type==='rescue'?'They are free. Let us get them somewhere safe.':'We came through together.'}\n${nameOf(actors[1])}: ${type==='rescue'?'I will watch the way out.':'And we should tend our wounds before going further.'}`);
 else remark(p,`${nameOf(actors[0])}: ${text}`);
}
export function partyHistoryFacts(p:Player,id:string){const b=lifeOf(p).partyLife?.people.find(b=>b.id===id);return b?[`This hero is ${bondStage(b.bond)} to you.`,...b.memories.slice(-3).map(m=>'You remember: '+m.text)]:[];}
export function partyFacts(p:Player,c:Colonist){const b=partyBond(p,c),cast=SPECIAL_BY_ID.get(castOf(c)??'');return [...(cast?[cast.bio]:[]),`You travel with this hero. Your relationship is ${bondStage(b.bond)}.`,c.recover?'You are recovering from an injury.':c.hp<c.maxHp*.5?'You are badly hurt.':'You are fit to continue travelling.',...b.memories.slice(-3).map(m=>'You remember: '+m.text)];}
function observation(p:Player,c:Colonist){
 const grid=companionRoomGrid(p),I=p.interior;
 if(grid&&I){const from={x:I.x/32-.5,y:I.y/32-.5},view=explorationView(p,false),o=view?.objects.find(o=>o.available&&Math.hypot(o.x-from.x,o.y-from.y)<=3&&clearSight(grid,from,o));
  if(o)return `There is a ${o.kind} within sight. ${o.kind==='alarm'?'A signal could bring more guards.':o.kind==='cage'?'Check whether someone needs help.':'We can examine it before moving on.'}`;
  const prop=grid.map.props.find(q=>Math.hypot(q.x-from.x,q.y-from.y)<=3&&clearSight(grid,from,q));
  if(prop)return `There is a ${prop.prop.replace(/([A-Z])/g,' $1').toLowerCase()} nearby. ${/bed|bench|chair|campfire/.test(prop.prop)?'This could be a place to pause.':'Use it yourself if you need it; I will keep clear.'}`;
  return 'Let us watch the entrances and leave ourselves a way back.';
 }
 const x=Math.floor(p.x/32),y=Math.floor(p.y/32);let trees=0,gates=0;
 for(let yy=Math.max(0,y-3);yy<=Math.min(state.WORLD_TILES_Y-1,y+3);yy++)for(let xx=Math.max(0,x-3);xx<=Math.min(state.WORLD_TILES_X-1,x+3);xx++){
  const tile=TileType[state.tiles[yy*state.WORLD_TILES_X+xx]]??'';if(/tree|pine|birch/i.test(tile))trees++;if(/gate/i.test(tile))gates++;
 }
 const role=heroProfileOf(p).companion?.actor.id===c.id?heroProfileOf(p).companion!.role:c.kind;
 if(role==='ranger'){let budget=192;for(const a of wildlife.values()){if(--budget<0)break;if(a.hp>0&&Math.hypot(a.x-p.x,a.y-p.y)<=3*TILE_SIZE)return `There is a ${a.kind} nearby. We can watch it before deciding whether to hunt.`;}}
 return gates?'Keep the gate clear. We should leave room for people passing through.':trees>3?(role==='ranger'?'The trees break up our view. Stay close and follow the same trail.':'Single file through the trees; we can spread out beyond them.'):'I see no particular sign to report nearby. We can keep to our route.';
}
export function partyTalk(p:Player,id:string,node='start'):{text:string;choices:{label:string;next?:string;action?:'bye'}[]}|undefined{
 const c=partyActor(p,id);if(!c||!partyNear(p,c))return;const sharedStory=node==='start'&&castOf(c)?storyOnMeet(p,castOf(c)!):'';const b=partyBond(p,c),cast=SPECIAL_BY_ID.get(castOf(c)??''),memory=b.memories.at(-1);
 const choices=[{label:'How are you holding up?',next:'party:condition'},{label:'What do you think of this place?',next:'party:place'},{label:'What should we do next?',next:'party:next'},{label:'Tell me about yourself.',next:'party:background'},...(roleHolder('steward',clanOf(p))===c.id?[{label:'About the town at home.',next:'steward:start'}]:[]),{label:'About what happened earlier…',next:'party:memory'},{label:'Let us take a rest.',next:'party:rest'},{label:'Do you know anyone here?',next:'party:introduce'},...(b.bond>=60?[{label:'Could you teach me something?',next:'party:lesson'}]:[])];
 let text=[sharedStory,cast?cast.hook:'I am with you. What is on your mind?'].filter(Boolean).join('\n\n');
 if(node==='party:condition')text=c.recover?`Still recovering. Give me ${recoverDaysLeft(c)} more days before expecting my full strength.`:c.hp<c.maxHp*.5?'I am hurt. We should find somewhere safe to recover.':'I can keep going. Thank you for asking.';
 if(node==='party:place')text=observation(p,c);
 if(node==='party:next'){const flags=lifeOf(p).flags,activeStories=STORIES.filter(s=>flags[`story:${s.id}:step`]&&!flags[`story:${s.id}:done`]),active=activeStories.find(s=>flags['journal:track:'+s.id])??activeStories[0];const step=active?.steps[(lifeOf(p).flags[`story:${active.id}:step`]??1)-1];text=step?`We agreed to follow ${active!.title}. ${step.text}`:'We have no story objective underway. We could ask at a town noticeboard or prepare supplies before travelling.';}
 if(node==='party:background')text=cast?.bio??(c.person?`${c.person.name} is my name. I served as ${c.kind} before joining this journey.`:`I serve as ${c.kind}. My place in this party is to help you return safely.`);
 if(node==='party:introduce'){const connection=cast?SPECIAL_BY_ID.get(cast.connection):undefined,h=connection&&!connection.hostile?specialResidences().find(h=>h.id===connection.id):undefined;const near=h&&(p.interior?p.interior.tx===h.tx&&p.interior.ty===h.ty:Math.hypot(p.x/32-.5-h.tx,p.y/32-.5-h.ty)<=3);if(connection&&near){lifeOf(p).flags['known:'+connection.id]=1;text=`I know ${connection.name}, ${connection.title}. Let me introduce you; speak with them yourself when you are ready.`;}else text='I have no particular contact to introduce here. We can ask the residents ourselves.';}
 if(node==='party:memory')text=memory?memory.text+' I remember the part we played.':'We have not yet faced a defining event together. Give it time.';
 if(node==='party:rest'){if(p.interior&&/tavern|house|hall|church|hut|farmhouse/.test(p.interior.templateId)){handleHeroAction(p,'rest',undefined);text='A pause here would do us good. I will stay nearby.';}else text='Choose a safe place first. We should not settle down beside danger.';}
 if(node==='party:lesson'){if(b.bond<60)text='Let us gain more experience together first.';else if(b.lessonDay===gameDay())text='We have practised enough for today.';else if(!p.interior||!/tavern|house|hall|church|hut|farmhouse/.test(p.interior.templateId))text='Ask me again when we have stopped somewhere safe.';else{b.lessonDay=gameDay();gainSkill(p,castOf(c)==='neri-bow'?'hunting':'speech',5);text='A little practice together. (+5 experience; available again tomorrow)';}}
 if(node.startsWith('story:')&&cast){const response=storyDialogue(p,cast.id,node);if(response)return {...response,choices:response.choices.map(q=>({label:q.label,next:q.next}))};}
 return {text,choices:[...choices,...(cast?storyOffers(p,cast.id):[]),{label:'Farewell.',action:'bye'}]};
}
export function openPartyTalk(p:Player,c:Colonist){
 if(!partyNear(p,c)){toast(p,'Move close to your companion to talk.');return;}
 const pos=partyPosition(p,c)!;startTalk(p,{partyId:c.id,role:'villager',name:nameOf(c),d:0,colonist:c,...(p.interior?{interiorNpcId:'ally:'+c.id,interiorRoom:`${p.interior.key}:${p.interior.storey}`+(p.interior.variant?`:L${p.interior.variant}`:''),inside:{key:p.interior.key,x:pos.x,y:pos.y,anchor:{x:p.interior.tx,y:p.interior.ty}}}:{})});

}
export function handlePartyCommand(p:Player,id:unknown,command:unknown){
 if(p.dead||typeof command!=='string'||typeof id!=='string'||id.length>100)return;
 if(command==='mute'){social(p).muted=!social(p).muted;rt(p).remark=undefined;sendParty(p);return;}
 const c=partyActor(p,id);if(!c)return;
 if(command==='talk'){openPartyTalk(p,c);return;}
 if(state.isPaused)return;
 const r=heroProfileOf(p).companion;
 if(['follow','hold','retreat','regroup','dismiss'].includes(String(command))){
  closeTalk(p);
  if(r?.actor.id===id){companionAction(p,'party:'+(command==='regroup'?'follow':command));c.partyOrder=r.command;}
  else if(command==='dismiss')stopFollowing(c);
  else{c.partyOrder=command==='regroup'?'follow':command as 'follow'|'hold'|'retreat';c.holdFire=command==='retreat';c.targetMobId=null;c.path=[];if(command==='hold'){c.rallyX=c.x;c.rallyY=c.y;c.rallyTileX=Math.floor(c.x/32);c.rallyTileY=Math.floor(c.y/32);}const a=followerInside(id);if(a)a.path=[];}
  sendParty(p);
 }
}
// Q3.14 companion roles (companionRoles.ts): the clan's Keep heroes who may hold one, and who holds each.
const ROLE_HOLDABLE=new Set(['alive','knockedOut']);
function rolesView(p:Player):PartyRolesView|undefined{return withClan(clanOf(p),()=>{
 const roster=heroRoster().filter(h=>ROLE_HOLDABLE.has(h.status));if(!roster.length&&!PARTY_ROLES.some(d=>roleHolder(d.id)))return undefined;
 const nameOfHero=(id:string)=>roster.find(h=>h.id===id)?.name;
 return{heroes:roster.map(h=>({id:h.id,name:h.name,level:heroProfiles.get(heroKey(h.id))?.level??1,...(roleOf(h.id)?{role:roleOf(h.id)}:{})})),slots:[...state.taskForces.keys()].sort((a,b)=>a-b),
  roles:PARTY_ROLES.map(d=>{const id=roleHolder(d.id),slot=d.id==='captain'?captainSlot():undefined;return{id:d.id,...(id?{holderId:id,holderName:nameOfHero(id)??'Hero'}:{}),level:id?heroRoleLevel(id,d.id):0,skills:id?roleSkillLevels(id,d.id):d.skills.map(s=>({id:s,level:0})),...(slot!==undefined?{slot}:{}),
   effect:!id?d.text:d.id==='quartermaster'?`The army eats ${Math.round(quartermasterFoodMult()*100)}% of its rations.`:d.id==='captain'?(slot!==undefined?`Leads task force ${slot}.`:'Choose a task force to lead.'):d.text};})};
});}
// Gives (heroId) or empties (heroId '') a role in `clan`; the hero must be one of its Keep heroes, standing or
// knocked out. Returns the notice, or an error.
export function setPartyRole(clan:Clan,role:unknown,heroId:unknown,slot?:unknown):{ok:boolean;text:string}{return withClan(clan,()=>{
 const def=PARTY_ROLES.find(d=>d.id===role);if(!def||typeof heroId!=='string')return{ok:false,text:'Unknown role'};
 if(!heroId)return{ok:true,text:assignRole(clan,def.id,undefined,'')};
 const h=heroRoster().find(h=>h.id===heroId&&ROLE_HOLDABLE.has(h.status));if(!h)return{ok:false,text:'That hero cannot take a role now'};
 const s=def.id==='captain'&&typeof slot==='number'&&state.taskForces.has(slot)?slot:undefined;
 return{ok:true,text:assignRole(clan,def.id,heroId,h.name,s)};
});}
export function handleAssignRole(p:Player,role:unknown,heroId:unknown,slot?:unknown){if(p.dead)return;const r=setPartyRole(clanOf(p),role,heroId,slot);toast(p,r.text);sendParty(p);}
// Once a second: a role whose hero fell or left the clan becomes empty, with a notice to the clan.
export function checkRoleHolders(){forEachClan(clan=>withClan(clan,()=>{const roles=clan.progress.roles;if(!roles||!PARTY_ROLES.some(d=>roles[d.id]))return;
 const roster=heroRoster();for(const d of PARTY_ROLES){const id=roles[d.id];if(!id)continue;const h=roster.find(h=>h.id===id);if(h&&ROLE_HOLDABLE.has(h.status))continue;
  clearRole(clan,d.id);broadcastEvent('death',`${h?.name??heroProfiles.get(heroKey(id))?.heroName??'Your companion'} ${h?'has fallen':'has left'}: the ${d.label.toLowerCase()} role is empty. Choose another in the party screen.`);}
}));}
export function sendParty(p:Player){
 const actors=partyActors(p),r=rt(p),native=partySnapshot(p).party,roles=rolesView(p);
 const days=withClan(clanOf(p),()=>{const extra=followersInsideForSave().filter(x=>!x.knockedOut),n=armySoldiers(extra).length;return n?{soldiers:n,...armyDays(foodSnapshot().days,extra)}:undefined;});
 const steward=withClan(clanOf(p),()=>stewardView(clanOf(p)));
 const view:PartyView={...(roles?{roles}:{}),...(steward?{steward}:{}),...(days?{days}:{}),members:actors.map(c=>{const b=partyBond(p,c),comp=heroProfileOf(p).companion,named=comp?.actor.id===c.id;return {id:c.id,...(castOf(c)?{castId:castOf(c)}:{}),name:nameOf(c),role:named?comp!.role:c.kind,hp:Math.ceil(c.hp),maxHp:c.maxHp,order:named?comp!.command:c.partyOrder??'follow',status:c.hp<=0?'Injured':c.recover?'Recovering':c.followRest?'Resting outside':conversationHeld(c)?'Talking':partyPosition(p,c)?'With you':'Waiting at the entrance',bond:b.bond,stage:bondStage(b.bond),near:partyNear(p,c)};}),muted:social(p).muted,...(r.remark?{remark:r.remark}:{}),down:native?.down??[],atChurch:native?.atChurch??false};
 const json=JSON.stringify(view);if(json===r.sent)return;r.sent=json;sendTo(p,{type:'partyState',party:view});
}
export function stepPartyLife(){
 if(state.cycleTick%TICK_RATE)return;
 checkRoleHolders();
 for(const p of players.values()){
  const actors=partyActors(p);if(!actors.length&&!rt(p).sent&&!partySnapshot(p).party?.down.length&&!withClan(clanOf(p),()=>heroRoster().length))continue;const r=rt(p),location=p.interior?`${p.interior.key}:${p.interior.storey}:${p.interior.variant}`:`road:${Math.floor(p.x/1024)},${Math.floor(p.y/1024)}`;
  if(location&&location!==r.location){for(const c of actors.filter(c=>partyNear(p,c,10)))rememberParty(partyBond(p,c),{key:'visit:'+location,day:gameDay(),text:p.interior?`We visited ${p.interior.tile===TileType.CampEntrance?'a bandit fort':p.interior.tile===TileType.CaveEntrance?'a cavern':p.interior.tile===TileType.RuinEntrance?'ancient ruins':p.interior.templateId.replace(/-/g,' ')} together.`:'We travelled a stretch of road together.'});if(actors[0]&&partyNear(p,actors[0]))remark(p,`${nameOf(actors[0])}: ${observation(p,actors[0])}`);}r.location=location;
  if(p.hp<r.hp){r.combat=true;}else if(actors.length&&r.combat&&actors.every(c=>!c.targetMobId)&&!p.dead){r.combat=false;remark(p,`${nameOf(actors[0])}: ${actors.some(c=>c.hp<c.maxHp*.5)?'We should tend our wounds before going further.':'Stay close. Let us make sure the way out is clear.'}`);}r.hp=p.hp;
  sendParty(p);
 }
}
