import { setupKeySettings } from "./keymap";
import { setupAchievementsPage } from "./reign";
import { setupAbout } from "./about";
import { setupBouncyIcons } from "./cute";
import { setSavedTown, setTitleScene, startTitleLife, type TitleScene } from "./titleLife";
import { setupUiScale } from "./uiScale";
import { setupCopyLog } from "./clientLog";
import { setupDialogueSetting } from "./dialogueSetting";
import { setupFriendsSetting } from "./friendsSetting";
import { setupModsSetting } from "./mods";
import { CRIER_MUTE_PREF } from "@colony/shared/crier";
import { ADVENTURE_CAM_PREF, START_STRATEGY_PREF } from "./adventure";
import { DEFAULT_HERO_APPEARANCE, autosaveNumber, cleanWorldRules, saveSlotLabel, worldRulesText } from "@colony/shared/protocol";
import type { Difficulty, SaveInfo, SaveSlot, WorldRules } from "@colony/shared/protocol";
import { COACH_PREF } from "./coachPref";
import {matchAddress,matchHttpUrl,latestSave,isMatchInfo,type StartupPrefs} from "./startup";
import { CAMPAIGN_WORLD_SIZE } from "@colony/shared/campaign";
import { sound } from "./soundTriggers";

// State the main menu sets and main() reads (one shared object, read live, never copied).
export const menuPrefs:StartupPrefs={
 entry:'join',joinClan:'0',preferredDifficulty:'normal',preferredWorldSize:1024,pendingLoadSlot:null,
 preferredCreative:new URLSearchParams(location.search).get('mode')==='creative',
 preferredRules:{},preferredStart:undefined,noCoach:localStorage.getItem(COACH_PREF)==='off',
 preferredSolo:new URLSearchParams(location.search).get('mode')==='solo',
 enforceGameMode:false,pendingCreatorAppearance:null,
};

// The game connection starts only after a confirmed New Game, Continue or Join choice. Settings
// are client-only preferences until an explicit new-world action applies them. There is ONE settings panel: it lives in the main menu until Start, then moves into the
// in-game #settings-modal (opened by the Settings control button). "Menu" in-game reloads back here.
const DIFFICULTY_PREF_KEY = "sworn.difficulty";
const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
// Difficulty and map size are applied when explicitly creating/restarting a world.
// Map size (tiles per side) chosen in the menu; New Game / Restart regenerate the world at it.
const MAP_SIZE_PREF_KEY = "sworn.mapSize";
const RULES_PREF_KEY = "sworn.worldRules";
// Clan selection belongs only to joining an existing match, never Continue or New Game.
let preferredClan:'join'|'new'=new URLSearchParams(location.search).get('clan')==='new'?'new':'join';
export function clanParam():string{return menuPrefs.entry==='join'?menuPrefs.joinClan:'';}
function renderClanChoice(){document.querySelectorAll<HTMLButtonElement>('#set-clan button').forEach(btn=>btn.setAttribute('aria-checked',String(btn.dataset.clan===preferredClan)));}
const MAP_SIZES = [64, 96, 160, 256, 384, 512, 768, 1024, 2048];
// Vast (1024) unless the player picked another size before (remembered in localStorage). The server's own default
// (COLONY_WORLD_SIZE or 160) only applies to clients that send no size, such as the scripted tests.
function renderMapSizeChoice(value: number | undefined) {
  document.querySelectorAll<HTMLButtonElement>("#set-mapsize button").forEach((btn) => {
    btn.setAttribute("aria-checked", String(Number(btn.dataset.size) === (value ?? 1024)));
  });
  // 2048: long load, needs a strong PC.
  document.getElementById("set-mapsize-warn")!.hidden = value !== 2048;
}
let gameStarted = false;
// The world's active difficulty as the server reports it (null until the first welcome).
let activeDifficulty: Difficulty | null = null;

function renderDifficultyChoice(value: Difficulty) {
  document.querySelectorAll<HTMLButtonElement>("#set-difficulty button").forEach((btn) => {
    btn.setAttribute("aria-checked", String(btn.dataset.difficulty === value));
  });
}

// Called from main() on every welcome/snapshot; cheap no-op unless the value changed.
// The running world's own rules, under the choices for the next one.
export function setActiveRules(rules: WorldRules) {
  const note = document.getElementById("set-rules-note")!;
  note.hidden = false;
  note.textContent = `This world: ${worldRulesText(rules) || "ordinary raids and upkeep"}. Your choices here are for the next new world.`;
}
export function setActiveDifficulty(value: Difficulty) {
  if (value === activeDifficulty) return;
  activeDifficulty = value;
  document.getElementById("stat-difficulty")!.textContent = `${DIFFICULTY_LABEL[value]} difficulty`;
  if (gameStarted) renderDifficultyChoice(value);
}

// "Slot 1", "Autosave 48", ... (one name per slot, shared with the server's save labels).
export { saveSlotLabel };

// Continue: the newest numbered autosave (listSaves lists those newest first), else an old single autosave file.
export function newestAutosave(saves: SaveInfo[]): SaveSlot | null {
  let best: SaveInfo | null = null;
  for (const sv of saves) {
    const n = autosaveNumber(sv.slot);
    if (n !== null && (best === null || n > (autosaveNumber(best.slot) ?? 0))) best = sv;
  }
  return best?.slot ?? saves.find((sv) => sv.slot === "autosave")?.slot ?? null;
}

export function describeSave(sv: SaveInfo): string {
  return `${sv.creative ? "Creative · " : ""}Day ${sv.dayIndex + 1} · ${sv.population} pop · ${DIFFICULTY_LABEL[sv.difficulty]}`;
}

// One parchment row per slot: name + day/population/difficulty + when, then its buttons.
export function renderSaveRows(
  container: HTMLElement,
  rows: { slot: SaveSlot; info?: SaveInfo; buttons: { label: string; secondary?: boolean; onClick: () => void }[] }[],
  emptyText?: string
) {
  container.replaceChildren();
  if (rows.length === 0 && emptyText) {
    const empty = document.createElement("div");
    empty.className = "save-empty";
    empty.textContent = emptyText;
    container.append(empty);
    return;
  }
  for (const row of rows) {
    const el = document.createElement("div");
    el.className = "save-row";
    const text = document.createElement("span");
    text.textContent = saveSlotLabel(row.slot);
    const note = document.createElement("small");
    note.textContent = row.info
      ? `${describeSave(row.info)} · ${new Date(row.info.savedAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}`
      : "Empty";
    text.append(note);
    const btns = document.createElement("span");
    btns.className = "save-btns";
    for (const b of row.buttons) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = b.label;
      if (b.secondary) btn.className = "secondary";
      btn.addEventListener("click", () => {
        btn.blur();
        b.onClick();
      });
      btns.append(btn);
    }
    el.append(text, btns);
    container.append(el);
  }
}

export function setupMainMenu(deps: { serverUrl: string; startGame: () => void }) {
  setupDialogueSetting(deps.serverUrl);
  setupFriendsSetting(deps.serverUrl);setupModsSetting(deps.serverUrl);
  setupCopyLog(deps.serverUrl);
  setupUiScale();
  setupAbout(() => showPanel(document.getElementById("menu-about-panel")!));
  setupAchievementsPage(() => showPanel(document.getElementById("menu-achievements-panel")!));
  document.getElementById("menu-achievements-back")!.addEventListener("click", () => showPanel(mainPanel));
  document.getElementById("menu-about-back")!.addEventListener("click", () => showPanel(mainPanel));
  setupKeySettings();
  const QUIT_URL = `${deps.serverUrl.replace(/^ws/, "http")}/quit`;
  const SAVES_URL = `${deps.serverUrl.replace(/^ws/, "http")}/saves`;
  const menu = document.getElementById("main-menu")!;
  const mainPanel = document.getElementById("menu-main")!;
  const settingsPanel = document.getElementById("menu-settings-panel")!;
  const settingsModal = document.getElementById("settings-modal")!;
  const settingsModalScroll = document.getElementById("settings-modal-scroll")!;
  const minimapBox = document.getElementById("set-minimap") as HTMLInputElement;
  const eventsBox = document.getElementById("set-events") as HTMLInputElement;
  const crierBox = document.getElementById("set-crier") as HTMLInputElement;
  const difficultySeg = document.getElementById("set-difficulty")!;
  const difficultyNote = document.getElementById("set-difficulty-note")!;

  const load = (key: string): boolean => {
    try {
      return localStorage.getItem(key) !== "off";
    } catch {
      return true;
    }
  };
  const save = (key: string, on: boolean) => {
    try {
      localStorage.setItem(key, on ? "on" : "off");
    } catch {
      /* private mode: setting just won't persist */
    }
  };
  const apply = () => {
    document.body.classList.toggle("hide-minimap", !minimapBox.checked);
    document.body.classList.toggle("hide-events", !eventsBox.checked);
    document.body.classList.toggle("hide-crier", !crierBox.checked);
  };
  // Sound: sliders/mute edit sound.volumes live (persisted by SoundManager). The AudioContext is
  // created on the first menu click (a user gesture), at the latest on Start.
  const volumeInputs: { el: HTMLInputElement; key: "master" | "music" | "sfx" }[] = [
    { el: document.getElementById("set-vol-master") as HTMLInputElement, key: "master" },
    { el: document.getElementById("set-vol-music") as HTMLInputElement, key: "music" },
    { el: document.getElementById("set-vol-sfx") as HTMLInputElement, key: "sfx" },
  ];
  const muteBox = document.getElementById("set-mute") as HTMLInputElement;
  for (const { el, key } of volumeInputs) {
    el.value = String(Math.round(sound.volumes[key] * 100));
    el.addEventListener("input", () => sound.setVolumes({ [key]: Number(el.value) / 100 }));
    // A sample at the new level once the slider is released.
    if (key !== "music") el.addEventListener("change", () => sound.play("ui_click", { cooldownMs: 0 }));
  }
  muteBox.checked = sound.volumes.muted;
  muteBox.addEventListener("change", () => sound.setVolumes({ muted: muteBox.checked }));
  document.addEventListener(
    "pointerdown",
    () => {
      if (!sound.unlocked) sound.unlock();
      if (!gameStarted && !sound.mode) sound.setMusicMode("menu"); // Q7.3
    },
    { capture: true }
  );
  document.addEventListener("click", (e) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest("button, #build-panel-toggle, #economy-panel-toggle")) sound.play("ui_click");
  });

  minimapBox.checked = load("sworn.minimap");
  // Village life phase 5: camera settings (read at page load by readAdventurePrefs, so they apply after a reload).
  const adventureCamBox = document.getElementById("set-adventure-cam") as HTMLInputElement;
  const startStrategyBox = document.getElementById("set-start-strategy") as HTMLInputElement;
  adventureCamBox.checked = load(ADVENTURE_CAM_PREF);
  try {
    startStrategyBox.checked = localStorage.getItem(START_STRATEGY_PREF) === "on";
  } catch {
    startStrategyBox.checked = false;
  }
  adventureCamBox.addEventListener("change", () => save(ADVENTURE_CAM_PREF, adventureCamBox.checked));
  startStrategyBox.addEventListener("change", () => save(START_STRATEGY_PREF, startStrategyBox.checked));
  eventsBox.checked = load("sworn.events");
  crierBox.checked = load(CRIER_MUTE_PREF);
  apply();
  minimapBox.addEventListener("change", () => {
    save("sworn.minimap", minimapBox.checked);
    apply();
  });
  eventsBox.addEventListener("change", () => {
    save("sworn.events", eventsBox.checked);
    apply();
  });
  crierBox.addEventListener("change", () => {
    save(CRIER_MUTE_PREF, crierBox.checked);
    apply();
  });

  try {
    const stored = localStorage.getItem(DIFFICULTY_PREF_KEY);
    if (stored === "easy" || stored === "normal" || stored === "hard") menuPrefs.preferredDifficulty = stored;
  } catch {
    /* default stays Normal */
  }
  renderDifficultyChoice(menuPrefs.preferredDifficulty);
  try {
    const storedSize = Number(localStorage.getItem(MAP_SIZE_PREF_KEY));
    if (MAP_SIZES.includes(storedSize)) menuPrefs.preferredWorldSize = storedSize;
  } catch {
    /* default stays Vast */
  }
  renderMapSizeChoice(menuPrefs.preferredWorldSize);
  const mapSizeSeg = document.getElementById("set-mapsize")!;
  mapSizeSeg.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-size]");
    const value = Number(btn?.dataset.size);
    if (!MAP_SIZES.includes(value)) return;
    menuPrefs.preferredWorldSize = value;
    renderMapSizeChoice(value);
    try {
      localStorage.setItem(MAP_SIZE_PREF_KEY, String(value));
    } catch {
      /* private mode: setting just won't persist */
    }
  });
  // Q6.4: the rules of the next new world. A running world keeps its own (setActiveRules says which).
  try {
    menuPrefs.preferredRules = cleanWorldRules(JSON.parse(localStorage.getItem(RULES_PREF_KEY) ?? "{}"));
  } catch {
    /* the ordinary rules */
  }
  const hardcore = document.getElementById("set-hardcore") as HTMLInputElement;
  const showRules = () => {
    for (const k of ["raids", "upkeep"] as const)
      document.querySelectorAll<HTMLButtonElement>(`#set-${k} button`).forEach((b) => b.setAttribute("aria-checked", String((b.dataset.rule ?? "") === (menuPrefs.preferredRules[k] ?? ""))));
    hardcore.checked = menuPrefs.preferredRules.hardcore === true;
  };
  const setRules = (patch: Record<string, unknown>) => {
    menuPrefs.preferredRules = cleanWorldRules({ ...menuPrefs.preferredRules, ...patch });
    showRules();
    try {
      localStorage.setItem(RULES_PREF_KEY, JSON.stringify(menuPrefs.preferredRules));
    } catch {
      /* private mode: setting just won't persist */
    }
  };
  for (const k of ["raids", "upkeep"] as const)
    document.getElementById(`set-${k}`)!.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-rule]");
      if (btn) setRules({ [k]: btn.dataset.rule });
    });
  hardcore.addEventListener("change", () => setRules({ hardcore: hardcore.checked }));
  showRules();
  difficultySeg.addEventListener("click", (e) => {
    // Read-only once the game is running: the world's difficulty is fixed until a restart.
    if (gameStarted) return;
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-difficulty]");
    const value = btn?.dataset.difficulty;
    if (value !== "easy" && value !== "normal" && value !== "hard") return;
    menuPrefs.preferredDifficulty = value;
    renderDifficultyChoice(value);
    try {
      localStorage.setItem(DIFFICULTY_PREF_KEY, value);
    } catch {
      /* private mode: setting just won't persist */
    }
  });

  const closeModal = () => {
    settingsModal.hidden = true;
  };
  const newPanel=document.getElementById('menu-new-panel')!,joinPanel=document.getElementById('menu-join-panel')!,loadPanel=document.getElementById('menu-load-panel')!;
  const panels=[mainPanel,newPanel,joinPanel,loadPanel,settingsPanel,document.getElementById('menu-about-panel')!,document.getElementById('menu-achievements-panel')!];
  let settingsReturn=mainPanel;
  // Q4b.1: a campaign is played on a Colossal world, whatever the map size setting (kept for this session's restarts).
  const newSize=()=>(document.getElementById('menu-mode') as HTMLSelectElement).value==='campaign'?CAMPAIGN_WORLD_SIZE:menuPrefs.preferredWorldSize;
  const newSummary=()=>{const own=worldRulesText(menuPrefs.preferredRules);document.getElementById('menu-new-summary')!.textContent=`${DIFFICULTY_LABEL[menuPrefs.preferredDifficulty]} difficulty · ${newSize()} × ${newSize()} world${own?` · ${own}`:''}`;};
  const showPanel=(panel:HTMLElement)=>{for(const p of panels)p.hidden=p!==panel;newSummary();restScene();};
  // The little world behind the menu shows what the pointer (or the focus) is on, else where you are.
  let hasSave=false;
  const START_SCENE:Record<string,TitleScene>={colony:'colony',solo:'solo',knight:'knight',exile:'exile',tavern:'tavern',campaign:'campaign',creative:'creative'};
  const BUTTON_SCENE:Record<string,TitleScene>={'menu-continue':'saved','menu-load':'saved','menu-start':'colony','menu-join':'join','menu-guide':'guide','menu-settings':'settings','menu-exit':'exit','menu-achievements':'achievements','menu-about':'about'};
  const restScene=()=>setTitleScene(!newPanel.hidden?START_SCENE[mode.value]??'town':!joinPanel.hidden?'join':!settingsPanel.hidden?'settings':!loadPanel.hidden?'saved':!panels[5].hidden?'about':!panels[6].hidden?'achievements':hasSave?'saved':'town');
  const point=(e:Event)=>{const b=(e.target as HTMLElement).closest<HTMLElement>('#main-menu button');const s=b&&(b.dataset.start?START_SCENE[b.dataset.start]:BUTTON_SCENE[b.id]);if(s)setTitleScene(s);else restScene();};
  menu.addEventListener('pointerover',point);menu.addEventListener('focusin',point);menu.addEventListener('pointerleave',restScene);
  setupBouncyIcons();startTitleLife(menu);
  const startGame=(entry:StartupPrefs['entry'],loadSlot:SaveSlot|null=null)=>{
    if(gameStarted)return;
    menuPrefs.entry=entry;menuPrefs.pendingLoadSlot=loadSlot;menuPrefs.enforceGameMode=entry==='new';
    menuPrefs.pendingCreatorAppearance=entry==='new'?{...DEFAULT_HERO_APPEARANCE}:null;
    if(entry!=='join'){menuPrefs.connectionServerUrl=deps.serverUrl;menuPrefs.matchPassword=undefined;}
    sound.unlock();menu.hidden=true;gameStarted=true;
    settingsModalScroll.appendChild(settingsPanel);settingsPanel.hidden=false;
    difficultySeg.classList.add('readonly');difficultySeg.setAttribute('aria-disabled','true');
    difficultyNote.textContent='Fixed for this world; a new game uses your chosen difficulty';
    document.getElementById('menu-back')!.textContent='Close';
    if(activeDifficulty)renderDifficultyChoice(activeDifficulty);deps.startGame();
  };
  const mode=document.getElementById('menu-mode') as HTMLSelectElement;
  mode.value=menuPrefs.preferredCreative?'creative':menuPrefs.preferredSolo?'solo':'colony';
  document.getElementById('menu-start')!.addEventListener('click',()=>showPanel(newPanel));
  const coachBox=document.getElementById('menu-coach') as HTMLInputElement,coachRow=()=>{coachBox.closest('label')!.hidden=mode.value==='creative';};
  coachBox.checked=!menuPrefs.noCoach;coachRow();
  coachBox.addEventListener('change',()=>{menuPrefs.noCoach=!coachBox.checked;localStorage.setItem(COACH_PREF,coachBox.checked?'on':'off');});
  // The starts as buttons, so each can be looked at before it is picked. The select behind them keeps the choice.
  const starts=document.getElementById('menu-starts')!,showStart=()=>starts.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{const on=b.dataset.start===mode.value;b.setAttribute('aria-checked',String(on));b.tabIndex=on?0:-1;});
  for(const o of Array.from(mode.options)){const b=document.createElement('button'),[name,what]=o.text.split(' — '),n=document.createElement('b'),s=document.createElement('small');b.type='button';b.dataset.start=o.value;b.setAttribute('role','radio');n.textContent=name;s.textContent=what??'';b.append(n,s);starts.append(b);}
  const pickStart=(b:HTMLButtonElement)=>{mode.value=b.dataset.start!;mode.dispatchEvent(new Event('change'));b.focus();};
  starts.addEventListener('click',e=>{const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button');if(b)pickStart(b);});
  starts.addEventListener('keydown',e=>{const all=Array.from(starts.querySelectorAll<HTMLButtonElement>('button')),i=all.findIndex(b=>b.dataset.start===mode.value),d=({ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1} as Record<string,number>)[e.key];if(d){e.preventDefault();pickStart(all[(i+d+all.length)%all.length]);}});
  showStart();
  mode.addEventListener('change',()=>{newSummary();coachRow();showStart();restScene();});
  document.getElementById('menu-new-back')!.addEventListener('click',()=>showPanel(mainPanel));
  document.getElementById('menu-new-settings')!.addEventListener('click',()=>{settingsReturn=newPanel;showPanel(settingsPanel);});
  document.getElementById('menu-new-go')!.addEventListener('click',()=>{menuPrefs.preferredCreative=mode.value==='creative';menuPrefs.preferredSolo=mode.value==='solo'||mode.value==='knight'||mode.value==='tavern';menuPrefs.preferredStart=mode.value==='solo'?'wanderer':mode.value==='knight'||mode.value==='exile'||mode.value==='tavern'?mode.value:undefined;menuPrefs.preferredWorldSize=newSize();startGame('new');});
  let continueSlot:SaveSlot|null=null;
  const continueBtn=document.getElementById('menu-continue') as HTMLButtonElement,continueNote=document.getElementById('menu-continue-note')!;
  continueBtn.addEventListener('click',()=>{if(continueSlot)startGame('continue',continueSlot);});
  document.getElementById('menu-load')!.addEventListener('click',()=>showPanel(loadPanel));
  document.getElementById('menu-load-back')!.addEventListener('click',()=>showPanel(mainPanel));
  fetch(SAVES_URL,{signal:AbortSignal.timeout(5000)}).then(res=>{if(!res.ok)throw Error();return res.json() as Promise<{saves:SaveInfo[]}>;}).then(({saves})=>{
    if(gameStarted)return;
    const recent=latestSave(saves);hasSave=!!recent;setSavedTown(recent??null);restScene();continueSlot=recent?.slot??null;continueBtn.disabled=!recent;
    continueNote.textContent=recent?`${saveSlotLabel(recent.slot)} · ${describeSave(recent)}`:'No saved game yet. Start a new game or join a match.';
    document.getElementById('menu-load')!.hidden=saves.length===0;
    renderSaveRows(document.getElementById('menu-load-list')!,saves.map(sv=>({slot:sv.slot,info:sv,buttons:[{label:'Load',onClick:()=>startGame('continue',sv.slot)}]})));
  }).catch(()=>{continueNote.textContent='Saved games are unavailable. Check that this host is running.';});

  const address=document.getElementById('menu-match-address') as HTMLInputElement,clanSelect=document.getElementById('menu-clan-select') as HTMLSelectElement;
  const password=document.getElementById('menu-match-password') as HTMLInputElement;let checkedPassword='';
  const joinGo=document.getElementById('menu-join-go') as HTMLButtonElement,status=document.getElementById('menu-match-status')!;
  let checkedAddress='',requestId=0;
  try{address.value=localStorage.getItem('sworn.matchAddress')??deps.serverUrl;}catch{address.value=deps.serverUrl;}
  const clanFromPage=new URLSearchParams(location.search).get('clan');
  const updateClan=()=>{
    renderClanChoice();document.getElementById('menu-clan-choice')!.hidden=preferredClan==='new';
    document.getElementById('menu-clan-note')!.textContent=preferredClan==='new'?'Found your own settlement in this world, with a separate stockpile. If there is no room, the match will tell you.':'Share the chosen clan’s settlement and resources.';
    joinGo.textContent=preferredClan==='new'?'Join and Start a Clan':'Join Match';joinGo.disabled=!checkedAddress||(preferredClan==='join'&&!clanSelect.value);
  };
  const findMatch=async()=>{
    const request=++requestId;checkedAddress='';clanSelect.replaceChildren();clanSelect.disabled=true;updateClan();status.textContent='Finding match…';
    try{
      const url=matchAddress(address.value);if(location.protocol==='https:'&&url.startsWith('ws:'))throw Error('Use a secure wss:// address from this page.');
      const given=password.value;
      const res=await fetch(matchHttpUrl(url,'/match')+(given?`?password=${encodeURIComponent(given)}`:''),{signal:AbortSignal.timeout(5000),cache:'no-store'});
      if(res.status===401||res.status===403||res.status===429){if(request!==requestId)return;const refused=await res.json().catch(()=>null) as {error?:string}|null;status.textContent=refused?.error??'This host refused the connection.';updateClan();return;}
      if(!res.ok)throw Error('Match not found.');
      const info:unknown=await res.json();if(!isMatchInfo(info))throw Error('This host did not return a valid match.');
      if(request!==requestId)return;checkedAddress=url;checkedPassword=given;address.value=url;
      for(const clan of info.clans){const option=document.createElement('option');option.value=String(clan.id);option.textContent=`${clan.name} · ${clan.players} ${clan.players===1?'player':'players'}`;clanSelect.appendChild(option);}
      if(clanFromPage&&info.clans.some(c=>String(c.id)===clanFromPage))clanSelect.value=clanFromPage;
      clanSelect.disabled=false;status.textContent=`${info.creative?'Creative':'Adventure'} · ${info.worldSize.width} × ${info.worldSize.height} · ${info.players} ${info.players===1?'player':'players'} online`;
      updateClan();
    }catch(err){if(request!==requestId)return;status.textContent=err instanceof Error&&err.message&&err.name!=='TimeoutError'?`${err.message} Check the address and that the host is running.`:'Could not reach the match. Check the address and try again.';updateClan();}
  };
  document.getElementById('menu-join')!.addEventListener('click',()=>{showPanel(joinPanel);void findMatch();});
  document.getElementById('menu-join-back')!.addEventListener('click',()=>{requestId++;showPanel(mainPanel);});
  document.getElementById('menu-match-refresh')!.addEventListener('click',()=>void findMatch());
  for(const field of [address,password])field.addEventListener('input',()=>{requestId++;checkedAddress='';clanSelect.replaceChildren();clanSelect.disabled=true;status.textContent='Find this match to choose a clan.';updateClan();});
  for(const field of [address,password])field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void findMatch();}});
  document.getElementById('set-clan')!.addEventListener('click',e=>{const btn=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-clan]');if(btn?.dataset.clan==='join'||btn?.dataset.clan==='new'){preferredClan=btn.dataset.clan;updateClan();}});
  clanSelect.addEventListener('change',updateClan);
  joinGo.addEventListener('click',()=>{
    if(joinGo.disabled||!checkedAddress)return;
    menuPrefs.connectionServerUrl=checkedAddress;menuPrefs.matchPassword=checkedPassword||undefined;menuPrefs.joinClan=preferredClan==='new'?'new':clanSelect.value;
    try{localStorage.setItem('sworn.matchAddress',checkedAddress);}catch{}startGame('join');
  });updateClan();
  document.getElementById("menu-settings")!.addEventListener("click", () => {
    settingsReturn=mainPanel;showPanel(settingsPanel);
  });
  document.getElementById("menu-back")!.addEventListener("click", () => {
    if (gameStarted) {
      closeModal();
      return;
    }
    showPanel(settingsReturn);
  });
  document.getElementById("settings-btn")!.addEventListener("click", (e) => {
    (e.currentTarget as HTMLButtonElement).blur();
    settingsModal.hidden = !settingsModal.hidden;
  });
  // Backdrop click or Escape closes; keys typed into the panel (arrows on a slider) don't reach the
  // game's movement/hotkey handlers on window.
  settingsModal.addEventListener("click", (e) => {
    if (e.target === settingsModal) closeModal();
  });
  settingsModal.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
    e.stopPropagation();
  });
  // Escape with focus outside the panel (e.g. right after opening it).
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !settingsModal.hidden) closeModal();
  });
  document.getElementById("menu-exit")!.addEventListener("click", () => {
    // Stop the game server (it autosaves first; the page server of the live / launcher copies stops with it).
    fetch(QUIT_URL, { method: "POST", headers: { "X-Colony-Quit": "1" } }).catch(() => undefined);
    // Browsers only let a script close a tab it opened; otherwise show a goodbye line.
    window.close();
    document.getElementById("menu-bye")!.hidden = false;
  });
  // The Menu button is a dropdown (Restart / Save / Settings / Return to menu). Choosing an item, clicking
  // elsewhere or pressing Escape closes it; "Return to menu" reloads back to the main menu as Menu used to.
  const menuBtn = document.getElementById("menu-btn") as HTMLButtonElement;
  const menuList = document.getElementById("menu-dropdown-list")!;
  const setMenuOpen = (open: boolean) => {
    menuList.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
  };
  menuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    menuBtn.blur();
    setMenuOpen(menuList.hidden);
  });
  menuList.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest(".menu-item")) setMenuOpen(false);
  });
  window.addEventListener("click", (e) => {
    if (!menuList.hidden && !(e.target as HTMLElement).closest("#menu-dropdown")) setMenuOpen(false);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menuList.hidden) setMenuOpen(false);
  });
  document.getElementById("return-menu-btn")!.addEventListener("click", () => location.reload());
}

