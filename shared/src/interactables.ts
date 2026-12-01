import type {InteriorProp} from './interiors.js';
export type FurnitureAction='equipment'|'supplies'|'light'|'fire'|'rest'|'meal'|'read'|'wardrobe'|'altar'|'clear'|'mine'|'work'|'travel'|'inspect';
// ore: a Mine's mineral node, the ore it holds now (its art); empty there = worked out until it regrows.
export interface FurnitureLive {x:number;y:number;prop:InteriorProp;label:string;prompt:string;action:FurnitureAction;empty?:boolean;off?:boolean;cleared?:boolean;ore?:string}
export const FURNITURE:Partial<Record<InteriorProp,{label:string;action:FurnitureAction;prompt:string}>>={

 grainMill:{label:"Grain mill",action:"work",prompt:"Use workstation"},
 potteryWheel:{label:"Potters wheel",action:"work",prompt:"Use workstation"},
 brinePan:{label:"Brine pan",action:"work",prompt:"Use workstation"},
 cheeseRack:{label:"Cheese rack",action:"work",prompt:"Use workstation"},
 smokingRack:{label:"Smoking rack",action:"work",prompt:"Use workstation"},
 oreStamp:{label:"Ore stamper",action:"work",prompt:"Use workstation"},
 glassFurnace:{label:"Glass furnace",action:"work",prompt:"Use workstation"},
 coinPress:{label:"Coin press",action:"work",prompt:"Use workstation"},
 coalBench:{label:"Charcoal bench",action:"work",prompt:"Use workstation"},
 cellarRack:{label:"Cellar stores",action:"work",prompt:"Use workstation"},
 watchTable:{label:"Patrol desk",action:"work",prompt:"Use workstation"},
 clayTrough:{label:"Clay trough",action:"work",prompt:"Use workstation"},
 weaponRack:{label:'Weapon rack',action:'equipment',prompt:'Browse weapons'},armourStand:{label:'Armour stand',action:'equipment',prompt:'Browse armour'},
 table:{label:'Table',action:'meal',prompt:'Eat provisions'},chair:{label:'Chair',action:'rest',prompt:'Rest here'},pew:{label:'Bench',action:'rest',prompt:'Rest here'},throne:{label:'High seat',action:'rest',prompt:'Sit in the high seat'},
 hearth:{label:'Hearth',action:'fire',prompt:'Tend fire'},lamp:{label:'Lamp',action:'light',prompt:'Tend light'},candelabra:{label:'Candles',action:'light',prompt:'Tend light'},
 shelf:{label:'Books and shelves',action:'read',prompt:'Read and search'},wardrobe:{label:'Wardrobe',action:'wardrobe',prompt:'Open wardrobe'},
 altar:{label:'Altar of the Vigil',action:'altar',prompt:'Read, pray or give alms'},statue:{label:'Wayside memorial',action:'read',prompt:'Read inscription'},banner:{label:'House banner',action:'read',prompt:'Examine heraldry'},
 sacks:{label:'Grain sacks',action:'supplies',prompt:'Check supplies'},hay:{label:'Hay store',action:'supplies',prompt:'Check supplies'},barrel:{label:'Barrel',action:'supplies',prompt:'Check supplies'},crates:{label:'Supply crates',action:'supplies',prompt:'Check supplies'},
 campTent:{label:'Tent',action:'supplies',prompt:'Search bedding'},fallenSkeleton:{label:'Mortal remains',action:'supplies',prompt:'Search carefully'},skullBones:{label:'Scattered bones',action:'supplies',prompt:'Examine remains'},sarcophagus:{label:'Stone burial coffer',action:'supplies',prompt:'Examine coffer'},
 cobweb:{label:'Thick cobweb',action:'clear',prompt:'Clear web'},overgrowth:{label:'Tangled growth',action:'clear',prompt:'Cut growth'},ruinRubble:{label:'Loose rubble',action:'clear',prompt:'Clear rubble'},
 mineralNode:{label:'Mineral outcrop',action:'mine',prompt:'Mine outcrop'},rockBlock:{label:'Rock outcrop',action:'mine',prompt:'Chip stone'},stalagmite:{label:'Stalagmite',action:'mine',prompt:'Chip stone'},
 anvil:{label:'Anvil',action:'work',prompt:'Craft here'},forge:{label:'Forge',action:'work',prompt:'Craft here'},oven:{label:'Oven',action:'work',prompt:'Bake here'},workbench:{label:'Workbench',action:'work',prompt:'Craft here'},counter:{label:'Counter',action:'work',prompt:'Use counter'},stall:{label:'Market stall',action:'work',prompt:'Browse stall'},oreFace:{label:'Ore face',action:'work',prompt:'Mine ore face'},
 stairsUp:{label:'Stairs up',action:'travel',prompt:'Use stairs'},stairsDown:{label:'Stairs down',action:'travel',prompt:'Use stairs'},mineShaft:{label:'Mine shaft',action:'travel',prompt:'Use shaft'},
 timberProp:{label:'Roof support',action:'inspect',prompt:'Inspect support'},ruinColumn:{label:'Ancient column',action:'read',prompt:'Read worn marks'},rug:{label:'Woven rug',action:'inspect',prompt:'Examine weaving'},banditTower:{label:'Watch platform',action:'inspect',prompt:'Inspect lookout'},
};
export const WORLD_LORE=[
 {id:'vigil',title:'The watch that does not end',text:'The Church of the Vigil keeps the boundary against the Abyss. At Aurentia, far across the sea, the First Wound has never fully closed. The Crusade holds that breach; the tithe supplies the people who hold it.'},
 {id:'wren',title:'Saint Wren and the threshold',text:'Saint Wren is remembered as a plain woman holding the line when others could not. Her traveling clothes and raised hand appear on doorways and boundary stones. A ward is a duty kept, not a stone left standing.'},
 {id:'orders',title:'Two kinds of service',text:'The Sworn fight under vows to the Church. The Wardens investigate heresy, concealed bargains and unexplained incursions. A lord may command soldiers; a claim of heresy brings a different authority into his hall.'},
 {id:'wards',title:'The circuit clergy',text:'Outlying hamlets seldom have resident clergy. Priests travel a circuit to renew their boundary stones. Too few hands and too many stones leave dangerous gaps. Folk call the thing that slips through a neglected threshold Half-Latch.'},
 {id:'ashwick',title:'A road account of Ashwick',text:'Ashwick is a kingdom of farms, minor keeps and obligations. The northern Greyfen Marches face Vessern. The Fellmarch carries sheep and thinly served wards; the Saltway Coast ships supplies to the distant Hallowlands.'},
 {id:'mercy',title:'The empty hands of Mecuma',text:'Mecuma remains beside the grieving; she takes nothing from them. The Widow’s Watch gathers a season’s dead into one remembrance, including those whose own funeral was hurried or missed. Grief deserves company, not an easy promise to undo it.'},
 {id:'houses',title:'Houses and promises',text:'Harrow bears a grey tower on green: We Hold. Vane bears a silver heron on blue-violet: By Grace We Rise. Merrick bears a running fox on gold: First to the Field. Such signs mark allegiance, land and debts as often as glory.'},
 {id:'bargains',title:'A warning in a confiscated account',text:'Not every unnatural fortune looks like sorcery. A lost night’s sleep, a ruined harvest elsewhere, an obligation that never closes: a bargain can hide its price inside another household’s misfortune. Wardens keep accounts because the cost often appears long after the benefit.'},
] as const;
