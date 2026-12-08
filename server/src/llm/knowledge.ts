import type {Colonist,Player} from '../types.js';
import {TileType,TILE_SIZE,bossTitle} from '@colony/shared/protocol';
import {LORE,type LoreAudience} from '@colony/shared/lore';
import type {Persona,TalkMemory} from '@colony/shared/llmTalk';
import {colonists,mobs,sites,state} from '../state.js';
import {calendarNow,weatherNow} from '../calendar.js';
import {crierLog} from '../crier.js';
import {villagerView,bondOf} from '../village.js';
import {BUILDING_NAMES} from '../constants.js';
import {memoryOf,heroDid,type Speaker} from './facts.js';
import {personaOf} from './persona.js';
import {tidingFacts} from '../tidings.js';
// NPC talk v2: everything this speaker could know, scored against the question; the best fit fills a fact budget.
export const FACT_BUDGET_CHARS=3600;// ~900 tokens
interface Fact {text:string;keys:string[];names?:string[];base:number;always?:boolean;lore?:boolean}
export interface Knowledge {name:string;role:string;persona:Persona;facts:string[];selfClaims:string[];heroFacts:string[];recent:{hero:string;you:string}[];askedHero?:string;askedBefore:string[];memory:TalkMemory|undefined}
const STOP=new Set('the a an and or but of to in on at for with from by is are was were be been am do does did have has had you your yours i me my mine we our us it its this that these those what who whom which where when why how there here about any some can could would should will shall not no yes so if then than too very just tell know think like much many more most also ever really please'.split(' '));
export const words=(s:string)=>(s.toLowerCase().match(/[a-z]+(?:['’-][a-z]+)?/g)??[]).map(w=>w.replace(/['’]s$/,'').replace(/(?<=[a-z]{3})s$/,'')).filter(w=>w.length>2&&!STOP.has(w));
const DANGER='danger dangerous afraid fear scared safe safety threat attack attacks raid raids raider bandit bandits outlaw orc orcs goblin goblins monster monsters beast beasts camp camps fort enemy enemies near nearby around war fight wolves'.split(' ');
const NEWS='news lately happening happened recent recently today yesterday rumour rumours gossip heard event events village going'.split(' ');
function compass(dx:number,dy:number){if(Math.hypot(dx,dy)<6)return 'right here';const a=(Math.atan2(-dy,dx)*180/Math.PI+360)%360;return 'to the '+['east','north-east','north','north-west','west','south-west','south','south-east'][Math.round(a/45)%8];}
function distance(tiles:number){return tiles<25?'very close':tiles<60?'a short walk away':tiles<120?'half a day\'s walk away':'far off';}
function audience(s:Speaker,role:string,persona:Persona):Set<LoreAudience>{
 const a=new Set<LoreAudience>(['all']);const r=(role+' '+('kind' in s?s.kind:'')).toLowerCase();
 if(/devout|faithful/.test(persona.faith)||/priest|bishop|monk|nun|clergy|abbot|brother|sister|chaplain/.test(r))a.add('devout');
 if(/knight|guard|archer|soldier|captain|militia|watch|pike|spear|sword|crossbow|cavalry|champion|hero|sworn/.test(r))a.add('soldier');
 if(/priest|bishop|scholar|scribe|mage|steward|reeve|bailiff|herald|merchant|trader|clerk|abbot/.test(r))a.add('learned');
 return a;
}
export function speakerPersona(s:Speaker):Persona{
 if('virtual' in s)return personaOf(s.id);
 if('siteId' in s)return personaOf(s.id);
 return personaOf(s.id,s.person,s.person?.village?.trait==='devout');
}
export function buildKnowledge(s:Speaker,p:Player,name:string,role:string,question:string,extra:string[]=[]):Knowledge{
 const c='siteId' in s?undefined:s as Colonist,v=c?villagerView(c):undefined,persona=speakerPersona(s);
 const facts:Fact[]=[];const add=(text:string,keys:string[],base=0,more:Partial<Fact>={})=>facts.push({text,keys,base,...more});
 const site='siteId' in s&&s.siteId?sites.get(s.siteId):undefined;
 const work=c?BUILDING_NAMES[state.tiles[c.postY*state.WORLD_TILES_X+c.postX] as TileType]??'the village':site?.name??'this settlement';
 const occupation=c?.kind??(role==='trader'?'merchant':role==='captain'?'captain of the watch':('virtual' in s?s.role:'siteId' in s?s.siteWorker??role:role));
 add(`Your name is ${name}. You work as ${occupation} at ${work}.`,['work','job','trade','name','yourself','day'],0,{always:true});
 for(const f of extra)add(f,words(f),0,{always:true});
 if('virtual' in s)for(const f of s.publicFacts)add(f,words(f),0,{always:true});
 const cal=calendarNow();add(`The season is ${cal.season}; the weather is ${weatherNow()}.`,['season','weather','rain','snow','cold','warm','winter','summer','spring','autumn','harvest'],0,{always:true});
 if(v){
  add(`You feel ${v.word} towards the hero (opinion ${v.opinion}). People know you as ${v.trait}.`,['hero','opinion','think','trust'],0,{always:true});
  if(v.mourning)add('You are in mourning for someone who died recently.',['sad','grief','mourning','dead','died','feel'],2);
  if(!v.family?.length)add('You have no family here.',['family','wife','husband','children','child','son','daughter','mother','father','brother','sister','kin','parent'],1);
  if(v.family?.length)add('Your family: '+v.family.slice(0,6).map(x=>`${x.name} is your ${x.rel??'kin'}`).join(', ')+'.',['family','wife','husband','children','child','son','daughter','mother','father','brother','sister','kin','parent'],1,{names:v.family.map(x=>x.name)});
  if(v.sweetheart)add('Your sweetheart is '+v.sweetheart.name+'.',['sweetheart','love','marry','courting','heart'],1,{names:[v.sweetheart.name]});
  if(v.friends?.length)add('Your friends: '+v.friends.map(x=>x.name).join(', ')+'.',['friend','friends','know','close'],1,{names:v.friends.map(x=>x.name)});
  if(v.rivals?.length)add('People you do not get on with: '+v.rivals.map(x=>x.name).join(', ')+'.',['rival','enemy','dislike','hate','quarrel'],0,{names:v.rivals.map(x=>x.name)});
  if(v.request)add('You need help with something. '+v.request,['help','need','favour','task','errand','problem','want'],1);
 }
 // Why they feel as they do: the latest things that moved their opinion (their own memory, not gossip).
 const why=(c?.person?.village?.reasons??[]).filter(x=>!x.text.startsWith('heard')).slice(0,3);
 if(why.length)add('You remember lately: '+why.map(x=>`${heroDid(x.text)} (${x.d>0?'it pleased you':'it upset you'})`).join('; ')+'.',['remember','did','done','hero','help','helped','last','before','promise','think','trust','why'],2);
 // Village directory: named people of the same settlement and the speaker's view of each.
 if(c?.person){
  const fam=new Map((v?.family??[]).map(x=>[x.name,x.rel??'kin'])),friend=new Set((v?.friends??[]).map(x=>x.name)),rival=new Set((v?.rivals??[]).map(x=>x.name));
  let n=0;for(const o of colonists.values()){
   if(o===c||!o.person||o.hp<=0||(o.clan??0)!==(c.clan??0)||n>=80)continue;n++;
   const nm=o.person.name,b=bondOf(c,o.id);
   const rel=fam.has(nm)?'your '+fam.get(nm):v?.sweetheart?.name===nm?'your sweetheart':friend.has(nm)?'a good friend of yours':rival.has(nm)?'you do not get on':b>=10?'you get on well':b<=-10?'you find them hard to like':'you know them to nod to';
   add(`${nm} lives in this village and works as ${o.person.child?'a child, too young to work':o.kind+(BUILDING_NAMES[state.tiles[o.postY*state.WORLD_TILES_X+o.postX] as TileType]?' at '+BUILDING_NAMES[state.tiles[o.postY*state.WORLD_TILES_X+o.postX] as TileType]:'')}; ${rel}.`,['know','neighbour','neighbours','village','who','people','someone','anyone',o.kind],0,{names:[nm]});
  }
 }
 // Danger and current events near the speaker.
 const px=(c?.x??('x' in s?(s as {x:number}).x:p.x))/TILE_SIZE,py=(c?.y??('y' in s?(s as {y:number}).y:p.y))/TILE_SIZE;
 const hostile=[...sites.values()].filter(x=>x.faction!=='human').map(x=>({x,d:Math.hypot((x.x0+x.x1)/2-px,(x.y0+x.y1)/2-py)})).sort((a,b)=>a.d-b.d).slice(0,5);
 for(const {x,d} of hostile){
  const where=`${compass((x.x0+x.x1)/2-px,(x.y0+x.y1)/2-py)}, ${distance(d)}`,kind=x.faction==='bandit'?'bandit':'orc';
  add(x.cleared||x.captured?`${x.name}, once a ${kind} camp ${where}, has been ${x.captured?'taken and rebuilt':'razed'}; it is quiet now.`:`${x.name} is a ${kind} camp ${where}.${d<60?' It worries people here.':''}`,[...DANGER,kind,kind+'s'],d<60&&!x.cleared?2:1,{names:[x.name]});
 }
 const bosses=[...mobs.values()].filter(m=>m.boss&&m.hp>0).map(m=>({m,d:Math.hypot(m.x/TILE_SIZE-px,m.y/TILE_SIZE-py)})).sort((a,b)=>a.d-b.d).slice(0,2);
 for(const {m,d} of bosses)add(`Folk say a ${bossTitle(m.kind,m.boss!)} lurks ${compass(m.x/TILE_SIZE-px,m.y/TILE_SIZE-py)}, ${distance(d)}.`,[...DANGER,'ogre','warlord','ruin','castle','boss','chief','beast'],1);
 // Tidings: what they saw or heard of what has happened (server/src/tidings.ts).
 if(c)for(const f of tidingFacts(c))add(f,[...NEWS,...DANGER,...words(f)],2);
 const memory=memoryOf(s);
 for(const x of memory?.events??[])add(`You witnessed: ${x.text}`,[...NEWS,...words(x.text)],1);
 if(c){
  const news=crierLog().filter(x=>x.clan===(c.clan??0)).slice(-8).reverse();
  news.forEach((x,i)=>add('News in the village: '+x.text.slice(0,160),[...NEWS,...words(x.text),...(/raid|attack|bandit|orc|threat/i.test(x.text)?DANGER:[])],i<2?2:0));
 }
 // Lore this speaker would know.
 const aud=audience(s,role+' '+occupation,persona);
 for(const l of LORE)if(aud.has(l.knownBy))add(l.text,[...l.keywords,...words(l.topic)],0,{names:l.names,lore:true});
 // Score against the question (full weight) and the recent thread (half).
 const hero=p.profileKey,recentEx=(memory?.exchanges??[]).filter(x=>x.hero===hero&&x.question&&x.reply).slice(-4);
 const askedHero=memory?.askBack?.find(x=>x.hero===hero)?.text;
 const q=new Set(words(question)),thread=new Set(words([...recentEx.slice(-1).flatMap(x=>[x.question!,x.reply!]),askedHero??''].join(' ')));
 const nameHit=(n:string)=>n.toLowerCase().split(/[\s']+/).filter(w=>w.length>2&&!STOP.has(w)).some(w=>q.has(w.replace(/s$/,''))||q.has(w));
 const score=(f:Fact)=>{let sc=0;for(const k of f.keys){const w=k.toLowerCase().replace(/(?<=[a-z]{3})s$/,'');if(q.has(w))sc+=1;else if(thread.has(w))sc+=.4;}for(const n of f.names??[])if(nameHit(n))sc+=4;return sc;};
 const scored=facts.filter(f=>!f.always).map(f=>({f,sc:score(f)})).filter(x=>x.sc>0||(!x.f.lore&&x.f.base>0)).sort((a,b)=>(b.sc*3+b.f.base)-(a.sc*3+a.f.base));
 const out:string[]=facts.filter(f=>f.always).map(f=>f.text);let used=out.join(' ').length;
 for(const {f} of scored){if(used+f.text.length>FACT_BUDGET_CHARS)continue;out.push(f.text);used+=f.text.length+1;}
 return {name,role:occupation,persona,facts:out.filter((x,i,a)=>a.indexOf(x)===i),selfClaims:memory?.selfClaims??[],heroFacts:(memory?.heroFacts??[]).filter(x=>x.hero===hero).map(x=>x.text),recent:recentEx.map(x=>({hero:x.question!,you:x.reply!})),...(askedHero?{askedHero}:{}),askedBefore:(memory?.asked??[]).filter(x=>x.hero===hero).map(x=>x.text),memory};
}
