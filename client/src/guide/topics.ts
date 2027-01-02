// The guide's topic pages: how the game works, in plain language. Each topic lists the binding ids of its controls
// (client/src/guide/bindings.ts) and a few short sections. Write only what the code does (see the repo docs named in
// each topic's comment). Numbers come from the shared constants wherever they live there, so a retune shows up here
// by itself; the few numbers that only exist on the server are written out and named in a comment.
//
// A section body is a list of strings: a string starting with "- " is a bullet, anything else a paragraph.
import { PERK_MAX_SAME, perkOf, perkText } from "@colony/shared/perks";
import { RANK_GOALS, RANK_NAMES, RANK_UNLOCKS, RANK_UPGRADES } from "@colony/shared/ranks";
import { PROGRESSION_BUILDING_LABEL } from "@colony/shared/progression";
import { TileType } from "@colony/shared/protocol";
import { REST_HEAL_DAYS } from "@colony/shared/rooms";
import { DISH_IDS, DISHES, GARDEN, KNOWN_DISHES, TROOP_MEAL_SOLDIERS, dishCostText, mealEffectText } from "@colony/shared/cooking";
import { WOLF_CARCASS, WOLF_LEADER_CARCASS } from "@colony/shared/animals";
import { CROP_LABEL, RARE_CROPS } from "@colony/shared/zones";
import { cropSeasonLabel, SEASON_LABEL, SEASONS, DAYS_PER_SEASON } from "@colony/shared/calendar";
import { COURT, COURT_AXES, COURT_AXIS_HELP, COURT_AXIS_LABEL } from "@colony/shared/court";
import { FESTIVAL, FESTIVALS, FESTIVAL_KINDS, festivalCostText } from "@colony/shared/festivals";
import { CRIER_GAP_SECONDS, RUMOUR_WRONG_SHARE } from "@colony/shared/crier";
import { FOOD_CRITICAL_DAYS, FOOD_LOW_DAYS } from "@colony/shared/food";
import {
  FOUND_CAMP_COST, MASTER_FEE, MASTER_MAX_LEVEL, PACK_CAP, PERSONAL_BUILD_MAX, NEED_LOW, COURT_NEEDED, CEREMONY_FEE,
} from "@colony/shared/herolife";
import { INN_REST_GOLD, INN_RUMOUR_GOLD } from "@colony/shared/interiors";
import { MINE_LAYERS, mineLayerResourcesText } from "@colony/shared/mines";
import {
  FOLLOW_RECOVER_DAYS, FOLLOW_REVIVE_DAMAGE_MULT, FOLLOW_REVIVE_GOLD, FOLLOW_REVIVE_HP_MULT, FOLLOW_REVIVE_RANGE_TILES,
} from "@colony/shared/party";
import { FISH, fishIn } from "@colony/shared/fish";
import { BOATS, BOAT_HIRE_DAYS, BOAT_KINDS } from "@colony/shared/boats";
import { HERO_CLASS_LABEL, HERO_CLASSES, RELATION_TIER_NAMES, SPELLS, SPELL_IDS, UPKEEP_RULE_MULT } from "@colony/shared/protocol";
import { RAID_FORECAST_BAND_MAX } from "@colony/shared/raidForecast";
import {
  AMBUSH_SIZE_MAX_BASE, AMBUSH_SIZE_MIN, CAPTAIN_DAMAGE_MULT, CAPTAIN_HP_MULT, EARLY_TOUGH_DAMAGE_MULT, EARLY_TOUGH_HP_MULT,
  PROWL_PACKS_BASE, PROWL_PACKS_MAX, PROWL_PACKS_PER_LEVEL, THREAT_LEVELS,
} from "@colony/shared/threat";
import { MOOD, TRAIT_HELP, TRAIT_LABEL, VILLAGE, VILLAGER_TRAITS } from "@colony/shared/village";
import { FUEL_HEAT, FUEL_LABEL, GARMENT_LABEL, GARMENT_WARMTH, GARMENTS, WARM_CLOTHES_MIN, WINTER_PREP_FUEL_DAYS } from "@colony/shared/winter";
import { COMPANIONS, CONTRACTS } from "@colony/shared/expeditions";
import { ENDGAME_CAMPS_TARGET, ENDGAME_GOLD_TARGET, ENDGAME_NIGHTS_TARGET } from "@colony/shared/endgame";

export interface GuideSection {
  heading: string;
  body: string[];
}
export interface GuideTopic {
  id: string;
  title: string;
  // One line under the title (and in the topic list's tooltip).
  blurb: string;
  // Binding ids (bindings.ts) shown as this topic's Controls list.
  bindings: string[];
  sections: GuideSection[];
}

// Server-only numbers, written out here (keep in step with the server):
//   FOLLOW_MAX 20, FOLLOW_ENTER_TILES 10, INDOOR_PARTY_MAX 20 (server/src/followers.ts); hero levels 1-10 (HERO_LEVEL_XP, server/src/constants.ts);
//   a game day = 450 s of day + 112 s of night (DAY_TICKS / NIGHT_TICKS); 10 starting people (STARTING_PEOPLE).
const FOLLOW_MAX = 20;
const FOLLOW_ENTER_TILES = 10;
const INDOOR_PARTY_MAX = 20;

const pct = (mult: number) => `${Math.round(mult * 100)}%`;
const list = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const costText = (c: Partial<Record<string, number>>) => Object.entries(c).map(([k, v]) => `${v} ${k === "rock" ? "stone" : k}`).join(" + ");

export const TOPICS: GuideTopic[] = [
  {
    id: "start",
    title: "Getting started",
    blurb: "Your first day: the menu, the camera, the goal card and what to do before the first night.",
    bindings: ["guide", "keystrip", "goals", "move", "interact", "tab", "herosheet", "pause", "speed"],
    sections: [
      {
        heading: "Pick a start",
        body: [
          "- New Game: you start with a Town Center, a builder and nine free villagers (ten people), a little stock and a goal card (top right) that leads you through the first days.",
          "The coach (lower left) shows a new game one step at a time: walking, gathering, building, work, food, hiring, fighting and the first raid, with its own opening for each start. A step ticks itself when you have done it, and one you did already is passed over. Skip leaves one out, Turn off puts it away, and Show me how to play on this page brings it back. New Game has a box to start without it.",
          "- New Game (Tavern keeper): a small tavern on a busy road outside a town, a little gold and food. Make its name known; found a town later if you like.",
          `- New Game (Wanderer): just your hero, a few stone tools and some gold, near a human settlement. Gather, trade and take work, then found a camp from the Pack panel (${costText(FOUND_CAMP_COST)}): a Town Center and two settlers. Until then there are no night raids, but from day 2 a lone bandit scout may come for you.`,
          "- New Game (Knight with a retinue): no home, but a horse (E beside it to ride), an iron sword, helmet, shield and body armour, five soldiers who follow you, 60 gold and food for the road. They draw wages and eat like any soldiers. Found a camp, or take a town.",
          "- New Game (Exiled lord): your Town Center at half strength, four burned buildings to repair, five people, half the usual stores, and the nearest town in your old seat. It hates you, but the war is yours to begin.",
          "While a camp from one of these starts has fewer than eight people and food in store, a settler joins every dawn. A camp founded by a Wanderer or Knight also meets only the gentle first-night raids until it has eight people or is ten days old. Each start has an aim, told when the game begins and again when your reign ends.",
          "Nights rise and fall: some raids are bigger, some smaller. After a hard night (several dead, buildings lost, or a very big raid) the raiders rest too, and no raid gathers for a day, or two in a world with fewer raids. A Blood Night comes all the same.",
          "On calm mornings something small may happen: a stranger asks your court to let them stay, a field gives a good harvest, a trader sets out for your stores, or a building catches fire. While you recover from a hard night only the kind ones come.",
          "- Creative: a test world with endless resources and instant building.",
          "Settings, Keys changes the keys: the lists in this guide then show yours, while its text goes on naming the usual ones. Interface size makes the panels and text larger or smaller.",
          "Settings on the menu pick the map size and the difficulty (easy / normal / hard: more or fewer, weaker or stronger enemies).",
          `World rules for a new game, on the same page: Raids (Fewer: every other night. More: every night, and a second band every third night after the first five). Army upkeep (Light: soldiers and crews cost ${UPKEEP_RULE_MULT.light * 100}% of the usual food and wages. Strict: ${UPKEEP_RULE_MULT.strict * 100}%). Permanent death: a hero who loses a fight dies. They are saved with the world and stay with it.`,
        ],
      },
      {
        heading: "The two views",
        body: [
          "You play in the close adventure view: the camera follows your hero, who walks with W A S D. Tab (or the Command button) switches to the bird's-eye strategy view to see the whole colony, pan around and command the army. Tab again comes back.",
        ],
      },
      {
        heading: "The first day",
        body: [
          `- The goal card (top right) lists what makes your ${RANK_NAMES[0]} a ${RANK_NAMES[1]}: ${RANK_GOALS[0].map((g) => g.label[0].toLowerCase() + g.label.slice(1)).join(", ")}. A goal ticks off when it is met and stays so; . hides or shows the card.`,
          `While the town is a ${RANK_NAMES[0]}, the Build panel opens on First steps: houses, a wheat field, the Militia Camp and the first workshops. Raising a building to level 2 or 3 waits for a ${RANK_NAMES[RANK_UPGRADES]}.`,
          `Each rank opens buildings (${[1, 2].map((r) => `${RANK_NAMES[r]}: ${Object.entries(RANK_UNLOCKS).filter(([, n]) => n === r).map(([t]) => PROGRESSION_BUILDING_LABEL[Number(t) as TileType]).join(", ")}`).join("; ")}) and brings more people looking for a home. A ${RANK_NAMES[2]} needs: ${RANK_GOALS[1].map((g) => g.label[0].toLowerCase() + g.label.slice(1)).join(", ")}.`,
          `Every building also does something for the whole town the moment it is finished (its perk: the Build panel and the building's panel say what), such as ${[TileType.Bakery, TileType.LumberjackPost, TileType.House].map((t) => `${PROGRESSION_BUILDING_LABEL[t]}: ${perkText(perkOf(t)!)}`).join("; ")}. Up to ${PERK_MAX_SAME} of one type count.`,
          "- Below it runs a longer track: place a building, assign a worker, arm a unit, then survive the nights. Each goal pays a reward into your stores.",
          "- Open the Build tab (right edge of the screen) and place a Lumberjack and some Cottages. Builders carry the materials and raise each site. Some buildings need a tool or another building first (a Quarry needs a stone pickaxe in store): the tooltip says what is missing.",
          "- Paint a Wheat field (Zones) so your villagers have food, and a Stockpile for the harvest.",
          "- What to build next (strategy mode, Town menu) shows what each building needs first. The colony bar (top left) shows people, the time, food days and the threat; the Stockpile tab (left edge) lists your goods.",
          "- Walk to the nearest town's tavern (its direction is called out on the first morning) and ask the keeper for the travellers at the tables: fighters for hire come armed and need no camp. Find out what each one wants; two wrong reasons and they are gone for good, and most want weekly pay.",
          "- Before dusk a raid forecast appears. Train a few soldiers (see Army) and keep your hero near the Town Center for the first night. If your last Town Center falls the game goes on: your hero, the soldiers and the stores that are left are still yours, and a new Town Center goes up at once wherever you found it. Raiders go home at dawn for the first five nights, a little bolder each time; after that they stay until they are beaten.",
          "- From the second day people looking for a home come to the edge of town, one every day or two while the town is small, and more after raiders sack a town nearby. They have a ! over their head: talk to them (E), hear who they are and what they are good at, and take them in or send them on. They wait two days.",
          "- There may be a small camp close by that holds prisoners behind two guards. Beat the guards and the freed people join your village at once and find work.",
        ],
      },
      {
        heading: "Day, night and time",
        body: [
          `A day is about 7.5 minutes of daylight and 2 minutes of night. Seasons last ${DAYS_PER_SEASON} days each (${list(SEASONS.map((s) => SEASON_LABEL[s]))}). Shift+Space pauses the game for everyone and Shift+[ / ] slows or speeds it.`,
        ],
      },
      {
        heading: "If your hero falls",
        body: [
          "A hero who loses a fight is down, not dead. Bandits, goblins, orcs and town guards rob you of everything in your pack, or take you to a camp of theirs if one stands near. Beasts only leave you wounded, and so does any foe while your own fighters are close: they drag you off the field. Wounded or robbed, you come to after a few seconds, at home if you have a town.",
          "Captured, you can have your people pay the ransom, call for rescue (your followers, companions and idle soldiers march to the camp and must beat its guards) or slip away hurt after a minute. A hero who falls again before the wounds have healed, with nobody near, bleeds out: call for help, or you die within a minute.",
          "If your hero does die, someone of your clan takes up the mantle: pick an heir from the list, first your children (however young), your spouse and close kin, then your companions, then any adult (the heir keeps part of the hero's experience and the clan part of its gold; gear and spells stay). With a Church of your own and the gold you can instead be raised at the Church. Nobody left to carry on ends the game.",
        ],
      },
    ],
  },
  {
    id: "hero",
    title: "The hero",
    blurb: "Moving, fighting, the hotbar, spells, levels, gear, needs and skills.",
    bindings: ["move", "interact", "enter", "dialogue", "aim", "light", "heavy", "guard", "parry", "shove", "dodge", "attackbtn", "tool", "usetool", "wield", "cycleweapon", "toolwheel", "spellkey", "spellf", "spelltarget", "spellcancel", "herosheet", "clickhero", "journal", "craft", "dismount", "pickup"],
    sections: [
      {
        heading: "Fighting",
        body: [
          "Point the mouse where you want to strike. Tap Space for a quick strike, hold it until the ring turns gold for a heavy one. A sword sweeps, an axe hits hard (a heavy axe blow breaks a shield guard), a spear reaches far in a line and a bow shoots.",
          "With a shield in the off hand, hold the right mouse button to guard your front while an enemy is near. Raise the guard just as a blow lands for a perfect block: no damage, and a counterattack is ready. Tap Shift to sidestep out of the way.",
        ],
      },
      {
        heading: "Hotbar and tools",
        body: [
          "In adventure mode 1-9 take out a farm tool (hoe, watering can, seed bag, scythe, axe, pickaxe, shears, milk pail, manure); Space or a left click uses it on the tile in front of you. The same key puts it away. Shift+5-9 wield your weapons, 0 cycles them, Esc puts the tool away and readies a weapon.",
          "Tools use energy. Eat and rest to get it back.",
        ],
      },
      {
        heading: "Achievements and the end of a reign",
        body: [
          "Achievements are kept on this computer, across all your worlds: see them in the main menu or behind the Chronicle. A Creative world earns none.",
          "When a hero dies for good and an heir takes over, or nobody is left to, a summary of the reign shows: how long it lasted, the most people you had, battles, and what happened when. You can save it as a picture.",
        ],
      },
      {
        heading: "Fishing",
        body: [
          "Hold E beside water to fish. After a while one bites: the ring turns red and grows. Let go of E at once to land it; hold on, or let go too soon, and you have nothing. From the helm of a fishing boat, away from the shore, E fishes too, and brings up more.",
          "With a fishing rod in your stores (made by hand from wood and hemp fibre) you wait less, have longer to let go, and hook a rare fish more often. With only a net in the stores you cast that: no game, two common fish at a time.",
          ...(["river", "lake", "sea"] as const).map((w) => `- ${w === "sea" ? "The sea" : `A ${w}`}: ${SEASONS.map((x, i) => `${SEASON_LABEL[x].toLowerCase()} ${fishIn(w, i).map((f) => FISH[f].label.toLowerCase()).join(" and ")}`).join("; ")}. Rare, all year: ${fishIn(w, 0, true).map((f) => FISH[f].label.replace(" (rare)", "").toLowerCase()).join(", ")}.`),
          "Workers at a Dock fish when there is nothing to build, and land far more than you do once the Dock has knotted a net. Fish go to your stores and are eaten at dawn, all but the rare ones.",
          "Town traders buy fish. Each town has its own prices: fish it can catch itself are cheap there, fish from another water dear, and every ten you sell lower the price until tomorrow.",
        ],
      },
      {
        heading: "Gathering, pack and needs",
        body: [
          `Hold E next to a tree, rock, ore or bush to gather, or beside one of your building sites to help build it. What you gather goes into your pack (it holds ${PACK_CAP} weight; a full pack slows you). Deposit at your Town Center or a storage chest. You can build a campfire, a lean-to or a storage chest by hand (up to ${PERSONAL_BUILD_MAX}).`,
          `Food and rest run down over the day. Below ${NEED_LOW} you are slower and stop healing; the pack's food is eaten for you when you get hungry. Needs never kill.`,
        ],
      },
      {
        heading: "Levels, skills and gear",
        body: [
          "Kills give experience: each level adds damage and health (levels 1 to 10). Your trade skills (woodcutting, mining, building, trading, speech ...) grow by doing them, and a settlement's Elder can name masters who teach for gold " +
            `(${MASTER_FEE} gold a level, up to level ${MASTER_MAX_LEVEL}).`,
          "The hero sheet (` or Character and pack in the Hero menu) shows your equipment: head, chest, legs, weapon and off hand (a shield). Better tiers come from your Blacksmith (bronze, then iron, then steel). Take pieces from the armoury, equip from the pack, and see what each piece does on its tooltip.",
          "Body armour and helmets bought, taken or looted remember the town culture that made them, and your hero wears its gear. The helmet: Hearthmoor a nasal helm or a sallet with a chin guard, Riverwatch an open sallet or one with a face plate, Ironhold a grilled visor or a closed knight's helm (the second of each on heavy armour). With it come that town's cloak and, when you carry a shield, its painted shield: red and cream quarters for Hearthmoor, a blue kite with white waves for Riverwatch, a black pointed shield with an ochre cross for Ironhold. A helmet you wear decides the look before your body armour does. It is looks only. Pieces from your own smith or armoury keep the plain look.",
        ],
      },
      {
        heading: "Spells",
        body: [
          `There are ${SPELL_IDS.length} spells: ${list(SPELL_IDS.map((id) => SPELLS[id].name))}. You learn one at levels 2, 4, 6, 8 and 10, from Spell Tomes (rare loot), or buy Heal and Ward at your Church. Put up to four in the Spellbook slots (hero sheet), then cast with Shift+1-4 or F1-F4 and click a target. Each has a cooldown.`,
        ],
      },
    ],
  },
  {
    id: "building",
    title: "Building and zones",
    blurb: "The Build panel, builders, rooms and furniture, zones, upgrades, repair and demolish.",
    bindings: ["place", "placemore", "placecancel", "drag", "info", "demolish", "rotate", "zoneerase", "mirror"],
    sections: [
      {
        heading: "Placing",
        body: [
          "Building is done in strategy mode (Tab). Open the Build tab (right edge of the screen), pick a category and a building (or press its hotkey, listed under All controls), then click the map. One click places one; hold Shift to place several, right-click or Esc to put it away. If it cannot go there, a line says why and it stays in hand. The whole cost is paid at once and the spot becomes a building site: your builders carry the materials over and raise it. With no builder alive nothing can be placed.",
          "A blueprint is open ground: you and your people walk over it until the building stands. Ramparts take a drag too, and dragged over a wood or stone wall they upgrade it where it stands, for less. A Tower keeps the land round it in sight on the map.",
          "Walls, windows and floors take a drag (a line or a rectangle). Some buildings have needs first (a Quarry before stone pieces, a Barn near fields ...): the Build list says what is missing under its name, what each thing costs, and in red what your stores are short of.",
          "A wall drawn across a road gets a gate where they cross. Your own people open it as they come; enemies have to break it.",
          "A mine outside the town can be walled in the same way: draw the wall round it across its road, paint a Watch patrol zone over it, and put soldiers of your City Watch on that zone. The miners come and go through the gate, and the patrol fights whoever comes for them.",
        ],
      },
      {
        heading: "Rooms",
        body: [
          "Wall a space in, add a door, and it becomes a roofed room. What is inside decides what it is: beds make a bedroom (a home for one per bed), a table and a hearth a kitchen, chests or shelves a storeroom, a workbench a workshop, beds and a weapon rack a barracks, beds and a medicine chest an infirmary. Rugs, statues and lamps add beauty and warmth. R turns a 2-tile piece before you place it.",
        ],
      },
      {
        heading: "Zones",
        body: [
          "- Wheat / Hemp field: villagers and Barn farmers till, sow, tend and harvest it.",
          "- Stockpile: haulers bring loose goods there.",
          "- Home area: idle villagers stroll there.",
          "- Orchard zone: rows of fruit trees. Build an Orchard Lodge beside it; its worker picks half the rows in summer, the rest in autumn.",
          "- Animal area: grazing for your coops, barns, sties and pens; fence it in for a paddock.",
          "Shift+drag (or Erase zone) removes zone tiles.",
        ],
      },
      {
        heading: "Upgrade, repair, demolish",
        body: [
          "Left-click a building for its panel: workers, upgrade, repair, recipes, training, trade. Placing the same building onto (or next to) your own upgrades it. The Demolish tool (9) tears down a building you left-click (it asks first).",
        ],
      },
    ],
  },
  {
    id: "colony",
    title: "Colonists, jobs, food and winter",
    blurb: "Villagers and jobs, food days, happiness, seasons, weather and the cold.",
    bindings: ["info"],
    sections: [
      {
        heading: "People and jobs",
        body: [
          "Every colonist is a person with a name and a home. A new workplace takes the nearest free villager; a dead worker leaves a vacancy that the next free villager fills. Villagers with no work find some themselves: while food is short most of them pick berries or fish near the town, then they cut wood, then gather stone, until there is a fair store of each. Town, Work gives one villager a job (it comes before the town's need and stays until you change it), or sets each villager's job priorities (farming, building, hauling, woodcutting ...), and a building's panel can hand-assign workers.",
          "Beaten enemies your troops take alive follow you bound. Near your town a guard leads them to a Prison (2x2, six cells) with a cell free; without one they are kept at the Town Hall until there is. Click either building to ransom them or let them go. In a cell they eat from the town stores, and fed they come over to you in about six days; hungry they do not. Talk to them once a day (E at the prison door) and it goes quicker, more so with renown or a small gift of gold. One who is ready becomes a worker or a soldier: your choice, at the door or in the building panel.",
          "Homes come from Cottages, the Town Center, the Keep and bedrooms. A settlement with room and food has children (they grow up in a few days), and happy colonies attract immigrants.",
        ],
      },
      {
        heading: "Food",
        body: [
          `Everyone eats at dawn. The Food line in the colony bar (top left) counts the days your grain, meat and fruit will last: amber under ${FOOD_LOW_DAYS} days, red under ${FOOD_CRITICAL_DAYS}. Fields, foragers, hunters, animals, Bakeries and the like feed you; stored food spoils unless it is kept well (a Cellar helps). With nothing to eat at dawn, everyone gets hurt.`,
        ],
      },
      {
        heading: "Seasons and weather",
        body: [
          `Each season is ${DAYS_PER_SEASON} days. Crops only grow in their seasons, rain waters fields for you, and snow slows walking. In autumn the goal card adds "Prepare for winter": enough fuel in store for ${WINTER_PREP_FUEL_DAYS} days of heating.`,
        ],
      },
      {
        heading: "Winter",
        body: [
          `Every winter dawn your homes burn fuel from the stores (${list(Object.entries(FUEL_HEAT).map(([f, h]) => `${FUEL_LABEL[f as keyof typeof FUEL_LABEL].toLowerCase()} ${h} heat`))}). A home with no fuel is cold: people there are unhappy, work slower and lose some health (never down to death).`,
          `Outdoors in winter, anyone not dressed warmly works and walks slower and slowly loses health. A Tailor Shop sews ${list(GARMENTS.map((g) => `${GARMENT_LABEL[g].toLowerCase()} (warmth ${GARMENT_WARMTH[g]})`))}; warmth ${WARM_CLOTHES_MIN} is dressed for winter. People take garments from the stores themselves.`,
        ],
      },
    ],
  },
  {
    id: "raids",
    title: "Raids and the threat",
    blurb: "Night raids, the dusk forecast, camps and warbands, and how the world's threat follows your power.",
    bindings: ["select", "order", "tab"],
    sections: [
      {
        heading: "Night raids",
        body: [
          `Each day raiders gather and march on your Town Center to arrive around nightfall. Once they have gathered, the forecast line says how big the raid is (small up to ${RAID_FORECAST_BAND_MAX.small}, medium up to ${RAID_FORECAST_BAND_MAX.medium}, large up to ${RAID_FORECAST_BAND_MAX.large}, then huge) and who is coming; a banner then shows their direction, distance and time to arrival, with a red dot on the minimap.`,
          "Without a lookout you learn of the raid at midday. Every watchtower spots it 40 seconds sooner, and every rider in a garrison, who scouts, 15 seconds sooner. The raid still comes around nightfall: you only gain time to prepare.",
          `A dead wolf gives ${WOLF_CARCASS.meat} meat and a hide (a pack leader ${WOLF_LEADER_CARCASS.meat} meat and ${WOLF_LEADER_CARCASS.hide} hides): stand by it and press E, or let your troops skin it after the fight.`,
          "After a won battle your troops put the gear of the fallen into the party pack (Hero menu), as much as the army can carry. Beside your Town Center or a storage chest you deposit it into the armoury; anywhere you can equip it. In a fight at home what does not fit goes straight to the armoury. Human enemies who are still alive follow you bound: ransom them for gold or let them go for renown from the party pack, or bring them home.",
          "Raiders on the march may stop to wreck a building right on their path, then march on. Raids grow with the days and your population. Only one nightly raid comes at a time, and none while you have nothing they could attack.",
        ],
      },
      {
        heading: "Camps and warbands",
        body: [
          "Bandit and orc camps grow over time and send their own raids; wandering warbands found new ones. Destroying a camp's hearth frees its captives: they join your town at once, find their own work, and their thanks bring renown and standing with the nearest town. Some foes are Hunger-marked elites, and the Castle Ruin holds the Ogre Warlord.",
          `Later goals: destroy ${ENDGAME_CAMPS_TARGET} camps, take a vassal, hold ${ENDGAME_GOLD_TARGET} gold, survive ${ENDGAME_NIGHTS_TARGET} nights.`,
        ],
      },
      {
        heading: "The threat",
        body: [
          "The world watches how strong you are: your heroes (level and gear), followers, army, towers and walls, and your wealth. The threat follows that power over a day or two, and drops fast after losses. The colony bar (top left) shows it (hover it for the reasons):",
          ...THREAT_LEVELS.map((l) => `- ${l.label}: "${l.line}"`),
          `A higher threat means bigger raids, tougher raiders, enemy kinds turning up sooner, and from Bold on, captains in each raid group (x${CAPTAIN_HP_MULT} health, x${CAPTAIN_DAMAGE_MULT} damage).`,
        ],
      },
      {
        heading: "Prowlers and ambushes",
        body: [
          `From the first day, packs of wolves and wandering bandits prowl a ring round your settlement: ${PROWL_PACKS_BASE} packs, +${PROWL_PACKS_PER_LEVEL} per threat level (up to ${PROWL_PACKS_MAX}). They attack anyone who comes close, then settle down and heal.`,
          `On a road far from your Town Centers, bandits may ambush your hero: ${AMBUSH_SIZE_MIN}-${AMBUSH_SIZE_MAX_BASE} of them (more as the threat grows). Early foes (goblins, wolves, bandit clubmen and archers) are tougher than they look: x${EARLY_TOUGH_HP_MULT} health, x${EARLY_TOUGH_DAMAGE_MULT} damage.`,
        ],
      },
    ],
  },
  {
    id: "army",
    title: "Soldiers and battle",
    blurb: "Training and hiring soldiers, stances, and what wins a fight.",
    bindings: ["select", "box", "order", "stance"],
    sections: [
      {
        heading: "Soldiers",
        body: [
          "Unit buildings (Hall of the Sworn for knights, Archery Range, Militia Camp, Stables for cavalry) have a Train unit button: it turns a free adult villager into a soldier at once. Militia can start with no gear (they hit harder with a spear and leather); every other soldier needs one weapon and one armour of the building's tier from your stock, forged at your Blacksmith. Each house built right beside a unit building makes room for one more soldier.",
          "The Siege Workshop builds battering rams and catapults from its panel. In an emergency the Town Center's Call to arms turns villagers into militia for a while. When raiders reach a town with fewer soldiers than they have, its villagers take up spears by themselves until the raid is over; turn off Fighting in the Work tab for anyone you want kept out of it.",
          "Each town raises soldiers in its region's way: Hill Clans hit hard and breed bowmen, Marsh Wardens fight with spears and pikes, Vale Riders are quick and take to the saddle, and the Free Guard is tough and well armoured. The Recruit tab says which. A soldier keeps the names, strength and promotions of the town it came from.",
          "Towns > Recruit (strategy view): each discovered town offers villagers and soldiers, better ones the better it likes you, with new faces every few days. Someone of yours must be at its walls. Soldiers cost a fee and a daily wage, eat like anyone but take no bed, follow you while your party has room (else they march home), can be dismissed, leave after two unpaid days, count against a party limit that grows with your Town Centers, and can be promoted once experienced (Soldiers tab).",
        ],
      },
      {
        heading: "Battle",
        body: [
          "Morale matters: flanked, tired or leaderless regiments break and run, and rally again later. Cavalry charge hard after a straight run; rams break walls and gates; catapults shell from range.",
        ],
      },
    ],
  },
  // Q5.11. The guide test checks that this page names every button of the bar at the top, every tab of the Towns
  // window and every order key, and that the next one names every tab and button of the party screen.
  {
    id: "strategy",
    title: "Strategy mode",
    blurb: "The town and its army from above: building, work, towns and orders.",
    bindings: ["tab", "wheel", "pan", "middrag", "home", "minimap", "heropick", "select", "box", "order", "orderline", "orderqueue", "ordermove", "orders", "settings", "cycle", "taskforce", "recall", "cards"],
    sections: [
      {
        heading: "Going up and coming back",
        body: [
          "Tab (or the Command button) lifts the view above your hero; Tab again brings you back down. The game goes on meanwhile, and your hero stands where you left them.",
          "Your hero takes orders like a soldier: click them (or draw a box round them), then right-click where they should walk or whom they should attack. Left alone they hit back at whoever hurts them, but do not chase. In adventure mode you have the keys again and the order is dropped.",
          "Move the view with W A S D, the edges of the screen or a middle-button drag, scroll to zoom, and click the minimap to jump there. Zoomed far out, soldiers become markers.",
        ],
      },
      {
        heading: "The bar at the top",
        body: [
          "One bar holds every window in groups: Hero (Character and pack, Party pack, Journal and quests, Your taverns, Companions, Family) and Map (World map, Chronicle) in both modes, Town and Army in strategy mode only. Menu has the Guide, saving and Settings. Esc closes every open window at once.",
          "- Town, People and jobs: who does which job. Workshops: orders for every workshop. What to build next: what each building needs first.",
          "- Town, Build and Fields and zones: place buildings and paint fields, stockpiles, home areas and patrols, up to 40 tiles from your hero or one of your Town Centers. A red preview says why a spot is refused.",
          "- Town, Towns and trade: the towns you know, in seven tabs. Recruit (villagers and soldiers for hire), Trade, Diplomacy, Boats, Caravans, Soldiers (your hired ones and their promotions) and Jobs.",
          "- Army: the party screen, with everyone in your army.",
          "- Map, World map: the world map of campaign mode. In strategy mode the same menu colours the town by happiness, food reach, weak points, work cover or road traffic (F6 to F10); pick one again to put it away.",
          "Your squads stand at the bottom, beside the map. What is wrong with the army (little food, wages, ammunition or medicine, low morale, wounded, too much load) stands at the end of their heading; click it for the Army window. With soldiers picked, their orders appear above, and only those they can carry out. The roads of your caravans are drawn on the map, coloured by danger, with what the last trip brought home.",
        ],
      },
      {
        heading: "Regiments and orders",
        body: [
          "Soldiers fight as regiments: a front line, archers behind, riders on the wings. In the strategy view a click selects one soldier, a box the soldiers in it and a double click the whole squad; a right-click moves or attacks, and a right-drag lays the formation out along a line. Shift queues waypoints; Ctrl makes an attack-move.",
          "Orders for the selected soldiers, each followed by a right-click on the target where it needs one: Shift+F attack-move, Shift+G guard someone, Shift+H hold, Shift+R retreat, Shift+C charge, Shift+B bombard, Shift+L clear.",
          "Clearing a place: right-click a bandit camp, cave or ruin with soldiers selected (or Shift+L, then your own overrun mine). They march there, up to twenty fight inside at a time, and they walk home with everything: goods, gear, what lies in locked coffers, prisoners and freed villagers. It is all yours once they are back; a relic goes to your hero. They come out again if most of them fall.",
          "Settings of the selected soldiers: Shift+T hold fire, Shift+V skirmish, Shift+Q the formation shape (line, block, wedge, loose or shield wall), Alt+C cycle charge for cavalry. Z / X / E set the Defensive, Normal or Aggressive stance.",
          "Ctrl+1-9 saves the selection as squad 1-9; 1-9 in the strategy view (or Alt+1-9) selects it again, a second tap centres on it. The card bar along the bottom lists your squads, and its Create new button makes one of the soldiers you have selected.",
          "Patrols: build a City Watch and paint a Watch patrol zone (Build, Zones). Select soldiers and right-click the house: they share the route out and each walks a stretch of his own, slowly, up and down. When one meets an enemy the others come to help. Any order you give takes a soldier off patrol.",
        ],
      },
    ],
  },
  {
    id: "partyscreen",
    title: "The party screen",
    blurb: "Everyone in your army on one page: food, wages, gear, garrisons, boats and orders.",
    bindings: ["partyscreen"],
    sections: [
      {
        heading: "Who is where",
        body: [
          "Shift+P opens it anywhere (also Army at the top of strategy mode). The tabs sort your soldiers and Keep heroes: Everyone, Following (with your hero), Marching (behind them, with the army), Indoors, On the road, At home, Garrisons, Away and Knocked out. Each line shows level, health, food and wage a day, unpaid days and gear.",
          "- March with army: this soldier comes along when your hero travels. Stay here: they wait where they are. Follow me: a marching soldier steps up into the party at your side while there is room.",
          "- Make archer, and the like: promote a hired soldier with enough experience, for gold. Your own soldiers rise with their camp.",
          `- Wounded soldiers mend slowly while they rest in your town: about ${REST_HEAL_DAYS} days from nothing to full health, if they are fed. A Church, an infirmary or medicine is far quicker.`,
          "- Dismiss, then Really dismiss?: a hired soldier goes home for good; your own goes back to the village and the gear to the armoury.",
          "- Whole army: Follow, Hold or Charge gives everyone who follows or marches one order at once (F, H and C in adventure mode).",
        ],
      },
      {
        heading: "Food, wages and the pack",
        body: [
          "The top lines tell how many days of food and wages are left, then list each supply the army packed: how much, its use a day, the days it lasts and its load. Unpaid or unfed soldiers lose heart, and leave after a while.",
          "- Pack: Light, Full or Heavy. Heavy lasts more days, but an overloaded army is slower on the world map. Mules and wagons, bought under Towns, Caravans, carry more.",
          "- While the army is away a supply caravan leaves your nearest town each dawn. Hold caravans back keeps them home when the road is dangerous; Send caravans lets them go again.",
        ],
      },
      {
        heading: "Garrisons and boats",
        body: [
          "The + and \u2212 buttons set how many soldiers stay in each of your towns. They meet raiders there while you are away, and a town taken by force needs them, or its people leave and then rise.",
          "Your boats are listed with their crews, what the crews cost and what fishing brings in. Pay off crew lays a boat up; Take on (and the number) crews it again.",
        ],
      },
    ],
  },
  // server/src/boats.ts, ports.ts, sailing.ts, ferries.ts, barges.ts, seaVoyage.ts, seaFight.ts, crews.ts, locks.ts. The guide test
  // checks that every button of the Boats tab is named here.
  {
    id: "boats",
    title: "Boats",
    blurb: "Docks, ports, sailing, ferries, trade by water, voyages, crews, pirates, dangers of the sea and locks.",
    bindings: ["helm", "steer", "boatstab", "partyscreen", "campaign"],
    sections: [
      {
        heading: "Getting a boat",
        body: [
          "A Dock stands right beside a big river, a lake or the sea. Its boatwright twists rope and builds rowboats and fishing boats to order. A Shipyard, on the coast only, builds river barges and sea ships. A finished boat is moored at the shore beside its yard.",
          `Towns by big water are ports. In the Towns window (strategy view), the Boats tab lists what a port offers: Buy, or Hire with crew for ${BOAT_HIRE_DAYS} days.`,
          ...BOAT_KINDS.map((k) => { const b = BOATS[k]; return `- ${b.label}: carries ${b.seats} people or ${b.hold} goods; crew ${b.crew}; ${b.price} gold in a port.`; }),
        ],
      },
      {
        heading: "Sailing it yourself",
        body: [
          "Stand by a boat of yours and press E to take the helm. The walking keys steer it, and those of your followers beside you come along while there is room. Press E again close to land to step ashore.",
          "- Boats need deep water: a big river, a lake or the sea. With the current you are faster than against it.",
          "- White water is rapids: small boats may strike rocks, lose hull and cargo, and sink. A sea ship can't enter them. A damaged boat mends at a yard.",
          "- Every boat but the sea ship passes under bridges.",
        ],
      },
      {
        heading: "Orders in the Boats tab",
        body: [
          "- Send: the boat sails by itself to the harbour you choose, or to the far bank. Stop halts it where it is.",
          "- Trade: from a yard of yours a boat takes goods to a friendly port town, sells them and comes back with the gold. Call it home turns it round.",
          "- Ferry: the boat goes back and forth between here and there. Villagers, soldiers and, on big boats, carts use it by themselves whenever that way is shorter. Stop the ferry ends it.",
          "- Show moves the view to the boat.",
        ],
      },
      {
        heading: "Voyages",
        body: [
          "On the world map (Shift+M) a host goes by ship when sea ships or river barges with room for everyone lie idle near it and the way by water is clearly quicker, or the only one. The map then says by ship, and to which port. The ships stay where the host lands. A free barge also carries supplies to a host near the water.",
        ],
      },
      {
        heading: "Crews",
        body: [
          "The crew of each boat eats and is paid at dawn like your own soldiers; a hired boat's crew is in its price. The Army screen (Shift+P) lists every boat with its crew and what it costs.",
          "- Pay off crew lays a boat up at no cost. Take on a crew makes it ready again. Without a crew only a rowboat moves, with you at the oars.",
          "- A crew left without food or wages for days goes ashore by itself.",
          "- A fishing boat with a crew, moored at a yard of yours, brings in fish every day.",
        ],
      },
      {
        heading: "Pirates",
        body: [
          "Once you have boats, pirates come to the open sea. They rob a boat nobody defends. One with you or soldiers aboard they grapple: the two decks lie side by side and you fight across them as on land. Win, and their ship is yours, with the gold in its hold. Lose, and they take yours. They leave a strong ship alone, and keep away from towns.",
        ],
      },
      {
        heading: "Dangers of the sea",
        body: [
          "- Storms wear down any boat out on the open sea. Within 8 tiles of land, or on a lake or river, it is safe: you have a short while to get there.",
          "- Fire: in a fight with pirates, press E to loose fire arrows at their ship. If it burns down, its gold is lost, and the fire may jump to yours. Losing pirates may set yours alight. The more hands aboard, the sooner a fire is out.",
          "- Sharks circle rowboats and fishing boats and bite at the hull. Strike back when they come close, or make for land. A dead one is meat.",
          "- The sea serpent follows bigger boats far from land, oftener in a storm, first as a long shadow. Outrun it or reach the shallows, or it holds the ship fast until you fight it off. A dead one brings meat and gold.",
          "- When a boat goes down at sea you wash ashore hurt, and some of the soldiers aboard may drown.",
        ],
      },
      {
        heading: "Locks",
        body: [
          "A Lock, on the bank of a big river right beside rapids, is dear, but from then on every boat passes those rapids unharmed, sea ships too.",
        ],
      },
    ],
  },
  // server/src/constants.ts (SUPPLY_*, HUNGER_*, CARAVAN_*, FORAGE_*, CAMP_*, ROAD_SLOW), hostTravel.ts, steward.ts.
  {
    id: "campaign",
    title: "Campaign",
    blurb: "The world map: travelling with a host, supplies, caravans, foraging, camps and the steward at home.",
    bindings: ["campaign", "mapchoose", "mapclose", "tab", "partyscreen"],
    sections: [
      {
        heading: "The world map",
        body: [
          "Shift+M (or Map, World map) opens the world map from anywhere: the regions with their names and kind of land, your towns, the towns and camps you have sighted, bands on the march near you, your caravans and your camps. It is the same world you walk through, seen from far above.",
          "- Choose a region or a place, then Set out: your hero, followers and marching army travel there together, at the pace of the slowest. Those farther than 60 tiles from the hero stay behind.",
          "- Turn there sends a host on the road somewhere else; Halt here sets it down where it is. Look there shows the place in the strategy view.",
          "- Hills, woods and above all marsh are slower than open country. Over the sea the host needs ships (see Boats). You can't set out with enemies close by.",
          "- The world goes on meanwhile, and so do your towns.",
        ],
      },
      {
        heading: "Battles",
        body: [
          "Attack marches on a camp, a hostile town or a band you have sighted; a band is followed as it moves. A band at least half as strong as your host stops you on the road. The battle is fought on the ground of the region where you meet: your army goes at the gate and then the hearth of a camp, and you can give orders and fight yourself as in any other battle.",
        ],
      },
      {
        heading: "Supplies",
        body: [
          "Leaving home, the army packs food, ammunition, repair kits and medicine from your stores. The Army screen (Shift+P) and the strip on the map show how many days each lasts and the load against what the army can carry: more soldiers, pack mules, wagons and cellars carry more, and a quartermaster saves on everything.",
          "- Light, Full and Heavy set how much is packed. Over the full load the host is slower on the map.",
          "- Without ammunition archers do little harm; without repair kits gear wears down; without medicine the wounded don't mend.",
          "- Without food morale falls from the first dawn. From the second, some soldiers leave each day, hired ones first. From the fourth, those who stay starve.",
        ],
      },
      {
        heading: "Supply caravans",
        body: [
          "While the army is away, a supply caravan leaves your nearest town each dawn with what the pack lacks, and follows the host if it moves on. The map shows where it is, how long it needs and how likely a raid is: more on long roads and near camps, hostile towns and bands. A raided caravan is lost, and part of its food may end up in a camp near by, to be won back there. Hold caravans back on the Army screen keeps them at home.",
        ],
      },
      {
        heading: "Foraging",
        body: [
          "Forage here, on the map, sends the soldiers of a resting host out for four hours. How much they find goes by the land and the season: most in autumn, little in winter. A region runs bare and grows back over the days. The town of the region dislikes it, by as much as the button says; a region with a town of your own costs nothing. Call them back at any time and keep what they have.",
        ],
      },
      {
        heading: "Camps",
        body: [
          "Make camp builds one of wood where the host stands, away from home: tents, a palisade and a supply store that holds more than the army can carry. What you can't take along stays in the store until you are back.",
          "- Healer's tent: the wounded get well while the host is there, and Tend the wounded (or E beside the tent) lets you treat them yourself. Smithy: mends worn gear, using repair kits. Lookout: sees far around and warns of bands.",
          "- An empty camp falls apart in three days; under half, its healer, smithy and lookout are of no use until you Repair it. Leave soldiers there to keep it up. You can have three.",
        ],
      },
      {
        heading: "Weather and seasons",
        body: [
          "Rain leaves mud, and snow lies for a day or so: both slow the host, and caravans even more. Winter roads are slow even without snow, and soldiers away from home eat a quarter more. The map and the Army screen say how the roads are; the days left already count it.",
        ],
      },
      {
        heading: "The steward",
        body: [
          "A Keep hero left at home as steward (Hero menu, Companions) runs your towns once nobody of yours is within 100 tiles: repairs first, then what you asked for, and always leaving a reserve in the stores. A report comes each morning.",
          "- Industry: better workplaces, then homes. Army: soldiers for the garrison, weapons and armour, better camps. Taxes: half a gold for each working adult a day, for 8 happiness. Repairs only: nothing else.",
          "- Ask the steward what the town needs most (food, workers, houses, materials, or the next goal on the goal card): the answer comes from the stores as they stand.",
          "- Give the order in the Party panel, or just tell the steward in talk; the steward repeats it back, and a yes settles it.",
        ],
      },
    ],
  },
  {
    id: "party",
    title: "Your party",
    blurb: "Followers who walk with your hero, go indoors with you, and are knocked out instead of killed.",
    bindings: ["select", "box", "quickorders", "partyfollow", "order"],
    sections: [
      {
        heading: "Who comes along",
        body: [
          `In adventure mode you play your hero and nobody else: your troops follow and fight by their stance, without being clicked. Three keys order them all at once: F Follow, H Hold, C Charge; the sign beside your hero shows which stands. To choose who comes along, open strategy mode (Tab), select soldiers or Keep heroes and press Join hero: up to ${FOLLOW_MAX} of them follow your hero at your pace in a loose formation, fight anything that attacks you or comes near, and catch up if you ride ahead. Press it again (it then reads Leave hero), or give them a move order, to send them back. A Keep hero's tab in the hero sheet has the same switch. The rest of your army marches behind them as regiments: hire past a full party, or press March with army on the party screen (Shift+P); army orders such as Hold and Charge reach the followers and the regiments alike.`,
        ],
      },
      {
        heading: "Indoors",
        body: [
          `Followers within ${FOLLOW_ENTER_TILES} tiles of the door come into buildings with you: houses, the tavern, upstairs, bandit camps, caves, ruins and down the levels of a mine. In hostile places they fight beside you, and one badly hurt falls back to the door. At most ${INDOOR_PARTY_MAX} go in with you; the rest of your army waits at the entrance and falls in behind you when you come out.`,
        ],
      },
      {
        heading: "Knocked out, revived at a Church",
        body: [
          `A follower brought to 0 health is not killed: it is knocked out and carried to your nearest Church (or waits for you to build one). Stand at or inside one of your Churches (within ${FOLLOW_REVIVE_RANGE_TILES} tiles) and press Revive in the Church's panel or the hero sheet's Party box: ${FOLLOW_REVIVE_GOLD} gold. It stands up beside you and rejoins the party if there is room.`,
          `A revived follower is recovering for ${FOLLOW_RECOVER_DAYS} days: ${pct(FOLLOW_REVIVE_HP_MULT)} of its health and ${pct(FOLLOW_REVIVE_DAMAGE_MULT)} of its damage. Soldiers who are not following you die as before.`,
        ],
      },
    ],
  },
  {
    id: "interiors",
    title: "Interiors, caves and mines",
    blurb: "Going inside buildings, the inn, homes, camps, caves, ruins and the layered Mine.",
    bindings: ["interact", "enter", "sneak", "exit", "light", "guard"],
    sections: [
      {
        heading: "Going in",
        body: [
          "Press E at a door (a house, hall, church, tavern, camp, cave, ruin or mine) to go in. Inside you walk and fight as outside; chests can be opened, and some buildings have an upper floor up the stairs. Walk onto the exit mat, or press Esc beside it, to leave.",
          "In your own house or hall, Decorate home picks one of ten styles.",
        ],
      },
      {
        heading: "The inn",
        body: [
          `A tavern keeper sells a rumour (${INN_RUMOUR_GOLD} gold: the nearest camp, town or iron seam appears on your minimap) and a night's rest (${INN_REST_GOLD} gold: rest and energy to full, and a meal).`,
        ],
      },
      {
        heading: "Camps, caves and ruins",
        body: [
          "In a camp or a ruin the prison warden stands by the cages with the keys of the cages and the storeroom: his name says so. Beat him and he drops them, or press Z to sneak, come up beside him in the dark and press E to pick his pocket. A clumsy hand wakes him and those near him.",
          "Hostile interiors have guards and loot. Pitch barrels explode (walls stop the blast), and a signal brazier calls reinforcements unless you break it first. Contracts from the journal send you into them (see Keep heroes and expeditions).",
        ],
      },
      {
        heading: "Quarry and Mine",
        body: [
          "A Quarry goes on plain grey stone; its rock outcrops give stone. A Mine goes on an iron ore outcrop (the rust-streaked one) and needs a Quarry and a stone pickaxe.",
          `The Mine has ${MINE_LAYERS} levels, each a layer you reach down the shaft (${Array.from({ length: MINE_LAYERS }, (_, i) => `level ${i + 1}: ${mineLayerResourcesText(i + 1).toLowerCase()}`).join("; ")}). Each new level opens infested: clear the monsters (deeper is deadlier) before its miners can work. Press E at a mineral outcrop to mine one ore yourself (the level's pickaxe must be in store); it grows back after a day. Deep levels need props, vents and a pump, and can cave in or flood.`,
        ],
      },
    ],
  },
  {
    id: "village",
    title: "Villagers",
    blurb: "Every villager's opinion of you, their requests, friends and rivals, romance and weddings, holding court, festivals, the town crier and tavern talk.",
    bindings: ["interact", "dialogue", "journal", "talkclick"],
    sections: [
      {
        heading: "Moods",
        body: [
          `Apart from what they think of you, every villager has a mood from 0 to 100 (${MOOD.base} is ordinary). Click a name in the Work window for their card: it lists each thing that lifts or lowers it: a fine meal, a good or warm bedroom, fine decor, a friend close by, work they love, a wedding; or no home, a cold house, sickness, a friend killed.`,
          `At ${MOOD.low} or lower they work ${Math.round((1 - MOOD.lowWork) * 100)}% slower and want to be left alone; after ${MOOD.leaveDays} dawns at ${MOOD.leave} or lower they leave. At ${MOOD.high} or higher they have a short burst of faster work, and now and then make a better piece.`,
          "Dishes left over after the soldiers eat at dawn feed your villagers, four to a pot. Sharing a meal yourself uses a dish if you have one.",
        ],
      },
      {
        heading: "Opinions",
        body: [
          `Every villager has a trait and an opinion of your hero from ${VILLAGE.OPINION_MIN} to ${VILLAGE.OPINION_MAX}: Devoted (${VILLAGE.DEVOTED_AT}+), Friendly (${VILLAGE.FRIENDLY_AT}+), Neutral, Wary (below ${VILLAGE.WARY_BELOW}) or Resentful (${VILLAGE.RESENTFUL_AT} and below). Click a villager for their card: trait, opinion and the last things you did that stuck.`,
          ...VILLAGER_TRAITS.map((t) => `- ${TRAIT_LABEL[t]}: ${TRAIT_HELP[t]}`),
          `Raise it with gifts (E, then Give a gift: ${VILLAGE.GIFT_GOLD} gold or ${VILLAGE.GIFT_GOODS_QTY} goods, once a day), by saving them from an enemy (+${VILLAGE.RESCUE_OPINION}) and by doing what they ask (+${VILLAGE.REQUEST_DONE_OPINION}). Losing their house, workplace or family hurts it. A Resentful villager avoids you, and one at ${VILLAGE.LEAVE_AT} for ${VILLAGE.LEAVE_DAYS} dawns leaves the colony. A brave, Devoted villager may join your fight.`,
        ],
      },
      {
        heading: "Requests",
        body: [
          `A gold "!" over a villager means a favour to ask (at most ${VILLAGE.REQUEST_MAX} open): fetch some goods, hunt raiders or beasts, clear a nearby camp, or repair their home. Talk to them or open Journal (J) > New leads to accept or decline. Accepted ones show progress, days left and a map marker; the reward is gold, goods or a lesson in a skill.`,
        ],
      },
      {
        heading: "Friends and rivals",
        body: [
          "Villagers who share a home, a workplace or a fight become friends; some pairs become rivals. Friends pass on what you did for one of them; a gossip tells the neighbours. A dead friend is mourned.",
        ],
      },
      {
        heading: "Romance and weddings",
        body: [
          `Close friends may become sweethearts (a heart over them). After ${VILLAGE.SWEETHEART_DAYS}+ days, with a strong bond and a colony at least ${VILLAGE.MARRY_MIN_HAPPINESS}% happy, they marry: family and friends gather at your Church (or the Town Center hall), and you can walk in and watch (+${VILLAGE.WEDDING_HERO_OPINION} from the couple). Married couples share a home and have children.`,
          `Your hero can court one of your own people once they are Friendly (${VILLAGE.COURT_MIN_OPINION}+): spend time and give gifts (${COURT_NEEDED} courtship points), then propose at ${VILLAGE.PROPOSE_MIN_OPINION}+; the priest's ceremony costs ${CEREMONY_FEE} gold. Neglect a spouse for ${VILLAGE.SPOUSE_NEGLECT_DAYS} days and their opinion drops.`,
        ],
      },
      {
        // COURT-2026-11-29.md; server/src/court.ts.
        heading: "Holding court",
        body: [
          `Every ${COURT.INTERVAL_MIN_DAYS}-${COURT.INTERVAL_MAX_DAYS} days two of your villagers bring a dispute before you: a field boundary, theft from the granary, the smith wanting first pick of the iron, an inheritance, a broken betrothal, a brawl, a debt, livestock in the crops, a poacher, a widow's house or the Church's tithe. It appears in your journal (J) with a marker on your Town Center. There must be at least ${COURT.MIN_PARTIES} grown villagers and a Town Center.`,
          `Go into your hall (the Town Center or the Keep) and press E at the high seat. The case names both sides, their trait and how they feel about you; each of the 2-3 rulings says in plain words who it pleases or angers, what it costs or brings to the stores and how it will make you look. Friends, family and rivals of the two hear of it; a greedy villager hates losing goods, a devout one likes the Church to have its part, a brave one respects a firm hand, and a gossip spreads the word. The crier calls your ruling. Leave a case unheard for ${COURT.LAPSE_DAYS} days and it lapses: both sides resent it.`,
          "Your rulings build a reputation on three counts, shown under Family (hero sheet). It fades slowly, and each count does a little:",
          ...COURT_AXES.map((a) => `- ${COURT_AXIS_LABEL[a]}: ${COURT_AXIS_HELP[a]}.`),
        ],
      },
      {
        // FESTIVALS-2026-11-30.md; server/src/festivals.ts.
        heading: "Festivals and market days",
        body: [
          "Click your Town Center, Castle or Keep: the Festivals row calls a festival at your hall. One festival a season; it costs food (grain, meat and fruit, the fullest first), wood or gold, never during a raid. Props go up around the hall while it runs and come down after; the crier calls it, and its outcome.",
          ...FESTIVAL_KINDS.map((k) => `- ${FESTIVALS[k].label} (${festivalCostText(FESTIVALS[k].cost)}): ${FESTIVALS[k].blurb}`),
          `When it ends every villager thinks better of you (a greedy one likes a market, a devout one the midwinter fire, a brave one a contest), the colony is happier for a few days, and a newcomer may come and stay if there is a free bed.`,
          `Contests are decided at the end from real strength: damage, health, armour and weapons, bows, levels and skills, with some luck. The colony's best (up to ${FESTIVAL.CONTEST_FIELD}) enter; switch "Hero enters contests" on to compete yourself, and play your part in the hall's panel while it runs. A villager who wins is proud of it; if you win, everyone cheers and the purse goes back to the stores.`,
          "On market day the hall's Trade button opens the visiting traders' stalls: better prices than any neutral town, until the market ends.",
        ],
      },
      {
        // CRIER-2026-11-29.md; server/src/crier.ts, server/src/rumours.ts.
        heading: "The town crier",
        body: [
          `The crier calls the colony's news as an italic, double-bordered toast ("The crier calls: ...") and writes it in the Chronicle: at dusk, the raid coming tonight and the day's news (who was born, wed, mourned, left or arrived) in one call; at dawn, how the night's raid went and who was lost; and whenever the threat level rises or falls. At most one call every ${CRIER_GAP_SECONDS} seconds, and calls of one kind waiting together are merged.`,
          "Settings > Town crier calls turns the crier's toasts off; the Chronicle still keeps every call.",
        ],
      },
      {
        heading: "Keeping a tavern",
        body: [
          "Your taverns (Hero menu) is where you run one. Every tavern of your own works, in your town or alone by a road, and a town's keeper will sell theirs: ask them, or buy it from the window at its door. Build one beside you on any free ground no town claims.",
          "Guests come from the people living near by and the roads close to the door; an enemy camp near by scares half of them away. Each dawn the evening is settled: what guests paid, less the food and the wages.",
          "You choose the prices, the menu and the staff. Serving hands serve more guests, a cook is needed for the better menus, a bard draws more in. Guests turned away and dear prices for plain food cost you your good name; a good name brings more guests.",
          "Work a shift cooks an evening yourself: tips at once, more takings at dawn and a better name. A town that turns hostile shuts your tavern there until it forgives you.",
        ],
      },
      {
        heading: "Tavern talk",
        body: [
          `Ask a tavern patron "Any trouble on the roads?" for news of the real world near you: a camp and how strong it is, camps within a day's walk, a settlement or one under siege, iron or gold in the rocks, a cavern with ore and loot, a trade wagon on the road, a prowling wolf pack or bandits, and the colony's own sweethearts and feuds. The place named is revealed on your minimap. The talk is fresh each day and again in the evening.`,
          "The Chronicle also tells what happens elsewhere: towns besieged, fallen or at war with each other, peace made, caravans lost. Half a day later your villagers have heard it (ask for news) and so has the tavern.",
          `About ${Math.round(RUMOUR_WRONG_SHARE * 100)}% of tavern talk is wrong: stale or exaggerated (a weakened camp told as strong, iron told as gold, a cavern long picked clean). It only ever overstates, so going to look costs you the walk. The innkeeper's paid rumour (${INN_RUMOUR_GOLD} gold) is always true.`,
        ],
      },
    ],
  },
  {
    // FARMING-2026-11-30.md; shared/src/cooking.ts, server/src/cooking.ts.
    id: "garden",
    title: "Garden and kitchen",
    blurb: "Your own garden plots, crop quality, rare seeds, and cooking dishes that give timed buffs.",
    bindings: ["tool", "usetool", "herosheet"],
    sections: [
      {
        heading: "Your garden",
        body: [
          "Till open ground outside your growing zones with the hoe: that tile is your own garden plot. Villagers never touch it. Sow, water and harvest it yourself with the hotbar tools.",
          `Garden harvests have a quality: Poor, then Good if you manured the tile, and Fine if your farming skill is level ${GARDEN.fineSkill} or more as well. Colony fields always give Poor. Good or Fine wheat and hemp give more grain and cloth. Hops and rare crops go into your stores at their grade.`,
          `Rare crops grow only in your garden: ${RARE_CROPS.map((c) => CROP_LABEL[c].replace(" (rare)", "")).join(", ")}. Their seeds are in chests and caches in caves, ruins and bandit camps, and traders sell them (in a town's Trade panel, or at your hall on market day, about ${GARDEN.seedPrice} gold each). A Fine rare harvest gives you one seed back. Press the seed bag's key again to switch which seed you sow.`,
        ],
      },
      {
        heading: "Cooking and meal buffs",
        body: [
          "Open the hero sheet (the Inventory button): the Kitchen under your pack lists the dishes. To cook, stand at a hearth: in your hall or a house, or inside a Keep, Bakery or Smokehouse. The dish takes the grade of the garden produce used (the best first). Eat a dish from the Kitchen to get its buff.",
          ...DISH_IDS.filter((id) => KNOWN_DISHES.includes(id)).map((id) => `- ${DISHES[id].label} (${dishCostText(DISHES[id])}): ${mealEffectText(DISHES[id].buff, 1)} (Poor), up to ${mealEffectText(DISHES[id].buff, 3)} (Fine).`),
          `The recipe book: there are ${DISH_IDS.length - KNOWN_DISHES.length} more dishes from common goods. The Kitchen gives a hint for each. Put two or three goods in the pot at a hearth and try: the right ones make the dish and write it down, the wrong ones are wasted, one of each.`,
          `The Bakery cooks the dishes in your book too, once there is bread enough. Every dawn one pot feeds ${TROOP_MEAL_SOLDIERS} soldiers for the day: they hit harder or stand firmer, by the dish. The last pot of each dish stays for you.`,
          "The Tavern cooks from the same book, but only for its lodgers: it uses goods you can spare and the guests pay well. It gives your own people nothing but the gold.",
          `Vegetables grow in Growing zones, each in its own season: ${(["peas", "turnip", "pumpkin"] as const).map((c) => `${CROP_LABEL[c].split(" (")[0].toLowerCase()} in ${cropSeasonLabel(c).toLowerCase()}`).join(", ")}. Your hero can sow them too, from the vegetable itself.`,
          "Buffs show under your health and stamina with the time left, and last across a save. Eating the same kind again starts its timer over and keeps the better grade.",
        ],
      },
    ],
  },
  {
    id: "world",
    title: "Clans, settlements and trade",
    blurb: "Clans, the human settlements, relations, trade, wagons, help quests and vassals.",
    bindings: ["interact", "dialogue", "talkclick", "info"],
    sections: [
      {
        heading: "Clans",
        body: [
          "Players pick a clan on the main menu. Everyone in one clan shares its stock, buildings, people, army and goals; other clans keep their own.",
        ],
      },
      {
        heading: "Settlements and relations",
        body: [
          `Human settlements (hamlets, villages and towns with a keep) each hold a relation with your clan: ${list(["hostile", "wary", "neutral", "friendly", "allied", "vassal"].map((t) => RELATION_TIER_NAMES[t as keyof typeof RELATION_TIER_NAMES]))}. Trading with them, killing monsters near their walls and clearing camps nearby raise it; attacking them lowers it.`,
          "To take a town, beat its guards, bring down its keep and rebuild it: its houses, shops, fields and walls are yours, its stores too, and about half its people stay at their work. Then hold it: for six days it needs a few soldiers (the Army window says how many under Garrisons). Each dawn with too few, people leave; the third time it rises and you lose it.",
          "Towns > Diplomacy (strategy view) is where you deal with a town by word: send a gift, pay it tribute, demand tribute from a weaker one, ask for work, declare war or sue for peace. Passive towns like gifts and tire of war within days. Aggressive towns like regular tribute, take a weak demand as an insult, and at war send hired blades against you every second day.",
          "Talk to the Elder at a settlement's keep to trade, offer help, give a gift or ask for an alliance; the priest gives quests, and villagers share rumours that mark camps and towns on your minimap.",
        ],
      },
      {
        heading: "Trade, wagons and quests",
        body: [
          "Trade with a settlement through its Elder or its trader: they deal in every good, but ask about a quarter more and pay about a quarter less than the worker who makes it.",
          "Prices follow what a town holds: a good it has little of is dear, one it makes itself or is piled high with is cheap, and each unit you trade moves the price. Buying and selling back in one town always loses; carry goods from where they are plentiful to where they are scarce.",
          "In strategy mode Town, Towns and trade lists every town you have discovered. Trade there while your hero or a soldier stands at its walls; elsewhere you see the prices as you last found them, what you paid for your goods and the best price seen elsewhere. Its Caravans tab sets where each Trading Post wagon goes and what it carries.",
          "Every worker keeps a store. Talk to a smith at the forge, a baker, tailor or brewer at their counter, or a farmer, shepherd, hunter, miner or other villager about town, and choose \"Let me see your wares.\": the store panel opens beside the talk. Pick a quantity and buy their own trade's goods, sell them what their trade uses, or buy the ware of the day and the specials that change every few days (highlighted; the best only for someone they like). Prices get better with your relation to the settlement, their opinion of you (it grows as you trade) and your Trading skill. Once a day you may haggle with each of them: Speech, Trading and their opinion decide it; a win means better prices until tomorrow, a loss sours them a little. What you buy goes into your pack; what you sell comes out of it. Workers trade by day; at night only the tavern keeper does.",
          "With typed talk on, plain words do the same as the buttons: \"show me your wares\", \"that is too dear\" (a haggle, once a day; a good reason helps a little), \"an ale, please\", \"a bed for the night\". Press Enter with nothing typed to walk on while you talk, and Enter again to type. A villager you lend a hand walks with you to their work first.",
          "Each worker has their own shelf, refilled every morning from the settlement's stock (the town hall sells from that stock too). After a raid or a siege the shelves stay empty for a day; in winter crops are short; without iron and wool the smith and tailor make less.",
          "Your own workers keep stores too. Click their workplace and press Store: choose which goods and wares are for sale, how much to keep in stock (by default food, building materials and tools are kept back; weapons and armour are never sold) and whether prices are Cheap (sells fast), Fair or Dear (more gold, sells slowly). By day folk from nearby settlements that are at least Neutral toward you walk over from their town, look round a few stores, pay gold into your treasury and walk home (your gates on auto open for them; a gate you set to closed turns them away): more of them with better relations, a road at your Town Center, a festival or market day and a good tavern. None come at night or during a raid. The heroes of other clans can buy at your stores the same way, and you at theirs. You never buy from your own people: take from your stockpile instead.",
          "Visitors who come late or from far away take a room at your tavern (2 rooms per tavern level) and stay the night: each night pays gold at dawn, more with a meal (bread, meat or grain) and a mug of ale from the tavern's shelf. A better tavern with food and ale keeps them longer, and they shop again in the morning before they leave. A trader wagon sent to one of your own Town Centers sells its goods to your own people for gold (the goods are used up there). The Quests button lists settlements' requests for help: defend them tonight, clear a camp, deliver goods.",
        ],
      },
      {
        heading: "Vassals",
        body: [
          "A settlement whose relation reaches 100, while your army is at least as strong as theirs, swears fealty. A vassal pays tribute and answers a call to arms. It breaks free if the relation falls too low, it grows stronger than you, or it falls.",
        ],
      },
    ],
  },
  {
    id: "keep",
    title: "Keep heroes and expeditions",
    blurb: "Recruiting heroes at the Keep, their gear and levels, contracts, and the personal companion.",
    bindings: ["info", "herosheet", "journal", "partyfollow"],
    sections: [
      {
        heading: "Keep heroes",
        body: [
          `The Keep (one per settlement, needs a level-2 Town Center) recruits heroes: ${list(HERO_CLASSES.map((c) => HERO_CLASS_LABEL[c]))}. Each Keep level holds one more. Heroes are soldiers you command, with their own level, gear and spells (their tab in the hero sheet); they can follow you as part of your party.`,
          `A fallen Keep hero returns at the next dawn or dusk if you pay its fee. A Keep hero following you is knocked out instead, and revived at a Church (${FOLLOW_REVIVE_GOLD} gold).`,
        ],
      },
      {
        heading: "Expeditions",
        body: [
          `The journal (J) holds the long stories and ${CONTRACTS.length} short contracts: rescues, recoveries, hunts, sabotage, reopening a mine and investigations. Each has a main and an optional objective and a marker; report back to the giver for gold and a choice of gear with a trade-off (see the item tooltip).`,
          `After Hesta's missing apprentice, you can hire one companion for gold: a ${COMPANIONS.map((c) => c.label.toLowerCase()).join(", a ").replace(/, a ([^,]*)$/, " or a $1")}. A companion is never killed: hurt to 0 it is recovered at Hesta's forge after a day.`,
        ],
      },
    ],
  },
];

export const TOPIC_BY_ID: ReadonlyMap<string, GuideTopic> = new Map(TOPICS.map((t) => [t.id, t]));
