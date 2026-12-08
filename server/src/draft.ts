import type { JournalEntry } from "@colony/shared/adventure";
import { clanById, clanTownCenters } from "./clans.js";
import { gameDay } from "./diplomacy.js";
import { state } from "./state.js";
import type { Player, ResourceKey } from "./types.js";

const PERIOD = 4;
type Edict = readonly [string, ResourceKey, number, ResourceKey, number];
const edicts: readonly Edict[] = [
  ["Open the granary", "gold", 4, "grain", 12], ["Fell winter timber", "grain", 5, "wood", 14],
  ["Hire quarry hands", "grain", 5, "rock", 12], ["Buy spare tools", "gold", 6, "tools", 2],
  ["Sell surplus wool", "wool", 4, "gold", 6], ["Provision the hunt", "wood", 4, "meat", 9],
  ["Buy orchard windfalls", "gold", 3, "fruit", 10], ["Commission coats", "wool", 3, "clothes", 2],
  ["Trade for iron", "rock", 7, "iron", 5], ["Supply the fair", "fruit", 6, "gold", 5],
];
// On by default; SWORN_DAWN_DRAFT=0 switches the dawn council off.
const enabled = () => process.env.SWORN_DAWN_DRAFT !== "0";
const offers = new Map<number, number>();
export function draftDawn() {
  const day = gameDay(), id = state.clan.id;
  if (enabled() && day > 0 && day % PERIOD === 0 && clanTownCenters().length && (!offers.has(id) || (offers.get(id)! < 0 && -offers.get(id)! < day))) offers.set(id, day);
}
function options(clan: number, day: number) {
  const start = (day / PERIOD + clan) % edicts.length;
  return [start,(start+3)%edicts.length,(start+7)%edicts.length];
}
export function draftEntries(p: Player): JournalEntry[] {
  const day = offers.get(p.clan);
  if (!enabled() || day === undefined || day <= 0) return [];
  return [{id:"dawn-draft",title:"Dawn council",status:"available",text:"Your stewards present three proposals.",objective:"Choose one for your clan.",reward:"Goods paid into the Stockpile",choices:options(p.clan,day).map(i=>{
    const [name,cost,n,gain,m]=edicts[i];
    return {id:"edict:"+day+":"+i,label:name+" (pay "+n+" "+cost+", gain "+m+" "+gain+")"};
  })}];
}
export function chooseEdict(p: Player, id: string): boolean {
  if (!id.startsWith("edict:")) return false;
  const day=offers.get(p.clan);
  if (!enabled() || day===undefined || day<=0 || p.dead) return true;
  const i=options(p.clan,day).find(i=>id==="edict:"+day+":"+i);
  if (i===undefined) return true;
  const [,cost,n,gain,m]=edicts[i], stock=clanById(p.clan).stock;
  if(stock[cost]<n) return true;
  offers.set(p.clan,-day); stock[cost]-=n; stock[gain]+=m; return true;
}
export const draftForSave=()=>Array.from(offers.entries());
export function restoreDraft(rows?: [number,number][]) {
  offers.clear(); for(const [clan,day] of rows??[]) if(Number.isInteger(clan)&&clan>=0&&Number.isInteger(day)&&day!==0&&day%PERIOD===0) offers.set(clan,day);
}
