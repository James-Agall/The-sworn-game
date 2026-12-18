// Talk fixes: healer recruits join, a stale speaker list, towns up in arms, being attacked. Run: `npx tsx talk-guard-test.mts`.
const P=await import('@colony/shared/protocol');
const {GAME_DAY_TICKS}=await import('./src/constants.js');
const {buildingHp,colonists,hearths,mobs,parkedMobs,players,raidGroups,respawnQueue,sites,state}=await import('./src/state.js');
const {markTileRegistryStale,setTile}=await import('./src/chunks.js');
const {newPerson,spawnColonistForPost}=await import('./src/colonists.js');
const {spawnGuardian}=await import('./src/worldgen.js');
const V=await import('./src/village.js');
const H=await import('./src/herolife.js');
const CH=await import('./src/conversationHold.js');
const TS=P.TILE_SIZE,W=200,Hh=160,TCX=100,TCY=80;
Object.assign(state,{WORLD_TILES_X:W,WORLD_TILES_Y:Hh,worldWidth:W*TS,worldHeight:Hh*TS});
state.tiles=new Uint8Array(W*Hh);state.biomes=new Uint8Array(W*Hh);state.siteGrounds=new Uint8Array(W*Hh);
state.cellHead=new Int32Array(W*Hh).fill(-1);state.cellNext=new Int32Array(64);state.routeCost=new Float64Array(W*Hh);
state.explored=new Uint8Array(W*Hh);state.pendingExplored=[];state.seasonsOff=true;
for(const m of [colonists,mobs,parkedMobs,players,hearths,buildingHp,raidGroups,sites])m.clear();
markTileRegistryStale();state.townCenters=[{x:TCX,y:TCY,level:1,hp:1000,name:'Ashford'}];setTile(TCY*W+TCX,P.TileType.TownCenter);
state.cycleTick=10*GAME_DAY_TICKS;state.colonyHappiness=70;Object.assign(state.stock,{grain:500,wood:200,gold:500,tools:10});
V.restoreVillage(undefined);V.setVillageRequestRoll(()=>.99);
let sent=[];
const hero={id:'h',profileKey:'probe',clan:0,dead:false,hp:100,x:(TCX+.5)*TS,y:(TCY+3.5)*TS,input:{dx:0,dy:0},socket:{readyState:1,OPEN:1,send:r=>sent.push(JSON.parse(r))}};
players.set(hero.id,hero);
let born=0;
function person(name,dx){const c=spawnColonistForPost(TCX,TCY,'villager');c.person=newPerson('start',-1000+born++);c.person.name=name;c.person.homeX=TCX;c.person.homeY=TCY;c.x=hero.x+dx;c.y=hero.y;V.ensureNamedVillagers();return c;}
const last=()=>sent.filter(m=>m.type==='dialogue').at(-1);
const tickSec=()=>{state.cycleTick=Math.ceil((state.cycleTick+1)/P.TICK_RATE)*P.TICK_RATE;H.updateHeroLife();};


const { sites: allSites } = await import("./src/state.js");
const { hireRecruit } = await import("./src/recruit/hire.js");
let fails = 0;
const result = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

// A healer from the tavern can actually join.
const before = colonists.size;
result(hireRecruit(hero, { id: "x", name: "Sela", cls: "healer", level: 2 } as never) === null && colonists.size === before + 1, "a tavern healer joins and follows");
const { isCommandable } = await import("./src/orders.js");
result([...colonists.values()].every((c) => isCommandable(c) && (c.clan ?? 0) === 0), "and takes orders like anyone in the party");
colonists.clear();

// The one you pick has walked off since the list was drawn up.
const a = person("Edda", TS), b = person("Bram", -TS);
H.handleInteract(hero);
b.x = hero.x + 30 * TS;
const i = last().dialogue.choices.findIndex((c) => c.label.includes("Bram"));
sent = [];
H.handleDialogueChoice(hero, i);
result(sent.some((m) => m.type === "event" && /moved off/.test(m.text)) && !sent.some((m) => m.dialogue?.npc?.name === "Bram"), "picking someone who has walked off says so");
H.closeTalk(hero);
colonists.clear();

// A town up in arms has nothing to say; a blow ends any talk.
const site = { id: "town1", num: 7, faction: "human", awake: true, captured: false, cleared: false, provoked: true, sighted: true, workers: [], garrison: [], keepX: TCX + 20, keepY: TCY + 3, tier: 2, name: "Oakham", shelves: {}, stock: {} };
allSites.set(site.id, site as never);
hero.x = (site.keepX + 1.5) * TS; hero.y = (site.keepY + 0.5) * TS;
sent = [];
H.handleInteract(hero);
result(last().dialogue.choices.length === 1 && !last().dialogue.canType, `up in arms: only farewell (${last().dialogue.choices.map((c) => c.label)})`);
H.closeTalk(hero);
site.provoked = false;
H.handleInteract(hero);
result(last().dialogue.choices.length > 1, "at peace the Elder talks again");
tickSec();
sent = [];
hero.hp = 40;
tickSec();
result(sent.some((m) => m.type === "dialogue" && m.dialogue === null || m.close), "a blow ends the talk");
process.exit(fails ? 1 : 0);
