import type {Colonist,Mob,Player} from '../types.js';
import {TileType} from '@colony/shared/protocol';
import {colonists,sites,state} from '../state.js';
import {calendarNow,weatherNow} from '../calendar.js';
import {crierLog} from '../crier.js';
import {villagerView} from '../village.js';
import {GAME_DAY_TICKS} from '../constants.js';
import {BUILDING_NAMES} from '../constants.js';
import {templateIntent,type TalkIntent} from './talk.js';
import {cleanTalkMemory,type TalkMemory} from '@colony/shared/llmTalk';
export interface VirtualSpeaker {virtual:true;id:string;hp:number;siteId:string|undefined;role:string;llmTalk?:TalkMemory;publicFacts:string[];storeMemory:(memory:TalkMemory)=>void}
export type Speaker=Colonist|Mob|VirtualSpeaker;
export function memoryOf(s:Speaker):TalkMemory|undefined{return 'siteId' in s?s.llmTalk:s.person?.llmTalk;}
function setMemory(s:Speaker,m:TalkMemory){if('virtual' in s){s.llmTalk=m;s.storeMemory(m);return;}if('siteId' in s)s.llmTalk=m;else if(s.person)s.person.llmTalk=m;}
export function remember(s:Speaker,p:Player,act:string,line:string,question?:string){
 const m=cleanTalkMemory(memoryOf(s))??{exchanges:[],events:[]};
 m.exchanges.push({hero:p.profileKey,day:Math.floor(state.cycleTick/GAME_DAY_TICKS),text:`Hero: ${act}. Reply: ${line}`.replace(/[\r\n]/g,' ').slice(0,120),...(question?{question:question.slice(0,120),reply:line.slice(0,240)}:{})});setMemory(s,cleanTalkMemory(m)!);
}
// NPC talk v2: a typed exchange. The NPC's open question (askBack) is remembered per hero, with every question it has
// asked that hero; the hero's next message answers it and is kept as a hero fact straight away.
export function rememberTalk(s:Speaker,p:Player,intent:string,question:string,reply:string,o:{askBack?:string;answered?:string}){
 remember(s,p,intent,reply,question);
 const m=cleanTalkMemory(memoryOf(s))!,hero=p.profileKey;
 if(o.answered)m.heroFacts=[...(m.heroFacts??[]),{hero,text:`Asked "${o.answered}", the hero said: ${question}`}];
 m.askBack=[...(m.askBack??[]).filter(x=>x.hero!==hero),...(o.askBack?[{hero,text:o.askBack}]:[])];
 if(o.askBack)m.asked=[...(m.asked??[]),{hero,text:o.askBack}];
 setMemory(s,cleanTalkMemory(m)!);
}
// The low-priority bookkeeping result: what the NPC said about itself and what the hero said about themselves.
export function addTalkFacts(s:Speaker,p:Player,o:{selfClaims:string[];heroFacts:string[];remarks?:string[]}){
 const m=cleanTalkMemory(memoryOf(s))??{exchanges:[],events:[]};
 m.selfClaims=[...(m.selfClaims??[]),...o.selfClaims];
 m.remarks=[...(m.remarks??[]),...(o.remarks??[])];
 m.heroFacts=[...(m.heroFacts??[]),...o.heroFacts.map(text=>({hero:p.profileKey,text}))];
 setMemory(s,cleanTalkMemory(m)!);
}
export function speakerIntent(s:Speaker,p:Player,name:string,role:string,template:string,act='greet'):TalkIntent {
 const c='siteId' in s?undefined:s,m=c?.person?.village,v=c?villagerView(c):undefined;
 const result=templateIntent(name,c?.kind??role,template,m?.opinion??0,m?[m.trait]:[]);result.act=act;
 const cal=calendarNow(),site='siteId' in s&&s.siteId?sites.get(s.siteId):undefined;
 const work=c?BUILDING_NAMES[state.tiles[c.postY*state.WORLD_TILES_X+c.postX] as TileType]??'the village':site?.name??'this settlement';
 const occupation=c?.kind??(role==='trader'?'merchant':role==='captain'?'captain of the watch':('virtual' in s?s.role:'siteId' in s?s.siteWorker??role:role));
 const local=[`You work as ${occupation} at ${work}.`,`The season is ${cal.season}; the weather is ${weatherNow()}.`];
 const social:string[]=[];
 if(v?.family?.length)social.push('Your family: '+v.family.slice(0,4).map(x=>`${x.name} (${x.rel??'kin'})`).join(', '));
 if(v?.sweetheart)social.push('Your sweetheart is '+v.sweetheart.name+'.');
 if(v?.request)social.push('Your request: '+v.request);
 if(v?.friends?.length||v?.rivals?.length)social.push('Your friends: '+(v.friends??[]).map(x=>x.name).join(', ')+'; your rivals: '+(v.rivals??[]).map(x=>x.name).join(', ')+'.');
 const memory=memoryOf(s),mem=(memory?.exchanges??[]).filter(x=>x.hero===p.profileKey).map(x=>`You remember on day ${x.day}: ${x.text}`).slice(-3);
 const events=(memory?.events??[]).map(x=>`You witnessed on day ${x.day}: ${x.text}`);
 const news=c?crierLog().filter(x=>x.clan===(c.clan??0)).slice(-2).map(x=>'Your colony heard: '+x.text.slice(0,150)):[];
 const relevant=act==='rumour'?news:act==='family'?social.filter(x=>/family|sweetheart/.test(x)):act==='ask_help'?social.filter(x=>/request/.test(x)):[];
 result.facts=[template.slice(0,220),...('virtual' in s?s.publicFacts:[]),...relevant,...local,...mem,...events,...social,...news].filter((x,i,a)=>a.indexOf(x)===i).slice(0,8);
 return result;
}
export function rememberEvent(c:Colonist,day:number,text:string){
 if(!c.person)return;const m=cleanTalkMemory(c.person.llmTalk)??{exchanges:[],events:[]};
 m.events=[{day,text:text.slice(0,120)},...m.events].filter((x,i,a)=>a.findIndex(y=>y.day===x.day&&y.text===x.text)===i).slice(0,2);c.person.llmTalk=m;
}
// Opinion reasons are written to the player ("you lent them a hand"); in the villager's own facts they are said to the
// villager ("the hero lent you a hand"), or the model takes the deed for its own.
export const heroDid=(t:string)=>/^you\b/i.test(t)?t.replace(/\b(you|your|them|their|they)\b/gi,w=>({you:'the hero',your:'their',them:'you',their:'your',they:'you'} as Record<string,string>)[w.toLowerCase()]):t;
export function noteOwnEvents(c:Colonist){
 if(!c.person)return;const m=cleanTalkMemory(c.person.llmTalk)??{exchanges:[],events:[]};
 const fresh=(c.person.village?.reasons??[]).filter(x=>Math.abs(x.d)>=4).slice(0,2).map(x=>({day:x.day,text:heroDid(x.text).slice(0,120)}));
 m.events=[...fresh,...m.events].filter((x,i,a)=>a.findIndex(y=>y.day===x.day&&y.text===x.text)===i).sort((a,b)=>b.day-a.day).slice(0,2);c.person.llmTalk=m;
}
