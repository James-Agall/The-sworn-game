// Every key and mouse binding the guide lists, in one table (the "All controls" page and each topic's Controls list
// read it by id). Each row names the client source file and a code fragment that implements it: the guide test
// (client/guide-test.ts) checks the fragment is still in that file, so a rebind that forgets the guide fails the test.
// Build-tool letter / digit hotkeys are not listed here: the guide reads them live from TOOLS (client/src/tools.ts).
// Numbers in the text come from the shared constants, so a retune shows up here by itself.
import { COMBAT_CHARGE_TICKS, COMBAT_DODGE_COOLDOWN } from "@colony/shared/combatRules";
import { TICK_RATE } from "@colony/shared/protocol";

export type BindingContext =
  | "general" | "camera" | "hero" | "fighting" | "hotbar" | "spells" | "building" | "army" | "interior";

export const BINDING_CONTEXT_LABEL: Record<BindingContext, string> = {
  general: "Everywhere",
  camera: "Camera and views",
  hero: "Hero, talking and adventure",
  fighting: "Fighting",
  hotbar: "Hotbar: tools and weapons",
  spells: "Spells",
  building: "Building and zones",
  army: "Army and strategy view",
  interior: "Inside buildings, caves, camps and mines",
};

export interface Binding {
  id: string;
  // Key chips, e.g. ["Shift", "Space"]; alternatives are separate bindings or written "F1-F4" in one chip.
  keys: string[];
  context: BindingContext;
  action: string;
  // Where the client binds it: a file under client/src and a fragment of the code that does it.
  check: { file: string; has: string };
}

export const BINDINGS: Binding[] = [
  // ---- everywhere ----
  { id: "guide", keys: ["?"], context: "general", action: "Open / close this guide (Shift + / on most keyboards; also in the Menu, and on the main menu). Esc, the X or a click outside closes it", check: { file: "guide/guidePanel.ts", has: 'e.key === "?"' } },
  { id: "esc", keys: ["Esc"], context: "general", action: "Close the top panel, menu, dialog or aim (one per press). With nothing open: put the hotbar tool and build tool away and ready a weapon", check: { file: "main.ts", has: "Esc = weapon ready" } },
  { id: "pause", keys: ["Shift", "Space"], context: "general", action: "Pause / resume the game for everyone (also the Pause button)", check: { file: "game/timeControls.ts", has: 'e.code === "Space"' } },
  { id: "speed", keys: ["Shift", "[ / ]"], context: "general", action: "Slower / faster game speed: 1/4, 1/2, 1x, 2x (also the speed buttons)", check: { file: "game/timeControls.ts", has: 'e.code === "BracketLeft"' } },
  { id: "keystrip", keys: ["F1"], context: "general", action: "Fold or unfold the short list of keys under the header (or click its title)", check: { file: "keyStrip.ts", has: 'e.key !== "F1"' } },
  { id: "goals", keys: ["."], context: "general", action: "Hide or show the goal card (what makes your town a Village, then a Town)", check: { file: "rankGoals.ts", has: 'e.key !== "."' } },
  { id: "herosheet", keys: ["`"], context: "general", action: "Hero sheet: character, equipment stand, pack, armoury, family (also in the Hero menu, or click your hero)", check: { file: "game/heroSheet.ts", has: 'e.code === "Backquote"' } },
  { id: "journal", keys: ["J"], context: "general", action: "Adventure journal: your adventures, objectives and notes", check: { file: "adventureJournal.ts", has: "e.key.toLowerCase()!=='j'" } },
  { id: "craft", keys: ["Shift", "C"], context: "general", action: "Crafting panel: make tools and goods by hand (also Crafting in the Town menu)", check: { file: "progressionPanel.ts", has: 'e.code !== "KeyC" || !e.shiftKey' } },
  { id: "clickhero", keys: ["Left click", "your hero"], context: "general", action: "Open the hero sheet", check: { file: "main.ts", has: "Clicking your own hero (closer than any unit) opens the hero sheet" } },
  { id: "perf", keys: ["P"], context: "general", action: "Show / hide the performance overlay (frame times, for reporting slowdowns)", check: { file: "perfOverlay.ts", has: "e.key==='p'" } },
  // ---- camera ----
  { id: "tab", keys: ["Tab"], context: "camera", action: "Switch between adventure mode (your hero) and strategy mode (the town and army from above), also the Strategy button. Alone in the world the day waits while you plan; Play lets it run", check: { file: "main.ts", has: 'e.key === "Tab"' } },
  { id: "campaign", keys: ["Shift", "M"], context: "camera", action: "Campaign: the world map, where your host travels between regions (also the Campaign button); Tab goes on to the strategy view", check: { file: "main.ts", has: 'e.code !== "KeyM" || !e.shiftKey' } },
  { id: "wheel", keys: ["Mouse wheel"], context: "camera", action: "Adventure view: nudge the close zoom. Strategy view: zoom about the cursor", check: { file: "main.ts", has: "advCam.zoomBy" } },
  { id: "pan", keys: ["W A S D", "Arrows"], context: "camera", action: "Strategy view: pan the camera (the hero stands, or does as ordered). The mouse at a screen edge pans too", check: { file: "main.ts", has: "Strategy mode: WASD pans the camera" } },
  { id: "mapchoose", keys: ["Left click", "world map"], context: "camera", action: "World map: choose a region, a town, a camp or a band; the bar below tells how long the way takes and offers Set out, Attack and Look there. Point at anything to see what it is", check: { file: "strategy/worldMap.ts", has: 'canvas.addEventListener("click"' } },
  { id: "mapclose", keys: ["Esc", "world map"], context: "camera", action: "World map: close it (also Shift+M again, or the X)", check: { file: "strategy/worldMap.ts", has: 'e.key === "Escape" && !root.hidden' } },
  { id: "middrag", keys: ["Middle drag"], context: "camera", action: "Strategy view: pan the camera", check: { file: "main.ts", has: "e.button === 1 && strategyCam.inStrategy" } },
  { id: "home", keys: ["Home"], context: "camera", action: "Strategy view: centre on your hero", check: { file: "main.ts", has: 'e.key === "Home"' } },
  { id: "minimap", keys: ["Left click", "minimap"], context: "camera", action: "Strategy view: jump the camera there (click or drag)", check: { file: "main.ts", has: "function minimapJump" } },
  // ---- hero ----
  { id: "move", keys: ["W A S D", "Arrows"], context: "hero", action: "Walk (adventure view). Your hero faces the way it moves, or the mouse", check: { file: "main.ts", has: 'keys.has("w")' } },
  { id: "interact", keys: ["E"], context: "hero", action: "Interact: talk to someone near, enter / leave a building, cave, camp or mine, open a chest, pick up a stack, work a station. Hold E to help at a building site or gather (trees, rock, bushes)", check: { file: "herolife.ts", has: 'e.code !== "KeyE"' } },
  { id: "enter", keys: ["Enter"], context: "hero", action: "Open the building next to you (also the Interact button on the hero bar)", check: { file: "main.ts", has: 'e.key === "Enter" && !e.shiftKey' } },
  { id: "dialogue", keys: ["1-6"], context: "hero", action: "While talking: pick an answer. Esc says farewell and closes the talk", check: { file: "herolife.ts", has: "n <= current.choices.length" } },
  { id: "talkclick", keys: ["Left click", "townsfolk"], context: "hero", action: "Talk to a farmer, miner, priest or herald of a town", check: { file: "main.ts", has: "sendMessage({type:'interact',npcId:person.id})" } },
  { id: "pickup", keys: ["Left click", "ground stack"], context: "hero", action: "Pick up goods lying on the ground (when in reach)", check: { file: "main.ts", has: "type:'pickupGround'" } },
  { id: "dismount", keys: ["X"], context: "hero", action: "Dismount while riding (otherwise X is a build hotkey, or the Normal stance with soldiers selected)", check: { file: "main.ts", has: 'action: "dismount"' } },
  { id: "partyfollow", keys: ["Join hero button"], context: "army", action: "Strategy mode, soldiers / Keep heroes selected: they join your hero's own following (up to 20, even into buildings). Pressed again when they all follow: they go back to the army", check: { file: "main.ts", has: 'dataset.party !== "followMe"' } },
  { id: "quickorders", keys: ["F / H / C"], context: "hero", action: "Adventure mode, one order for everyone with you: Follow (come along, fight what threatens you), Hold (stand here), Charge (go for the enemy). The sign beside your hero shows the standing order", check: { file: "quickOrders.ts", has: 'code: "KeyF", key: "F", label: "Follow"' } },
  // ---- fighting ----
  { id: "aim", keys: ["Mouse"], context: "fighting", action: "Aim: strikes and the shield guard go the way the mouse points from your hero", check: { file: "playerCombat.ts", has: "angle=Math.atan2(dy,dx)" } },
  { id: "light", keys: ["Left click"], context: "fighting", action: "Light strike with the wielded weapon (no tool in hand, no soldiers selected). With bare hands: tap Space", check: { file: "playerCombat.ts", has: "e.code==='Space')release()" } },
  { id: "heavy", keys: ["Left mouse", "hold, release"], context: "fighting", action: `Heavy strike (bare hands: Space): hold until the ring turns gold (${COMBAT_CHARGE_TICKS / TICK_RATE} s), release to swing. Held too long, it swings by itself`, check: { file: "main.ts", has: "combatControls?.press()" } },
  { id: "guard", keys: ["Right mouse", "hold"], context: "fighting", action: "While an enemy is near (about 10 tiles; heroes of your own clan do not count). With a shield in the off hand: guard your front (a blow from the front does 40% damage; a heavy blow breaks a held guard; a timed parry can stop it). You walk slower while guarding. Without a shield: brace to prepare a kick", check: { file: "playerCombat.ts", has: "send('guard',{on:true})" } },
  { id: "parry", keys: ["Right mouse", "just in time"], context: "fighting", action: "Perfect block (needs a shield): raise the guard just before the blow lands. No damage, and your next strike soon after is a counterattack", check: { file: "playerCombat.ts", has: "Perfect block" } },
  { id: "dodge", keys: ["Shift", "tap"], context: "fighting", action: `Sidestep (Space does the same with a weapon drawn): a short quick dash (then ${COMBAT_DODGE_COOLDOWN / TICK_RATE} s before the next). Not on horseback. Tap and release Shift without pressing another key`, check: { file: "playerCombat.ts", has: "send('dodge')" } },
  { id: "attackbtn", keys: ["Attack button"], context: "fighting", action: "The hero bar's Attack button swings at the nearest enemy", check: { file: "../index.html", has: 'id="hb-attack"' } },
  { id:"shove",keys:["Right mouse","Space"],context:"fighting",action:"Guard or brace, then press Space: shield bash with a shield, kick without one. Costs combat stamina; can interrupt, push, slam against walls or break a held guard",check:{file:"playerCombat.ts",has:"shove"} },
  // ---- hotbar ----
  { id: "tool", keys: ["1-9"], context: "hotbar", action: "Adventure mode: arm a tool: hoe, watering can, seed bag, scythe, axe, pickaxe, shears, milk pail, manure. The same key again puts it away; the seed bag's key switches the seed", check: { file: "herotools.ts", has: "/^Digit([1-9])$/" } },
  { id: "usetool", keys: ["Space", "or Left click"], context: "hotbar", action: "Use the armed tool on the highlighted tile in front of you", check: { file: "main.ts", has: "heroToolsRef.ui?.useKey()" } },
  { id: "wield", keys: ["Shift", "5-9"], context: "hotbar", action: "Wield one of your first five weapons", check: { file: "herotools.ts", has: "/^Digit([5-9])$/" } },
  { id: "cycleweapon", keys: ["0"], context: "hotbar", action: "Cycle through your weapons", check: { file: "herotools.ts", has: 'e.code === "Digit0"' } },
  { id: "toolwheel", keys: ["Shift", "Mouse wheel"], context: "hotbar", action: "Run through the tools, then the weapons", check: { file: "main.ts", has: "heroToolsRef.ui?.wheel(" } },
  // ---- spells ----
  { id: "spellkey", keys: ["Shift", "1-4"], context: "spells", action: "Cast / aim the spell in slot 1-4 (or click the slot)", check: { file: "game/spellBar.ts", has: "/^Digit([1-4])$/" } },
  { id: "spellf", keys: ["F1-F4"], context: "spells", action: "Same as Shift+1-4", check: { file: "game/spellBar.ts", has: "/^F([1-4])$/" } },
  { id: "spelltarget", keys: ["Left click"], context: "spells", action: "While aiming: cast on the enemy, ally or spot under the cursor. Ally spells: press the key twice to cast on yourself", check: { file: "main.ts", has: "spellAimClick(x, y)" } },
  { id: "spellcancel", keys: ["Right click", "or Esc"], context: "spells", action: "Cancel the aim", check: { file: "game/spellBar.ts", has: 'e.key === "Escape" && spellAim' } },
  // ---- building ----
  { id: "place", keys: ["Left click"], context: "building", action: "Strategy mode: place the building in hand, one per pick (on your own building of the same kind: upgrade it)", check: { file: "main.ts", has: "beginPlacing(e, x, y);" } },
  { id: "placemore", keys: ["Shift", "Left click"], context: "building", action: "Place it and keep it in hand for another", check: { file: "main.ts", has: "if (!e.shiftKey) dropTool();" } },
  { id: "placecancel", keys: ["Right click"], context: "building", action: "Put away what you have in hand (Esc does the same)", check: { file: "main.ts", has: "the right one puts it away" } },
  { id: "drag", keys: ["Left drag"], context: "building", action: "Walls, windows: a line. Floors, rugs, zones: a rectangle. Rooms: a walled outline. Road, moat and fence: every tile you cross", check: { file: "main.ts", has: "function structDragPlan" } },
  { id: "info", keys: ["Left click", "building"], context: "building", action: "Open its panel (workers, upgrade, repair, recipes, trade, training; a workshop also opens its crafting window). A garrison building also selects its soldiers. Adventure view with a weapon drawn: opens your building only while no enemy or animal is in reach or under the cursor (otherwise the click strikes)", check: { file: "main.ts", has: "openBuildingInfo(tile.tileX, tile.tileY)" } },
  { id: "demolish", keys: ["9", "then Left click"], context: "building", action: "Demolish tool: left-click a tile you built to tear it down (asks to confirm)", check: { file: "main.ts", has: "requestDemolish([{ x: tile.tileX, y: tile.tileY }])" } },
  { id: "rotate", keys: ["R"], context: "building", action: "Turn a 2-tile furniture piece (bed, long table, wardrobe) before placing it. Creative mode: also turns the armed blueprint", check: { file: "main.ts", has: 'e.key.toLowerCase() !== "r"' } },
  { id: "mirror", keys: ["M"], context: "building", action: "Creative mode: mirror the armed blueprint", check: { file: "blueprints.ts", has: 'else if (k === "m")' } },
  { id: "zoneerase", keys: ["Shift", "Left drag"], context: "building", action: "With a zone tool: erase zone tiles instead of painting", check: { file: "main.ts", has: '(plan.tile as number) === ZONE_TOOL_ERASE || e.shiftKey' } },
  // ---- army ----
  { id: "heropick", keys: ["Left click", "your hero"], context: "army", action: "Strategy mode: pick your hero, then right-click the ground to walk there or an enemy to attack it (click again at once: the character sheet; Shift+click: add to the soldiers picked)", check: { file: "main.ts", has: "heroPick.pick()" } },
  { id: "select", keys: ["Left click", "unit"], context: "army", action: "Strategy mode: select that soldier (click again at once: the whole squad; Shift+click: add)", check: { file: "main.ts", has: "wholeRegiments([unit.id])" } },
  { id: "box", keys: ["Left drag"], context: "army", action: "Strategy mode: select the soldiers in the box (Alt: their whole squads; Shift adds)", check: { file: "main.ts", has: "const picked = e.altKey ? wholeRegiments(boxed) : boxed" } },
  { id: "order", keys: ["Right click"], context: "army", action: "Strategy mode, soldiers selected: move there, attack the enemy or enemy banner under the cursor, clear the bandit camp, cave or ruin there, or join the patrols of your City Watch house", check: { file: "main.ts", has: 'type: "commandMove"' } },
  { id: "orderline", keys: ["Right drag"], context: "army", action: "Strategy view: lay the formation out along the drag, facing away from you (hold Alt on release to face the other way)", check: { file: "main.ts", has: "a drag lays out a line" } },
  { id: "orderqueue", keys: ["Shift", "Right click"], context: "army", action: "Strategy view: queue waypoints (numbered pips)", check: { file: "main.ts", has: "queue: e.shiftKey" } },
  { id: "ordermove", keys: ["Ctrl", "Right click"], context: "army", action: "Strategy view: attack-move (halts and fights what it meets)", check: { file: "main.ts", has: 'armed === "attackMove" || e.ctrlKey' } },
  { id: "stance", keys: ["Z / X / E"], context: "army", action: "Strategy mode, soldiers selected: Defensive / Normal / Aggressive stance", check: { file: "unitVisuals.ts", has: 'z: "defensive", x: "normal", e: "aggressive"' } },
  { id: "taskforce", keys: ["Ctrl", "1-9"], context: "army", action: "Strategy mode: make the selection Squad N (nothing selected: disband it)", check: { file: "main.ts", has: 'type: "assignTaskForce"' } },
  { id: "recall", keys: ["1-9", "or Alt + 1-9"], context: "army", action: "Strategy view: select Squad N (tap twice to centre on it)", check: { file: "main.ts", has: "recallControlGroup(slot)" } },
  { id: "orders", keys: ["Shift", "F G H R C B L"], context: "army", action: "Strategy view, soldiers selected: attack-move, follow, hold, retreat, charge, bombard, clear (then right-click the target)", check: { file: "game/strategyView.ts", has: 'f: "attackMove", g: "follow", h: "hold", r: "retreat", c: "charge", b: "bombard", l: "clear"' } },
  { id: "settings", keys: ["Shift", "T V Q"], context: "army", action: "Strategy view, soldiers selected: hold fire, skirmish, formation shape (Line / Block / Wedge / Loose / Shield wall)", check: { file: "game/strategyView.ts", has: 't: "holdFire", v: "skirmish", q: "shape"' } },
  { id: "cycle", keys: ["Alt", "C"], context: "army", action: "Strategy view, cavalry selected: cycle charge (withdraw after the blow, charge again)", check: { file: "game/strategyView.ts", has: 'e.code === "KeyC" ? "cycleCharge"' } },
  { id: "cards", keys: ["Left click", "card"], context: "army", action: "Strategy view card bar: select a regiment (Shift adds, double-click centres on it)", check: { file: "strategy/cards.ts", has: '"dblclick"' } },
  { id: "overlays", keys: ["F6-F10"], context: "camera", action: "Strategy view: map overlays, one key each: happiness, food reach, weak points in the walls, work cover, road traffic (the same key hides it; also in the Map menu)", check: { file: "strategy/overlays.ts", has: "OVERLAYS.find((x) => x.key === e.code)" } },
  { id: "partyscreen", keys: ["Shift", "P"], context: "army", action: "Party screen: everyone in your army, where they are, food, wages, unpaid days and gear; dismiss and promote (also Army in the top bar)", check: { file: "strategy/army.ts", has: 'e.code === "KeyP" && e.shiftKey' } },
  // ---- boats ----
  { id: "helm", keys: ["E", "by a boat"], context: "hero", action: "Take the helm of a boat of yours; at the helm: step ashore, close to land", check: { file: "game/boats.ts", has: "  Take the helm: " } },
  { id: "steer", keys: ["Walking keys", "at the helm"], context: "hero", action: "Steer the boat", check: { file: "main.ts", has: "myAfloat = !!meSnap?.afloat" } },
  { id: "boatstab", keys: ["Towns", "Boats tab"], context: "army", action: "Strategy view: buy and hire boats in a port, and send, trade, ferry, call home or show your own", check: { file: "strategy/towns.ts", has: '["boats", "Boats"]' } },
  // ---- interiors ----
  { id: "sneak", keys: ["Z"], context: "interior", action: "Camps, caves, ruins and mines: sneak, or stand up again. Out of the light, sleepers do not notice you", check: { file: "interior.ts", has: 'id: "exp:sneak"' } },
  { id: "exit", keys: ["Esc", "near the exit"], context: "interior", action: "Leave (or walk onto the mat / through the tunnel). In a mine, Esc at the tunnel goes up one level", check: { file: "interior.ts", has: "Esc near the exit mat leaves" } },
];

export const BINDING_BY_ID: ReadonlyMap<string, Binding> = new Map(BINDINGS.map((b) => [b.id, b]));
