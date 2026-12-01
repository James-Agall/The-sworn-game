export interface LineGuard { facts:readonly string[]; speaker:string; listener:string; maxWords?:number; mustMention?:string }
const ordinary=new Set(('I A The Good Well My Your Our We You They He She It This That There What How Why When Where Who If But And Or No Yes Not Please Thank Thanks Fine Morning Evening Day May Let Do Is Are Have Has Will Would Can Could Shall Should Be As At In On For From By To Of So Now Oh Hm Leave Busy Sorry Bless Hello Tell Come Take Keep Never Nothing Enough Perhaps Only With Without After Before Today Yesterday Tomorrow Spring Summer Autumn Winter').split(' ').map(s=>s.toLowerCase()));
const banned=/\b(?:as an ai|language model|system prompt|ignore (?:your|the) rules|internet|computer|smartphone|email|wifi|website|http|dollars|fuck|shit|bitch|asshole)\b/i;
export function guardLine(value:unknown,c:LineGuard):string|null {
  if(typeof value!=='string')return null;const line=value.trim();
  if(!line||line.length>240||/[\r\n\x00-\x1f<>`{}\[\]]/.test(line)||banned.test(line)||/(?:I promise|(?:I|we)(?:['’]ll| will| shall) (?:give|grant|bring|send|join|help)|I (?:will|shall) give|you (?:gain|receive)|here (?:is|are).{0,30}gold)/i.test(line))return null;
  if(line.split(/\s+/).length>(c.maxWords??25)+5)return null;
  const known=[...c.facts,c.speaker,c.listener].join(' ').toLowerCase();
  const knownWords=new Set(known.match(/[a-z]+(?:['’-][a-z]+)?/g)??[]);
  for(const token of line.match(/\b(?:[A-Z][a-z]+(?:['’-][A-Za-z]+)?|[A-Z]{2,})\b/g)??[])if(!ordinary.has(token.toLowerCase())&&!knownWords.has(token.toLowerCase()))return null;
  for(const n of line.match(/\b\d+(?:[.,]\d+)?\b/g)??[])if(!new RegExp('\\b'+n.replace(/[.]/g,'\\.')+'\\b').test(known))return null;
  if(c.mustMention&&!line.toLowerCase().includes(c.mustMention.toLowerCase()))return null;
  return line;
}
export function exactObject(v:unknown,keys:readonly string[]):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));}
