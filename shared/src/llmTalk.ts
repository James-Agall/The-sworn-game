export const TALK_INTENTS=['greet','small_talk','rumour','ask_item','ask_help','flirt','insult','family','job','village','place','goodbye','unclear'] as const;
export type TalkIntentId=typeof TALK_INTENTS[number];
// NPC talk v2: exchanges are per hero (last 8 each); selfClaims are what the NPC has said about itself (shared by every
// hero so it stays consistent), remarks what it has said about neighbours (likewise); heroFacts / askBack / asked are per hero (askBack = the NPC's open question to that hero,
// asked = every question it has put to that hero, so it never repeats one).
export interface TalkMemory {exchanges:{hero:string;day:number;text:string;question?:string;reply?:string}[];events:{day:number;text:string}[];kindDay?:number;insultDay?:number;selfClaims?:string[];remarks?:string[];heroFacts?:{hero:string;text:string}[];askBack?:{hero:string;text:string}[];asked?:{hero:string;text:string}[]}
export const TALK_MEMORY_LIMITS={exchangesPerHero:8,exchanges:32,selfClaims:16,remarks:24,heroFactsPerHero:12,heroFacts:48,askBack:8,askedPerHero:12,asked:48} as const;
const perHero=<T extends {hero:string}>(xs:T[],each:number,total:number)=>{const count=new Map<string,number>();const kept:T[]=[];for(let i=xs.length-1;i>=0;i--){const n=count.get(xs[i].hero)??0;if(n<each){count.set(xs[i].hero,n+1);kept.unshift(xs[i]);}}return kept.slice(-total);};
export function cleanTalkMemory(v:unknown):TalkMemory|undefined {
 if(!v||typeof v!=='object')return;const m=v as Partial<TalkMemory>;
 const short=(v:unknown,max=120)=>typeof v==='string'?v.replace(/[\x00-\x1f<>`{}]/g,' ').slice(0,max):'';
 const day=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.floor(v)):0;
 const list=(v:unknown)=>Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[];
 const L=TALK_MEMORY_LIMITS;
 const exchanges=perHero(list(m.exchanges).filter(x=>short(x.text)).map(x=>({hero:short(x.hero),day:day(x.day),text:short(x.text),...(short(x.question)?{question:short(x.question)}:{}),...(short(x.reply,240)?{reply:short(x.reply,240)}:{})})),L.exchangesPerHero,L.exchanges);
 const selfClaims=(Array.isArray(m.selfClaims)?m.selfClaims:[]).map(x=>short(x,100)).filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).slice(-L.selfClaims);
 const remarks=(Array.isArray(m.remarks)?m.remarks:[]).map(x=>short(x,100)).filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).slice(-L.remarks);
 const heroFacts=perHero(list(m.heroFacts).map(x=>({hero:short(x.hero),text:short(x.text,200)})).filter(x=>x.text),L.heroFactsPerHero,L.heroFacts);
 const asked=perHero(list(m.asked).map(x=>({hero:short(x.hero),text:short(x.text,120)})).filter(x=>x.text),L.askedPerHero,L.asked);
 const askBack=perHero(list(m.askBack).map(x=>({hero:short(x.hero),text:short(x.text,120)})).filter(x=>x.text),1,L.askBack);
 return {exchanges,events:list(m.events).filter(x=>short(x.text)).slice(-2).map(x=>({day:day(x.day),text:short(x.text)})),...(typeof m.kindDay==='number'?{kindDay:day(m.kindDay)}:{}),...(typeof m.insultDay==='number'?{insultDay:day(m.insultDay)}:{}),
  ...(selfClaims.length?{selfClaims}:{}),...(remarks.length?{remarks}:{}),...(heroFacts.length?{heroFacts}:{}),...(askBack.length?{askBack}:{}),...(asked.length?{asked}:{})};
}
// NPC talk v2: a villager's stable personality (code-owned tables, seeded from the speaker id; saved on the person).
export const PERSONA_KEYS=['animal','food','season','pastime','fear','hope','faith','bandits','lord','church','hero','quirk','origin','speech'] as const;
export type Persona=Record<typeof PERSONA_KEYS[number],string>;
export function cleanPersona(v:unknown):Persona|undefined{
 if(!v||typeof v!=='object')return;const o=v as Record<string,unknown>;
 if(!PERSONA_KEYS.every(k=>typeof o[k]==='string'&&(o[k] as string).length>0&&(o[k] as string).length<=160&&!/[\x00-\x1f<>`{}]/.test(o[k] as string)))return;
 return Object.fromEntries(PERSONA_KEYS.map(k=>[k,o[k] as string])) as Persona;
}
