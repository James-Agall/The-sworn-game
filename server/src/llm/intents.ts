import type {TalkIntentId} from '@colony/shared/llmTalk';
// NPC talk v2: typed-talk intent decided in code, before any model call. Only clear-cut effect intents are caught here
// (they keep their code-owned paths); everything else is a conversational reply streamed from the model.
const has=(re:RegExp,s:string)=>re.test(s);
const GOODBYE=/^(?:(?:well|right|alright|ok(?:ay)?|then|now)[,\s]+)?(?:good\s*-?\s*bye|bye(?:\s*bye)?|farewell|fare\s+(?:you\s+)?well|see\s+you(?:\s+(?:later|soon|around|again))?|until\s+(?:next\s+time|we\s+meet\s+again|later)|i\s+(?:must|should|have\s+to|need\s+to)\s+(?:go|leave|be\s+going|be\s+off)|i(?:'|’)?ll\s+be\s+(?:going|off|on\s+my\s+way)|i\s+take\s+my\s+leave|good\s+night|later)(?:[,\s]+(?:then|now|for\s+now|friend|my\s+friend|all|everyone|thanks|thank\s+you|and\s+thanks|and\s+thank\s+you|[a-z]+))?[\s.!]*$/i;
const INSULT_WORD=/\b(?:fool|idiot|stupid|moron|dolt|dullard|halfwit|half-wit|imbecile|cretin|oaf|coward|worthless|scum|bastard|wretch|swine|knave|vermin|filth|shut\s+up|get\s+lost|pathetic|hate\s+you|ugly)\b/i;
// A plain threat against them is taken like an insult.
const THREAT=/\b(?:i(?:'|’)?ll|i\s+will|i(?:'|’)?m\s+going\s+to)\s+(?:kill|hurt|beat|hang|whip|gut|stab|strangle|break)\s+(?:you|your)\b|\byou(?:(?:'|’)?ll|\s+will)\s+(?:regret|pay\s+for)\s+(?:this|that|it)\b|\bor\s+else[.!]*$|^watch\s+your\s+back\b/i;
const AT_THEM=/\b(?:you|you're|you’re|your|yours|thee|thou|thy|ye)\b/i;
const ITEM=/\b(?:sword|swords|axe|bow|arrows?|armou?r|shield|helm(?:et)?|spear|dagger|knife|weapon|weapons|gold|coins?|money|silver|food|bread|ale|meat|horse|cloak|boots|gear|supplies|wood|stone|iron|tools?|pick|items?|things?|goods)\b/i;
const ASK_ITEM=/\b(?:give|hand|lend|spare|gift|pass|throw|toss)\s+(?:me|us|it\s+to\s+me)\b|\b(?:can|could|may|might)\s+(?:i|we)\s+(?:have|borrow|take|get)\b|\bi\s+(?:want|need|demand)\s+(?:your|some|a|an|the)\b|\bhand\s+over\b/i;
const FLIRT=/\b(?:marry\s+me|will\s+you\s+marry|kiss\s+(?:me|you)|(?:i|i've)\s+(?:love|fancy|adore)\s+you|be\s+my\s+(?:wife|husband|sweetheart|love|bride)|court(?:ing)?\s+you|(?:you(?:'re|’re|\s+are)|you\s+look)\s+(?:so\s+|very\s+|truly\s+)?(?:beautiful|pretty|handsome|lovely|gorgeous|fair)|walk\s+out\s+with\s+me|your\s+(?:eyes|smile|lips)\s+(?:are|is))\b/i;
const ASK_HELP=/\b(?:help\s+me|help\s+us|join\s+(?:me|us)|fight\s+(?:with|beside|alongside|for)\s+(?:me|us)|come\s+with\s+(?:me|us)|i\s+need\s+your\s+help|(?:can|could|will|would)\s+you\s+help|lend\s+(?:me|us)\s+(?:a\s+hand|your\s+(?:spear|sword|arm|aid))|do\s+(?:me|us)\s+a\s+favou?r|i\s+need\s+a\s+favou?r)\b/i;
export function effectIntent(text:string):TalkIntentId|null{
 const s=text.trim();
 if(has(GOODBYE,s))return 'goodbye';
 if(has(FLIRT,s))return 'flirt';
 if((has(INSULT_WORD,s)&&has(AT_THEM,s)||has(THREAT,s))&&!/\?\s*$/.test(s))return 'insult';
 if(has(ASK_ITEM,s)&&has(ITEM,s))return 'ask_item';
 if(has(ASK_HELP,s))return 'ask_help';
 return null;
}
// The topic of a conversational message: the native fallback answer and the remembered act.
export function topicIntent(text:string):TalkIntentId{
 const s=text.toLowerCase();
 if(/^(?:hi|hello|hey|hail|greetings|good\s+(?:morning|day|evening|afternoon)|well\s+met)\b/.test(s)&&s.split(/\s+/).length<=6)return 'greet';
 if(/\b(?:family|wife|husband|children|child|son|daughter|mother|father|brother|sister|kin|sweetheart|parents?)\b/.test(s))return 'family';
 if(/\b(?:work|job|trade|craft|duties|do\s+all\s+day|for\s+a\s+living)\b/.test(s))return 'job';
 if(/\b(?:news|happening|happened|rumou?rs?|gossip|heard|lately|recently)\b/.test(s))return 'rumour';
 if(/\b(?:where|which\s+way|direction|road|far|north|south|east|west)\b/.test(s))return 'place';
 if(/\b(?:village|town|neighbou?rs?|folk\s+here|people\s+here)\b/.test(s))return 'village';
 return 'small_talk';
}
