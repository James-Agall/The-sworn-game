import {HERO_LOOKS,HORSE_COATS,DEFAULT_HERO_APPEARANCE,heroVisualFromEquipment,type HeroAppearance,type HeroProfileSnapshot,type HeroVisual} from '@colony/shared/protocol';
import {heroFrame,loadHeroArt} from './heroRenderer';
export const LOOK_LABELS=['Wanderer','Ranger','Vanguard','Mystic','Wayfarer','Herbalist'];
const canvas=(w=128,h=128)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
export const loadHeroAppearanceArt=()=>loadHeroArt();
// Compatibility previews use the same complete sprite frames as gameplay.
export function heroArt(v:HeroVisual,mounted=false,frame=0,action=false){return heroFrame(v,{state:action?'attack':'walk',phase:(frame%4)/4},mounted);}

export function renderAppearancePanel(root: HTMLElement, prof: HeroProfileSnapshot, mounted: boolean, send: (appearance: HeroAppearance) => void, dismount: () => void) {
  root.replaceChildren();
  const a=prof.appearance ?? DEFAULT_HERO_APPEARANCE;
  const head=document.createElement("div"); head.className="appearance-heading"; head.innerHTML='<div><span class="eyebrow">YOUR HERO</span><h3>Character & mount</h3></div>';
  const status=document.createElement("span"); status.className="mount-status"; status.textContent=mounted?"Mounted":"On foot"; head.append(status); root.append(head);
  const previews=document.createElement("div"); previews.className="hero-previews";
  for(const riding of [false,true]) { const art=heroArt(heroVisualFromEquipment(prof.equipment,a),riding); const figure=document.createElement("figure"); if(art){const c=canvas(art.canvas.width,art.canvas.height);c.getContext("2d")!.drawImage(art.canvas,0,0);figure.append(c);} const cap=document.createElement("figcaption"); cap.textContent=riding?"Mounted appearance":"On-foot appearance";figure.append(cap);previews.append(figure); }
  root.append(previews);
  const label=document.createElement("label"); label.className="horse-picker"; label.textContent="Horse coat";const select=document.createElement("select");select.setAttribute("aria-label","Horse coat");for(const h of HORSE_COATS){const o=document.createElement("option");o.value=h;o.textContent=h[0].toUpperCase()+h.slice(1);select.append(o);}select.value=a.horse;select.onchange=()=>send({...a,horse:select.value as HeroAppearance["horse"]}); label.append(select);root.append(label);
  const note=document.createElement("p");note.className="appearance-note";note.textContent="Armour and weapons follow your equipped gear. Approach an adult horse and press E to ride. X dismounts. Coat choices are cosmetic.";root.append(note);
  if(mounted){const b=document.createElement("button");b.textContent="Dismount · X";b.onclick=dismount;root.append(b);}
}

export function gearIconUrl(item: { slot: string; kind?: string; tier: number | "relic" }): string | undefined {
  const tier = item.tier === "relic" ? 3 : Math.max(1, Math.min(3, item.tier));
  if(item.slot==='trinket')return '/sprites/icons/gear/trinket.png';
  if(item.slot==='kit')return '/sprites/icons/gear/repair_kit.png';
  if(item.slot==='weapon'&&['sword','axe','spear','pike','club','mace','bow','staff'].includes(item.kind??''))return item.tier==='relic'?`/hero-sprites/icons/${item.kind}.png`:`/sprites/icons/gear/${item.kind}_t${Math.max(1,Math.min(4,item.tier))}.png`;
  const base="/sprites/autumn/frames/equipment-relic-icons/";
  let row=item.tier === "relic" ? "relic" : `tier${item.tier}`;
  let col: number | undefined;
  if(item.slot === "weapon") {
    if(item.kind === "bow" || item.kind === "staff") { row="relic"; col=item.kind === "bow" ? 7 : 8; }
    else col=item.tier === "relic" ? item.kind === "spear" ? 6 : 5 : item.kind === "spear" ? 9 : item.kind === "club" || item.kind === "mace" ? 8 : 7;
  } else col=({head:1,chest:2,legs:3,offhand:4} as Record<string,number>)[item.slot];
  return col ? `${base}${row}-${String(col).padStart(2,"0")}.png` : undefined;
}
