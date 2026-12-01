export const TALK_INTENTS=['greet','small_talk','rumour','ask_item','ask_help','flirt','insult','family','job','village','place','goodbye','unclear'] as const;
export type TalkIntentId=typeof TALK_INTENTS[number];
export interface TalkMemory {exchanges:{hero:string;day:number;text:string;question?:string;reply?:string}[];events:{day:number;text:string}[];kindDay?:number;insultDay?:number}
export function cleanTalkMemory(v:unknown):TalkMemory|undefined {
 if(!v||typeof v!=='object')return;const m=v as Partial<TalkMemory>;
 const short=(v:unknown,max=120)=>typeof v==='string'?v.replace(/[\x00-\x1f<>`{}]/g,' ').slice(0,max):'';
 const day=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.floor(v)):0;
 return {exchanges:(Array.isArray(m.exchanges)?m.exchanges:[]).filter(x=>x&&typeof x==='object'&&short(x.text)).slice(-3).map(x=>({hero:short(x.hero),day:day(x.day),text:short(x.text),...(short(x.question)?{question:short(x.question)}:{}),...(short(x.reply,240)?{reply:short(x.reply,240)}:{})})),events:(Array.isArray(m.events)?m.events:[]).filter(x=>x&&typeof x==='object'&&short(x.text)).slice(-2).map(x=>({day:day(x.day),text:short(x.text)})),...(typeof m.kindDay==='number'?{kindDay:day(m.kindDay)}:{}),...(typeof m.insultDay==='number'?{insultDay:day(m.insultDay)}:{})};
}
