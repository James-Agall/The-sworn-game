// Q1.1: unique villager names. 200 villagers, children, an Elder's kin and an old save; "Speak to" never repeats a name.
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
const N=await import('@colony/shared/personNames');
const {migrateSave}=await import('./src/saveMigrations.js');
const {spawnVillager}=await import('./src/colonists.js');
let fails=0;
const last=()=>sent.filter(m=>m.type==='dialogue').at(-1);
const result=(ok,msg)=>{if(!ok)fails++;console.log(`${ok?'PASS':'FAIL'} ${msg}`);};
const tc=state.townCenters[0];

// 200 villagers on one map: every full name differs, and each is "First Family".
for(let i=0;i<200;i++)spawnVillager(tc,newPerson('immigrant'));
const names=[...colonists.values()].map(c=>c.person.name);
result(new Set(names).size===200,`200 villagers, ${new Set(names).size} distinct full names`);
result(names.every(n=>/^[A-Z][a-z]+ [A-Z][a-z]+$/.test(n)),'every name is a first and a family name');

// A child takes the parent's family name and still gets a name of its own.
const kid=newPerson('born',state.cycleTick,'Thatcher');
result(N.familyNameOf(kid.name)==='Thatcher'&&!names.includes(kid.name),`child named ${kid.name}`);
// Even when every first name is taken with that family name, the child's name is unique.
const full=new Set(N.FIRST_NAMES.map(f=>`${f} Thatcher`));
const crowded=N.uniqueName(full,Math.random,'Thatcher');
result(!full.has(crowded),`a crowded family still gives a unique name (${crowded})`);
// An Elder's kin keeps the first name it is known by.
const kin=newPerson('immigrant',undefined,undefined,'Edda');
result(kin.name.startsWith('Edda ')&&!names.includes(kin.name),`kin keeps its first name (${kin.name})`);

// Other settlements' people: a stable full name per id.
result(N.fullNameFor('town1:v3')===N.fullNameFor('town1:v3')&&/ /.test(N.fullNameFor('m9')),'site people have stable full names');

// "Speak to": two people of one name standing equally near are told apart.
colonists.clear();
const twin=(dx)=>{const c=spawnColonistForPost(TCX,TCY,'villager');c.person=newPerson('start',-1000+born++);c.person.name='Edda Thatcher';c.x=hero.x+dx;c.y=hero.y;return c;};
twin(TS);twin(-TS);


V.ensureNamedVillagers();sent=[];H.handleInteract(hero);
const labels=(last()?.dialogue?.choices??[]).map(c=>c.label).filter(l=>l.startsWith('Speak to'));
result(labels.length>=2&&new Set(labels).size===labels.length,`chooser labels distinct: ${labels.join(' | ')}`);
H.closeTalk(hero);
result(new Set(N.distinctLabels([{name:'Edda Thatcher'},{name:'Edda Thatcher',role:'of Oakham'},{name:'Edda Thatcher',role:'of Oakham'}])).size===3,'distinctLabels never repeats');
sites.clear();colonists.clear();

// Old save (version 1): duplicates and one-word names get family names on load; first names kept; nothing repeats.
const old={version:1,state:{colonists:[
  {id:'a',heroName:undefined,person:{name:'Edda',born:1}},{id:'b',person:{name:'Edda',born:2}},{id:'c',person:{name:'Bram',born:3}},
  {id:'d',person:{name:'Bram Miller',born:4}},{id:'e',person:{name:'Bram Miller',born:5}},{id:'f',kind:'knight'}]}};
result(migrateSave(old,2)===null&&old.version===2,'a version-1 save upgrades to version 2');
const after=old.state.colonists.filter(c=>c.person).map(c=>c.person.name);
result(new Set(after).size===after.length&&after.every(n=>/ /.test(n)),`old names now unique: ${after.join(', ')}`);
result(after[0].startsWith('Edda ')&&after[1].startsWith('Edda ')&&after[2].startsWith('Bram ')&&after[3]==='Bram Miller','first names kept; the elder Bram Miller keeps his name');

// Q1.1 review: the upgrade is the same on every load, a name taken by a hero (heroName or the hero's own) counts as
// taken, and a hero married or betrothed to a renamed person has the new name.
const v1=()=>({version:1,state:{colonists:[
  {id:'k1',person:{name:'Ada',born:1}},{id:'k2',person:{name:'Ada',born:2}},{id:'k3',person:{name:'Ada Fletcher',born:3}},
  {id:'k4',heroName:'Ada Fletcher',kind:'knight'},{id:'k5',person:{name:'Hal Cooper',born:5}},{id:'k6',person:{name:'Cora',born:6}}],
  heroProfiles:[{key:'x',life:{family:{selfId:'hero-x-1',gen:1,name:'Hal Cooper',spouse:'k1',spouseName:'Ada',betrothed:{key:'c:k6',name:'Cora'}}}}]}});
const m1=v1(),m2=v1();migrateSave(m1,2);migrateSave(m2,2);
const nm=f=>f.state.colonists.filter(c=>c.person).map(c=>c.person.name);
result(JSON.stringify(nm(m1))===JSON.stringify(nm(m2)),`the same v1 file upgrades to the same names: ${nm(m1).join(', ')}`);
result(nm(m1)[2]!=='Ada Fletcher'&&nm(m1)[2].startsWith('Ada '),`a name equal to a colonist's heroName is changed (${nm(m1)[2]})`);
result(nm(m1)[3]!=='Hal Cooper','a name equal to a hero\'s own name is changed');
const fam=m1.state.heroProfiles[0].life.family;
result(fam.spouseName===nm(m1)[0]&&fam.betrothed.name===nm(m1)[4],`the hero's spouse and betrothed carry the new names (${fam.spouseName}, ${fam.betrothed.name})`);

// livingNames counts the heroes' own names; children are named by a parent's family name.
const {livingNames}=await import('./src/colonists.js');
const {familyOf,heroChild}=await import('./src/family.js');
const {peopleDawnForClan}=await import('./src/people.js');
familyOf(hero).name='Ada Fletcher';
result(livingNames().has('Ada Fletcher'),'a hero\'s name is a living name');
colonists.clear();
const adult=(name)=>{const c=spawnVillager(tc,newPerson('start'));c.person.name=name;return c;};
const ma=adult('Mara Tanner'),pa=adult('Piers Holt');
const wasCreative=state.creative;state.creative=true;peopleDawnForClan({birth:true});state.creative=wasCreative;
const baby=[...colonists.values()].find(c=>c.person?.child&&c.person.parents?.includes(ma.id));
result(!!baby&&['Tanner','Holt'].includes(N.familyNameOf(baby.person.name)),`a village child takes a parent's family name (${baby?.person.name})`);
const sp=adult('Edda Thatcher');
const heir=heroChild(hero,sp);
result(!!heir&&N.familyNameOf(heir.person.name)==='Fletcher'&&heir.person.name!=='Ada Fletcher',`the hero's child takes the hero's family name (${heir?.person.name})`);

if(fails){console.log(`${fails} failed`);process.exit(1);}
console.log('Person name checks passed.');
process.exit(0);
