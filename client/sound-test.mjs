// Headless sanity check for client/src/sound.ts (no browser, no audio output):
//   - proximity falloff and stereo pan maths
//   - manifest parsing is tolerant (missing / malformed / unsafe paths)
//   - volume settings parsing (corrupt / out-of-range values)
//   - SoundManager with no AudioContext and a 404 / throwing / valid manifest never throws
//   - if client/public/audio/manifest.json exists: every file it references exists on disk
// Run from the repo root:  node client/sound-test.mjs   (Node >= 22.18 strips the .ts types)
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  proximityGain,
  stereoPan,
  parseManifest,
  parseVolumeSettings,
  DEFAULT_VOLUMES,
  SoundManager,
  SOUND_FULL_RADIUS_TILES,
  SOUND_SILENT_RADIUS_TILES,
  SOUND_MAX_PAN,
} from "./src/sound.ts";
import { MusicMood } from "./src/musicMood.ts";

let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const T = 32;

// ---- falloff ----
check(proximityGain(0, 0, T) === 1, "gain 1 at the listener");
check(proximityGain(SOUND_FULL_RADIUS_TILES * T, 0, T) === 1, `gain 1 at ${SOUND_FULL_RADIUS_TILES} tiles`);
check(proximityGain(SOUND_SILENT_RADIUS_TILES * T, 0, T) === 0, `gain 0 at ${SOUND_SILENT_RADIUS_TILES} tiles`);
check(proximityGain(40 * T, 0, T) === 0, "gain 0 far away");
check(near(proximityGain(8 * T, 0, T), 0.25), `gain 0.25 at 8 tiles (got ${proximityGain(8 * T, 0, T)})`);
check(near(proximityGain(0, 8 * T, T), proximityGain(8 * T, 0, T)), "falloff is radial");
let mono = true;
for (let d = 0; d < 16 * T; d += 4) if (proximityGain(d + 4, 0, T) > proximityGain(d, 0, T)) mono = false;
check(mono, "falloff is monotonic non-increasing");
check(proximityGain(NaN, 0, T) === 0, "NaN distance -> silent, no throw");

// ---- pan ----
check(stereoPan(0, T) === 0, "pan 0 straight ahead");
check(stereoPan(5 * T, T) > 0 && stereoPan(-5 * T, T) < 0, "pan sign follows dx");
check(near(stereoPan(1000 * T, T), SOUND_MAX_PAN) && near(stereoPan(-1000 * T, T), -SOUND_MAX_PAN), "pan clamped to +/-SOUND_MAX_PAN");

// ---- manifest parsing ----
const empty = (m) => Object.keys(m.sfx).length === 0 && Object.keys(m.music).length === 0;
check(empty(parseManifest(null)), "null manifest -> empty");
check(empty(parseManifest("nope")), "string manifest -> empty");
check(empty(parseManifest([1, 2])), "array manifest -> empty");
check(empty(parseManifest({ sfx: 5, music: "x" })), "wrong-typed groups -> empty");
const m = parseManifest({
  sfx: {
    tree_chop: ["sfx/chop1.ogg", "sfx/chop2.ogg", 7, null],
    ui_click: "sfx/click.ogg",
    bad: ["../secret.ogg", "http://evil/x.ogg", "/abs.ogg"],
    none: [],
  },
  music: { day: ["music/day.ogg"], night: [] },
});
check(m.sfx.tree_chop.length === 2, "non-string variants dropped");
check(m.sfx.ui_click?.[0] === "sfx/click.ogg", "single string accepted as one variant");
check(!("bad" in m.sfx), "unsafe paths ('..', scheme, absolute) dropped");
check(!("none" in m.sfx) && !("night" in m.music), "empty variant lists dropped");
check(m.music.day[0] === "music/day.ogg", "music group parsed");

// ---- volume settings ----
const d = parseVolumeSettings(null);
check(JSON.stringify(d) === JSON.stringify(DEFAULT_VOLUMES), "missing volumes -> defaults");
check(JSON.stringify(parseVolumeSettings("{not json")) === JSON.stringify(DEFAULT_VOLUMES), "corrupt volumes -> defaults");
const v = parseVolumeSettings(JSON.stringify({ master: 3, music: -1, sfx: 0.4, muted: "yes" }));
check(v.master === 1 && v.music === 0 && v.sfx === 0.4 && v.muted === false, "volumes clamped, bad mute ignored");

// ---- manager without audio / with missing manifest ----
const realFetch = globalThis.fetch;
async function managerWith(fetchImpl) {
  globalThis.fetch = fetchImpl;
  const sm = new SoundManager();
  globalThis.fetch = realFetch;
  return sm;
}
let threw = false;
try {
  const sm = await managerWith(async () => ({ ok: false, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) }));
  sm.unlock(); // no AudioContext in Node: stays locked
  check(!sm.unlocked, "no AudioContext -> stays locked, no throw");
  const man = await sm.loadManifest();
  check(empty(man), "404 manifest -> empty manifest");
  sm.setListener(10, 10);
  sm.play("tree_chop", { x: 0, y: 0 });
  sm.play("does_not_exist");
  sm.setLoop("horse", "horse_gallop", 1, 1);
  sm.setLoop("horse", "horse_gallop", 0);
  sm.setMusicMode("night");
  sm.setVolumes({ master: 0.3, muted: true });
  check(sm.volumes.master === 0.3 && sm.volumes.muted, "setVolumes works without localStorage/AudioContext");

  const sm2 = await managerWith(async () => {
    throw new Error("offline");
  });
  check(empty(await sm2.loadManifest()), "fetch throwing -> empty manifest");

  const sm3 = await managerWith(async () => ({ ok: true, json: async () => { throw new SyntaxError("html"); }, arrayBuffer: async () => new ArrayBuffer(0) }));
  check(empty(await sm3.loadManifest()), "non-JSON manifest (e.g. an HTML fallback) -> empty");

  const sm4 = await managerWith(async () => ({
    ok: true,
    json: async () => ({ sfx: { ui_click: ["sfx/click.ogg"] }, music: {} }),
    arrayBuffer: async () => new ArrayBuffer(0),
  }));
  await sm4.loadManifest();
  check(sm4.has("ui_click") && !sm4.has("tree_chop"), "valid manifest -> has() reflects keys");
  sm4.play("ui_click");
} catch (e) {
  threw = true;
  console.log(e);
}
check(!threw, "nothing threw");

// ---- Q7.3: the music fits the moment ----
{
  const mood = new MusicMood();
  const none = new Map(), foes = (n, hp) => new Map(Array.from({ length: n }, (_, i) => [`m${i}`, hp]));
  const at = (now, o = {}) => mood.mode({ now, night: false, season: 0, festival: false, inside: null, dead: false, foes: none, ...o });
  check(at(0) === "day" && at(1, { night: true }) === "night", "day and night");
  check(at(2, { season: 3 }) === "winter" && at(3, { season: 2 }) === "autumn" && at(4, { season: 3, night: true }) === "night", "winter and autumn by day");
  check(at(5, { festival: true, night: true }) === "festival", "a festival, into the night");
  check(at(6, { inside: "tavern", festival: true }) === "tavern" && at(7, { inside: "house" }) === "interior" && at(8, { inside: "" }) === "day", "tavern, house; a mine has none of its own");
  mood.raidSeen("r", 100, 5000, false);
  check(at(200) === "raid" && at(100 + 50000) === "day", "a raid is called out, then the day goes on");
  mood.raidSeen("r", 60000, 900, true); check(at(60001) === "day", "raiders waiting for dark: quiet");
  mood.raidSeen("r", 70000, 900, false); check(at(70001, { inside: "house" }) === "raid", "the last minute of their march");
  mood.raidOver("r"); check(at(70100) === "day", "the raid is over");
  check(at(80000, { foes: foes(2, 50) }) === "day" && at(80100, { foes: foes(2, 40) }) === "day", "two wolves are no battle");
  check(at(81000, { foes: foes(5, 50) }) === "day" && at(81100, { foes: foes(5, 40) }) === "battle", "blows among five foes: battle");
  check(at(85000, { foes: foes(5, 40) }) === "battle" && at(86000, { foes: foes(5, 10) }) === "battle", "it carries on between blows");
  check(at(87000) === "battle" && at(89000) === "victory", "all five fell: the victory piece");
  check(at(89000 + 16000) === "day", "then back to the day");
  at(200000, { foes: foes(5, 50) }); at(200100, { foes: foes(5, 40) });
  check(at(200100 + 9500, { foes: foes(5, 40) }) === "day", "walking off from a fight is no victory");
  check(at(300000, { dead: true }) === "defeat" && at(310000, { dead: true }) === "defeat" && at(330000, { dead: true, night: true }) === "night", "the hero's death, once");
}

// ---- on-disk manifest (if the audio has landed) ----
const here = dirname(fileURLToPath(import.meta.url));
const manifestPath = join(here, "public/audio/manifest.json");
if (existsSync(manifestPath)) {
  let raw = null;
  try {
    raw = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (e) {
    check(false, `manifest.json is valid JSON (${e.message})`);
  }
  if (raw) {
    const parsed = parseManifest(raw);
    const missing = [];
    let files = 0;
    for (const group of [parsed.sfx, parsed.music]) {
      for (const list of Object.values(group)) {
        for (const p of list) {
          files++;
          const f = join(here, "public/audio", p);
          if (!existsSync(f) || statSync(f).size === 0) missing.push(p);
        }
      }
    }
    console.log(`INFO manifest: sfx keys [${Object.keys(parsed.sfx).join(", ")}]; music keys [${Object.keys(parsed.music).join(", ")}]; ${files} files`);
    const credits = readFileSync(join(here, "public/audio/CREDITS.md"), "utf8"), bare = Object.values(parsed.music).flat().filter((p) => !credits.includes(`| ${p} |`));
    check(bare.length === 0, `every track has a credit line${bare.length ? ": not " + bare.join(", ") : ""}`);
    check(missing.length === 0, `every manifest file exists and is non-empty${missing.length ? ": missing " + missing.join(", ") : ""}`);
  }
} else {
  console.log("INFO client/public/audio/manifest.json not present (game runs silent; that's handled)");
}

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL(S)`);
process.exit(fails === 0 ? 0 : 1);
