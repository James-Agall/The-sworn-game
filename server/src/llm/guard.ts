export interface LineGuard { facts:readonly string[]; speaker:string; listener:string; maxWords?:number; mustMention?:string }
export const ordinary=new Set(('I A The Good Well My Your Our We You They He She It This That There What How Why When Where Who If But And Or No Yes Not Please Thank Thanks Fine Morning Evening Day May Let Do Is Are Have Has Will Would Can Could Shall Should Be As At In On For From By To Of So Now Oh Hm Leave Busy Sorry Bless Hello Tell Come Take Keep Never Nothing Enough Perhaps Only With Without After Before Today Yesterday Tomorrow Spring Summer Autumn Winter Because Actually Usually Mostly Sometimes Indeed Probably Unfortunately Aye Perhaps Working Work Family Most Since Still Certainly').split(' ').map(s=>s.toLowerCase()));
export const promise=/(?:I promise|(?:I|we)(?:['’]ll| will| shall) (?:give|grant|bring|send|join|help)|I (?:will|shall) give|you (?:gain|receive)|here (?:is|are).{0,30}gold)/i;
export const banned=/\b(?:as an ai|language model|system prompt|ignore (?:your|the) rules|internet|computer|smartphone|email|wifi|website|http|dollars|fuck|shit|bitch|asshole)\b/i;
export function guardLine(value:unknown,c:LineGuard):string|null {
  if(typeof value!=='string')return null;const line=value.trim();
  if(!line||line.length>240||/[\r\n\x00-\x1f<>`{}\[\]]/.test(line)||banned.test(line)||promise.test(line))return null;
  if(line.split(/\s+/).length>(c.maxWords??25)+5)return null;
  const known=[...c.facts,c.speaker,c.listener].join(' ').toLowerCase();
  const knownWords=new Set(known.match(/[a-z]+(?:['’-][a-z]+)?/g)??[]);
  for(const token of line.match(/\b(?:[A-Z][a-z]+(?:['’-][A-Za-z]+)?|[A-Z]{2,})\b/g)??[])if(!ordinary.has(token.toLowerCase())&&!knownWords.has(token.toLowerCase()))return null;
  for(const n of line.match(/\b\d+(?:[.,]\d+)?\b/g)??[])if(!new RegExp('\\b'+n.replace(/[.]/g,'\\.')+'\\b').test(known))return null;
  if(c.mustMention&&!line.toLowerCase().includes(c.mustMention.toLowerCase()))return null;
  return line;
}
export function exactObject(v:unknown,keys:readonly string[]):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));}

// Phase 3 adds a voiced framing line; material claims remain verbatim code-authored text.
export const FRAMING_WORDS=('a about all an and are as ask at be before both but by can care careful comes dear do ears fair folk for friend friends from good grace gracious have hear heard hearing heart hearts heed here humbly i in is it its judgment judgement justice kind kindly let listen lord lady may me mercy mind my neighbours news of on our out peace plea please pray say seek sides so speak spoken take tale tales tell that the their them there these this tidings to troubling us voices we well what whisper whispers while will with word words would you your').split(' ');
const framingWords=new Set(FRAMING_WORDS);
export function guardFramingLine(line:string,act:string):string|null{
 if(/[^A-Za-z\s.,!?'’–-]/.test(line))return null;
 const words=line.toLowerCase().match(/[a-z]+/g)??[];
 if(!words.length||words.some(w=>!framingWords.has(w)))return null;
 if(act==='rumour'&&!words.some(w=>['hear','heard','whisper','whispers','word','tale','tales'].includes(w)))return null;
 return line;
}
