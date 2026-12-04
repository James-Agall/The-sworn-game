import type {Persona} from '@colony/shared/llmTalk';
import {cleanPersona} from '@colony/shared/llmTalk';
// NPC talk v2: a villager's stable personality. Code-owned tables (medieval, low fantasy, fit the lore book); the pick
// is seeded from the speaker id, so a lost or missing persona is recreated identically. No proper nouns except the
// saints and places of LORE (shared/src/lore.ts), which are supplied with it.
const T={
 animal:['the heron by the reeds','a good sheepdog','the barn owl','old plough oxen','the red fox, thief though it is','goats, for their stubbornness','the wren, small and bold','a well-kept mule','the badger','cats that keep the grain store clean','the hare in a spring field','the horses of the watch'],
 food:['fresh bread with salt butter','pease pottage with bacon','honey cakes on a feast day','smoked eel','a hard cheese and an apple','mutton stew in winter','blackberries straight off the bush','oatcakes by the fire','roast pork crackling','plain barley broth, done right','pickled herring','warm ale with nutmeg'],
 season:['spring, when the mud dries','high summer','autumn and the harvest home','winter, for the long evenings','late spring with the lambing','the first frosts of autumn'],
 pastime:['whittling small animals','singing in the alehouse','fishing at dawn','dice, when the priest is not looking','telling stories to the children','mending things that others throw away','walking the fields at dusk','gathering herbs','wrestling at the fairs','keeping bees','watching the stars','playing a reed pipe badly'],
 fear:['fire in the thatch at night','wolves coming out of the woods in a hard winter','bandits on the road','a lapsed ward stone and what slips through','sickness in the cattle','dying with no one to say the Verse','deep water','a bad harvest and a hungry winter','being called up for the levy','the dark under the trees','losing my family to a raid','growing old and useless'],
 hope:['to see my children grow up safe','a bit of land of my own','to see the Saltway Coast and the sea once','a quiet winter with a full store','to be remembered kindly','to learn my letters','a sound roof before the rains','to marry for love','a pilgrimage to Saint Wren\'s Abbey','peace on the roads','to master my trade','a warm hearth and good company'],
 faith:['devout, prays morning and night','faithful in the ordinary way','lukewarm, goes to the chapel on feast days','doubting, though never aloud near a priest','superstitious more than pious','quietly devout, trusts the saints more than the priests'],
 bandits:['afraid of them and not ashamed to say it','angry; they take from people who have little','thinks most were hungry men once','wants them hanged, every one','keeps a cudgel by the door for them','thinks the lord should do more about them'],
 lord:['loyal to the lord of this land','grumbles about the dues but pays','thinks lords are all the same','grateful for the lord\'s protection','wary of anyone who rides a horse and gives orders','respects a lord who works beside his people'],
 church:['loves the Church and its saints','respects the priests but not the tithe','thinks the tithe feeds the Crusade, as it should','trusts the little watchers more than the abbots','fears the Wardens','grateful for the circuit priest who renews the ward stone'],
 hero:['curious about the hero and their travels','slow to trust newcomers, the hero included','hopes the hero will keep the village safe','a little in awe of the hero','thinks heroes bring trouble with them','judges the hero by deeds, not words'],
 quirk:['hums while working','always knocks twice on a door','counts things under the breath','talks to animals','squints at strangers','fiddles with a carved charm','laughs too loudly','never sits with back to a door','repeats proverbs','always seems a little hungry','gives everyone nicknames','sighs before answering'],
 origin:['born in this village and never left','came from a farm in the Fellmarch hills','grew up on the Saltway Coast among fishing boats','a soldier\'s child raised near the Greyfen Marches','an orphan taken in by a kind family','came here after a bad harvest emptied the old home','from a mill family down river','a pedlar\'s child who wandered with the carts','raised in a lord\'s kitchens','from a charcoal burners\' camp in the woods'],
 speech:['plain and blunt, few words','warm and chatty, wanders off topic','dry and wry','nervous, apologises a lot','proud, a little boastful','gentle and slow','gruff but kind underneath','quick and gossipy','solemn, speaks like a sermon','cheerful, jokes often'],
} satisfies Record<keyof Persona,string[]>;
function hash(s:string){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function rng(seed:number){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
export function makePersona(id:string,devout=false):Persona{
 const r=rng(hash('persona:'+id)),pick=(xs:readonly string[])=>xs[Math.floor(r()*xs.length)];
 const p=Object.fromEntries((Object.keys(T) as (keyof Persona)[]).map(k=>[k,pick(T[k])])) as Persona;
 if(devout)p.faith=T.faith[0];
 return p;
}
// Colonists keep theirs on the person (saved); mobs / virtual speakers derive theirs from the id every time.
export function personaOf(id:string,holder?:{persona?:Persona},devout=false):Persona{
 const saved=cleanPersona(holder?.persona);if(saved)return saved;
 const p=makePersona(id,devout);if(holder)holder.persona=p;return p;
}
export const PERSONA_WORDS=Object.values(T).flat().join(' ');
