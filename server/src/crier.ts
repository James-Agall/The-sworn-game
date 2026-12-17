import {llm} from './llm/client.js';
import { addTiding } from "./tidings.js";
import { townCentersOfClan } from "./clans.js";
import {phraseNarration} from './llm/narration.js';
// crier.ts: the town crier (CRIER-2026-11-29.md; tuning and text in shared/src/crier.ts). The colony's news called
// out as a distinctive toast to the clan's players ("The crier calls: ...", event category "crier", mutable on the
// client) plus a Chronicle line (kind "crier").
//
// API for other features (the court will use the "ruling" kind):
//   crierAnnounce(clan, kind, text, opts?) -> boolean
//     clan  the clan id whose players hear it (0 in a one-clan game)
//     kind  a CrierKind. birth / death / wedding / leaving / arrival are the day's village news: gathered and
//           called once at dusk as one digest. Every other kind (raidForecast, raidOutcome, threat, ruling) is called
//           at the next crier slot: at most one call per clan every CRIER_GAP_SECONDS; calls of one kind waiting
//           meanwhile are merged into one (a waiting "threat" call is replaced by the newer one).
//     text  the news, without the "The crier calls: " prefix (added here), e.g. "By order of the court, Wat the
//           miller is fined 10 gold for short weight"
//     opts.subject  the name the digest lists (news kinds; default: the text)
//     opts.key      a dedupe key: a second call with a key heard in the last CRIER_KEY_DAYS days is dropped
//     opts.at       a tile for the Chronicle line
//   Returns false when the call was dropped as a duplicate.
// Called from sim.ts every tick: updateCrier() (once a second) runs the dusk forecast + digest, the dawn raid outcome,
// threat level changes, and delivers the next waiting call.
import { TICK_RATE, type ServerMessage } from "@colony/shared/protocol";
import {
  CRIER_GAP_SECONDS, CRIER_KEY_DAYS, CRIER_PREFIX, crierDigestText, crierMergedText, crierNameList, isCrierNewsKind,
  type CrierKind, type CrierNewsItem,
} from "@colony/shared/crier";
import { RAID_FORECAST_FACTION_LABEL } from "@colony/shared/raidForecast";
import { GAME_DAY_TICKS } from "./constants.js";
import {heroProfileOf,grantRelic} from "./heroes.js";
import {welcomeImmigrant} from "./people.js";
import {tileIndicesOf} from "./chunks.js";
import {damageBuilding,structureHp} from "./combat.js";
import {TileType} from "@colony/shared/protocol";
import {players, state} from "./state.js";
import { chronicle } from "./chronicle.js";
import { forEachClan,clanById,clanIdAtIndex,withClan } from "./clans.js";
import { ownerAt,isNightNow } from "./tiles.js";
import { isDuskNow } from "./structures.js";
import { bloodRaidStillFighting,isEarlyRaidDay,nightlyRaidActive,raidForecastNow } from "./raids.js";
import { threatInfo, threatSnapshot } from "./threat.js";

// kind "digest": the dusk digest of the day's village news.
interface Pending { kind: CrierKind | "digest"; texts: string[]; at?: { x: number; y: number } }
interface News extends CrierNewsItem { at?: { x: number; y: number } }
interface ClanCrier {
  // Calls waiting for the next slot (one entry per kind), the earliest tick of the next call.
  queue: Pending[];
  nextTick: number;
  // Today's village news (called at dusk) and the dedupe keys heard (key -> cycleTick).
  news: News[];
  heard: Record<string, number>;
  // The threat level last called (undefined: not read yet; the first read is silent).
  threatLevel?: number;
  // The day index whose evening was handled (forecast + digest); a raid was forecast for tonight; who died since.
  eveningDay: number;
  raidPending: boolean;
  nightDead: string[];
  nightLosses: number;
}
const byClan = new Map<number, ClanCrier>();
// The last calls delivered (tests, debugging): newest last.
const log: { clan: number; kind: CrierKind | "digest"; text: string; tick: number }[] = [];
const LOG_MAX = 60;

const dayIndex = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);
function crierOf(clan: number): ClanCrier {
  let c = byClan.get(clan);
  if (!c) {
    c = { queue: [], nextTick: 0, news: [], heard: {}, eveningDay: -1, raidPending: false, nightDead: [], nightLosses: 0 };
    byClan.set(clan, c);
  }
  return c;
}

export function crierAnnounce(clan: number, kind: CrierKind, text: string, opts: { subject?: string; key?: string; at?: { x: number; y: number } } = {}): boolean {
  const c = crierOf(clan);
  if (opts.key) {
    const t = c.heard[opts.key];
    if (t !== undefined && state.cycleTick - t < CRIER_KEY_DAYS * GAME_DAY_TICKS && state.cycleTick >= t) return false;
    c.heard[opts.key] = state.cycleTick;
  }
  if (isCrierNewsKind(kind)) {
    if (kind === "death" && c.raidPending) {
      // A death in a forecast raid's night: named in the dawn outcome instead.
      c.nightDead.push(opts.subject ?? text);
      return true;
    }
    c.news.push({ kind, text, ...(opts.subject ? { subject: opts.subject } : {}), ...(opts.at ? { at: opts.at } : {}) });
    return true;
  }
  const q = c.queue.find((p) => p.kind === kind);
  if (q && kind === "threat") q.texts = [text];
  else if (q) q.texts.push(text);
  else c.queue.push({ kind, texts: [text], ...(opts.at ? { at: opts.at } : {}) });
  return true;
}

// combat.ts: any of the clan's units died (named or not): counted for the dawn raid outcome.
export function crierNoteLoss(clan: number) {
  const c = crierOf(clan);
  const raid=clanById(clan).progress.bloodRaid;if(raid)raid.losses++;
  if (c.raidPending) c.nightLosses++;
}

let narrationSeq=0;
function deliver(clan: number, kind: CrierKind | "digest", text: string, at?: { x: number; y: number }) {
  const recipients=Array.from(players.values()).filter(p=>(p.clan??0)===clan&&p.socket.readyState===p.socket.OPEN);
  const llmId=llm.getMode()==='talk'&&recipients.length?`crier:${++narrationSeq}`:undefined;
  const msg: ServerMessage = { type: "event", category: "crier", text: CRIER_PREFIX + text,...(llmId?{llmId}:{}) };
  const payload = JSON.stringify(msg);
  for (const p of recipients) p.socket.send(payload);
  chronicle("crier", text, at);
  const entry={ clan, kind, text, tick: state.cycleTick };log.push(entry);
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
  if(llmId)void phraseNarration(text,{rows:[{act:'crier_call',name:'Town crier',role:'crier',facts:[text,`Code has already selected and delivered this ${kind} event. Do not change the news or its outcome.`]}],current:()=>log.includes(entry)}).then(line=>{
    if(!line||llm.getMode()!=='talk'||!log.includes(entry))return;
    const update=JSON.stringify({type:'event',category:'crier',text:CRIER_PREFIX+line,llmId,llmUpdate:true});
    for(const p of recipients)if(players.get(p.id)===p&&(p.clan??0)===clan&&p.socket.readyState===p.socket.OPEN)p.socket.send(update);
  });
}

function forecastText(clan: number): string | null {
  const f = raidForecastNow(clan);
  if (!f) return null;
  const who = f.factions.map((id) => RAID_FORECAST_FACTION_LABEL[id] ?? id).join(" and ") || "raiders";
  const from = f.edges.length ? ` from the ${f.edges.join(" and ")}` : "";
  return `Raiders march on us tonight: a ${f.band} band of ${who}${from}. Man the walls and bar the doors!`;
}

function evening(clan: number, c: ClanCrier, day: number) {
  c.eveningDay = day;
  const f = forecastText(clan);
  if (f && crierAnnounce(clan, "raidForecast", f + (c.news.some(n => n.kind === "death") ? " Recent losses have thinned our ranks." : ""), { key: `raidForecast:${day}` })) {
    c.raidPending = true;
    c.nightDead = [];
    c.nightLosses = 0;
  }
  if (c.news.length) {
    const items = c.news;
    c.news = [];
    c.queue.push({ kind: "digest", texts: [crierDigestText(items)], ...(items.length === 1 && items[0].at ? { at: items[0].at } : {}) });
  }
}

function dawn(clan: number, c: ClanCrier, day: number) {
  c.raidPending = false;
  const lost = c.nightDead.length
    ? `; we lost ${crierNameList(c.nightDead)}${c.nightLosses > c.nightDead.length ? ` and ${c.nightLosses - c.nightDead.length} more` : ""}`
    : c.nightLosses > 0 ? `; we lost ${c.nightLosses} of our own` : ", and without loss";
  const text = nightlyRaidActive(clan) && withClan(clanById(clan), () => isEarlyRaidDay(day - 1))
    ? `Dawn, and the raiders turn for home${lost}.`
    : nightlyRaidActive(clan)
    ? `Dawn, and raiders still lurk near the walls${lost}. Stay watchful!`
    : `The night's raiders are beaten back${lost}. Dawn breaks over the colony!`;
  crierAnnounce(clan, "raidOutcome", text, { key: `raidOutcome:${day}` });
  const home = townCentersOfClan(clan)[0];
  if (home) addTiding(clan, "raid", `raid:${day}`, `Raiders came at us in the night${lost.replace(/[.!]+$/, "")}.`, home);
  c.nightDead = [];
  c.nightLosses = 0;
}

function checkThreat(clan: number, c: ClanCrier) {
  const level = threatInfo(clan).level;
  if (c.threatLevel === undefined) {
    c.threatLevel = level;
    return;
  }
  if (level === c.threatLevel) return;
  const up = level > c.threatLevel;
  c.threatLevel = level;
  const t = threatSnapshot(clan);
  const text = up ? `The roads grow more dangerous: ${t.line.toLowerCase()} (threat: ${t.label})` : `The land grows calmer: ${t.line.toLowerCase()} (threat: ${t.label})`;
  crierAnnounce(clan, "threat", text, { key: `threat:${level}:${dayIndex()}` });
}

function flush(clan: number, c: ClanCrier) {
  if (!c.queue.length || state.cycleTick < c.nextTick) return;
  const p = c.queue.shift()!;
  deliver(clan, p.kind, crierMergedText(p.texts), p.at);
  c.nextTick = state.cycleTick + CRIER_GAP_SECONDS * TICK_RATE;
  for (const [k, t] of Object.entries(c.heard)) if (state.cycleTick - t >= CRIER_KEY_DAYS * GAME_DAY_TICKS || t > state.cycleTick) delete c.heard[k];
}

// sim.ts, every tick: the crier's work once a second.
export function updateCrier() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  const day = dayIndex();
  const night = isNightNow();
  const dusk = isDuskNow();
  forEachClan((clan) => {
    const c = crierOf(clan.id);
    if ((dusk || night) && c.eveningDay !== day) evening(clan.id, c, day);
    else if (!dusk && !night && c.raidPending && c.eveningDay !== day) dawn(clan.id, c, day);
    const raid=clan.progress.bloodRaid;
    if(raid && day>raid.day && !night){
      delete clan.progress.bloodRaid;
      if(!bloodRaidStillFighting(clan.id,raid)){
        for(const p of players.values())if(p.clan===clan.id)grantRelic(heroProfileOf(p),"Blood Night");
        if(!raid.losses)for(let i=0;i<2;i++)if(!welcomeImmigrant(undefined,"sheltered after Blood Night"))break;
        chronicle("crier","Blood Night ended. The defenders claimed the spoils.");
      }else{
        for(const i of tileIndicesOf(TileType.House)){if(ownerAt(i)!==0 || clanIdAtIndex(i)!==clan.id)continue;const x=i%state.WORLD_TILES_X,y=Math.floor(i/state.WORLD_TILES_X),s=structureHp(x,y);
          if(s && s.hp>1){damageBuilding(x,y,Math.min(s.hp-1,Math.ceil(s.max*(raid.theme==="arson"?.5:.2))));chronicle("crier","Raiders burned a cottage. Its residents can repair it.",{x,y});break;}}
      }
    }
    checkThreat(clan.id, c);
    flush(clan.id, c);
  });
}

export function crierLog(): readonly { clan: number; kind: CrierKind | "digest"; text: string; tick: number }[] {
  return log;
}
// Tests: the clan's waiting calls and today's news.
export function crierPending(clan = 0) {
  const c = crierOf(clan);
  return { queue: c.queue.map((p) => ({ kind: p.kind, texts: [...p.texts] })), news: c.news.map((n) => ({ ...n })), raidPending: c.raidPending };
}

export function crierForSave() {
  return {
    clans: Array.from(byClan, ([id, c]) => ({
      id, queue: c.queue.map((p) => ({ ...p, texts: [...p.texts] })), nextTick: c.nextTick, news: c.news.map((n) => ({ ...n })),
      heard: { ...c.heard }, threatLevel: c.threatLevel, eveningDay: c.eveningDay, raidPending: c.raidPending,
      nightDead: [...c.nightDead], nightLosses: c.nightLosses,
    })),
  };
}

// Older saves (no `crier`): an empty crier; this evening is handled as usual, the threat level is read silently.
export function restoreCrier(saved: ReturnType<typeof crierForSave> | undefined) {
  byClan.clear();
  log.length = 0;
  for (const s of saved?.clans ?? []) {
    if (typeof s?.id !== "number") continue;
    byClan.set(s.id, {
      queue: Array.isArray(s.queue) ? s.queue.filter((p) => p && Array.isArray(p.texts)).map((p) => ({ ...p, texts: [...p.texts] })) : [],
      nextTick: Number(s.nextTick) || 0,
      news: Array.isArray(s.news) ? s.news.map((n) => ({ ...n })) : [],
      heard: s.heard && typeof s.heard === "object" ? { ...s.heard } : {},
      threatLevel: typeof s.threatLevel === "number" ? s.threatLevel : undefined,
      eveningDay: typeof s.eveningDay === "number" ? s.eveningDay : -1,
      raidPending: !!s.raidPending,
      nightDead: Array.isArray(s.nightDead) ? [...s.nightDead] : [],
      nightLosses: Number(s.nightLosses) || 0,
    });
  }
}
