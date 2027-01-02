// The title screen's little world: townsfolk, animals and weather behind the banner, drawn from the game's own sprites.
// It follows the menu: the town you left for Continue, a small scene for every start, and one for the other buttons
// (setTitleScene). Pictures only: no server, no Pixi, and it stops for good when the game begins.
import { DAYS_PER_SEASON, SEASONS } from "@colony/shared/calendar";

const S = "/sprites/", A = S + "animals/animal_", F = S + "festival/", V = S + "villager/";
const seq = (base: string, n: number, from = 0) => Array.from({ length: n }, (_, i) => `${base}${i + from}.png`);
type Pic = readonly string[];
interface Thing { pic: Pic; h: number; x: number; y: number; flip?: boolean; ms?: number; hop?: boolean; smoke?: number }
// A walker crosses the whole screen, behind the banner too. `v` is pixels a second (minus: to the left).
interface Walker { pic: Pic; h: number; y: number; v: number; at: number; ms?: number; bob?: number }
interface Scene { ground?: "snow" | "autumn" | "ash"; night?: number; road?: number; things: Thing[]; walkers: Walker[]; snow?: boolean }

const person = (n: number): Pic => seq(`${S}npc-variants/${n % 4}_e_`, 4);
const walk = (name: string): Pic => seq(`${S}${name}Walk`, 4);
const fire = seq(S + "campfire", 4), bonfire = seq(F + "bonfire", 4), tree = [S + "seasons/tree_summer_green.png"];
// x runs from -1 (the left edge of the screen) to 0 (the banner) and from 0 to 1 (the right edge); y from 0 (top) to 1.
const t = (pic: string | Pic, h: number, x: number, y: number, more: Partial<Thing> = {}): Thing => ({ pic: typeof pic === "string" ? [pic.startsWith("/") ? pic : S + pic + ".png"] : pic, h, x, y, ...more });
const w = (pic: Pic, h: number, y: number, v: number, at: number, more: Partial<Walker> = {}): Walker => ({ pic, h, y, v, at, ...more });
const beast = (name: string) => [A + name + ".png"];
const pets = (y = 0.9): Walker[] => [
  w(beast("dog_brown"), 15, y, 17, 0.1, { bob: 1 }), w(beast("cat_orange"), 12, y + 0.05, -9, 0.8, { bob: 1 }),
  w(beast("chicken_hen"), 11, y - 0.06, 6, 0.24, { bob: 1 }), w(beast("chick_a"), 6, y - 0.055, 6, 0.222, { bob: 2 }), w(beast("chick_b"), 6, y - 0.06, 6, 0.21, { bob: 2 }),
];
const greens = [t("flowers1", 9, -0.62, 0.55), t("berryBushRipe", 15, 0.9, 0.68), t("flowers1", 9, 0.35, 0.93), t("flowers1", 9, -0.9, 0.9)];

// A town of `people`: more folk, more houses. The same pictures serve the title town and the town you left.
function town(people: number, season = 0): Scene {
  const wood = [S + "seasons/tree_" + ["spring_blossom", "summer_green", "autumn_orange", "winter_snow"][season] + ".png"];
  const homes: Thing[] = [
    t("townCenter", 78, -0.42, 0.36), t("cottage", 50, 0.3, 0.33, { smoke: 0.14 }), t("bazaar", 42, 0.72, 0.56), t("bakery", 50, -0.85, 0.66, { smoke: 0.66 }),
    t("church", 62, 0.82, 0.3), t("bigCottage", 52, -0.9, 0.32, { smoke: 0.14 }), t("mill", 62, 0.3, 0.87), t("blacksmith", 50, -0.36, 0.92, { smoke: 0.2 }),
  ];
  return {
    ground: season === 3 ? "snow" : season === 2 ? "autumn" : undefined, snow: season === 3, road: 0.45,
    things: [
      ...homes.slice(0, people < 8 ? 3 : people < 16 ? 5 : people < 30 ? 7 : 8),
      t(wood, 52, -0.12, 0.66), t(wood, 56, 0.97, 0.9), t(wood, 48, 0.08, 0.16), t("lanternPost0", 26, -0.66, 0.43), ...(season === 3 ? [] : greens),
      t(seq(V + "hammer_", 5, 1), 24, 0.52, 0.66, { ms: 170 }), t([...seq(V + "sow_", 5, 1)], 24, -0.66, 0.8, { ms: 260 }),
    ],
    walkers: [
      ...Array.from({ length: Math.min(16, 5 + Math.floor(people / 3)) }, (_, i) => w(i % 4 === 3 ? walk("farmer") : person(i), i % 5 === 4 ? 17 : 25, 0.46 + (i % 3) * 0.035 + (i % 2 ? 0.3 : 0), (i % 2 ? -1 : 1) * (15 + (i * 7) % 11), (i * 0.37) % 1)),
      ...pets(),
    ],
  };
}

const TITLE_SCENES = {
  town: () => town(14),
  // Two friends' heroes, their banners and a fire between them.
  join: (): Scene => ({ road: 0.45, things: [t("clanBanner1", 34, -0.75, 0.5), t("banner", 34, 0.75, 0.5), t(fire, 20, -0.4, 0.72, { ms: 180 }), t([V + "sit_1.png"], 20, -0.56, 0.74), t([V + "sit_2.png"], 20, -0.24, 0.74, { flip: true }), t("tentHorizontal_green", 36, -0.8, 0.84), t("tentHorizontal_red", 36, 0.5, 0.84), t(tree, 54, 0.95, 0.36), t(tree, 50, -0.95, 0.3), ...greens],
    walkers: [w(walk("knightT3"), 26, 0.47, 20, 0.05), w(walk("spearmanT3"), 26, 0.5, 20, 0), w(walk("knightT1"), 26, 0.62, -20, 0.95), w(walk("archer"), 25, 0.65, -20, 1), ...pets()] }),
  // Somebody is always mending something.
  settings: (): Scene => ({ road: 0.45, things: [t("keepScaffold", 70, -0.5, 0.4), t(seq(S + "builderBuild", 4), 25, -0.82, 0.44, { ms: 190 }), t(seq(S + "builderBuild", 4), 25, -0.2, 0.45, { ms: 190, flip: true }), t("blacksmith", 54, 0.55, 0.38, { smoke: 0.2 }), t(seq(V + "hammer_", 5, 1), 24, 0.3, 0.7, { ms: 170 }), t("cart", 24, 0.75, 0.75), t(tree, 52, 0.95, 0.9), ...greens],
    walkers: [w(seq(S + "builderCarry", 4), 25, 0.5, 18, 0.1), w(seq(V + "haul_sack_", 5, 1), 25, 0.78, 14, 0.6), ...pets()] }),
  guide: (): Scene => ({ road: 0.45, things: [t("church", 62, -0.5, 0.36), t(fire, 20, 0.45, 0.68, { ms: 180 }), t([V + "sit_1.png"], 20, 0.25, 0.7), t([V + "sit_2.png"], 20, 0.66, 0.7, { flip: true }), t([V + "sit_1.png"], 14, 0.35, 0.76), t(tree, 54, 0.9, 0.42), t(tree, 50, -0.9, 0.84), ...greens], walkers: [w(walk("bishop"), 26, 0.48, 12, 0.3), ...pets()] }),
  achievements: (): Scene => ({ night: 0.26, road: 0.45, things: [t(bonfire, 24, -0.45, 0.74, { ms: 150 }), t(F + "maypole.png", 60, 0.5, 0.66), t(F + "bunting.png", 40, -0.5, 0.36), t(F + "bunting.png", 40, 0.5, 0.3), t(F + "feast_table.png", 20, -0.75, 0.88), t(F + "stall_red.png", 40, 0.86, 0.9), t(V + "eat_table_a_1.png", 22, -0.52, 0.9), t(person(0).slice(0, 1), 25, 0.3, 0.72, { hop: true }), t(person(2).slice(0, 1), 25, 0.7, 0.72, { hop: true, flip: true }), t(person(3).slice(0, 1), 17, -0.25, 0.78, { hop: true })], walkers: pets() }),
  about: (): Scene => ({ things: [t(tree, 54, -0.9, 0.34), t("appleTreeRipe", 50, 0.85, 0.36), t(beast("sheep_a"), 18, -0.5, 0.4, { hop: true }), t(beast("sheep_b"), 18, -0.3, 0.46), t(beast("cow"), 24, 0.5, 0.45), ...greens],
    walkers: [...pets(0.62), w(beast("pig"), 16, 0.75, 8, 0.4, { bob: 1 }), w(beast("cat_dark"), 12, 0.5, 11, 0.6, { bob: 1 }), w(beast("dog_gray"), 15, 0.84, -18, 0.3, { bob: 1 }), w(beast("chicken_rooster"), 13, 0.9, -6, 0.5, { bob: 1 }), w(walk("rabbit"), 11, 0.3, 22, 0.2)] }),
  exit: (): Scene => ({ night: 0.46, road: 0.45, things: [t("cottage", 50, -0.5, 0.36, { smoke: 0.14 }), t("bigCottage", 52, 0.5, 0.33, { smoke: 0.14 }), t("lanternPost0", 26, -0.2, 0.43), t("lanternPost0", 26, 0.8, 0.43), t(fire, 18, 0.4, 0.72, { ms: 220 }), t([V + "sit_1.png"], 20, 0.22, 0.74), t(beast("cat_orange"), 12, 0.56, 0.75), t(tree, 54, -0.85, 0.84), ...greens], walkers: [w(walk("militia"), 25, 0.47, 13, 0.2)] }),
  // The starts.
  colony: (): Scene => ({ road: 0.45, things: [t("townCenter", 78, -0.5, 0.37), t("campFounding0", 54, 0.5, 0.36), t(seq(S + "builderBuild", 4), 25, 0.24, 0.4, { ms: 190 }), t("tentHorizontal", 36, 0.8, 0.66), t(fire, 18, 0.45, 0.72, { ms: 180 }), t([V + "sit_1.png"], 20, 0.3, 0.74), t("cart", 24, -0.8, 0.6), t(seq(V + "chop_", 3, 1), 25, -0.3, 0.8, { ms: 260 }), t(tree, 52, -0.12, 0.8), t(tree, 54, 0.95, 0.34), ...greens],
    walkers: [w(seq(S + "traderWagon1Walk", 6), 36, 0.5, 15, 0.05, { ms: 130 }), w(person(1), 25, 0.5, 15, 0.97), w(person(2), 25, 0.52, 15, 0.93), w(seq(V + "haul_sack_", 5, 1), 25, 0.86, -14, 0.5, {}), ...pets()] }),
  solo: (): Scene => ({ road: 0.62, things: [t(tree, 56, -0.85, 0.34), t(tree, 50, -0.45, 0.26), t(tree, 56, 0.4, 0.3), t("appleTreeRipe", 50, 0.82, 0.42), t(tree, 54, -0.3, 0.92), t(tree, 52, 0.9, 0.93), t("tentHorizontal", 34, 0.45, 0.84), t(fire, 17, 0.7, 0.86, { ms: 180 }), ...greens],
    walkers: [w(walk("player"), 26, 0.64, 20, 0.12), w(walk("deer"), 32, 0.42, 26, 0.5), w(walk("rabbit"), 11, 0.76, -24, 0.7, {}), w(seq(S + "crow", 4), 12, 0.14, 40, 0.3, { bob: 6 })] }),
  knight: (): Scene => ({ road: 0.45, things: [t("castleLv3", 84, -0.55, 0.36), t(tree, 56, 0.3, 0.28), t(tree, 54, 0.85, 0.33), t("banner", 30, -0.15, 0.4), t(tree, 52, -0.9, 0.86), ...greens],
    walkers: [w(walk("cavalryT3"), 36, 0.5, 24, 0.22), ...[0, 1, 2, 3, 4].map((i) => w(walk(["knightT2", "spearmanT2", "spearmanT2", "archer", "archer"][i]), 26, 0.49 + (i % 2) * 0.05, 24, 0.17 - i * 0.03)), ...pets().slice(0, 1)] }),
  exile: (): Scene => ({ ground: "ash", night: 0.22, road: 0.45, things: [t("keepRuinWood", 52, -0.5, 0.36), t("keepRuinStone", 54, -0.85, 0.7), t("cottage", 50, -0.2, 0.84), t("castleLv3", 84, 0.7, 0.34), t("banner", 30, 0.38, 0.38), t("clanBanner1", 26, -0.3, 0.54), t(fire, 20, -0.55, 0.82, { ms: 170 }), t([V + "sit_1.png"], 20, -0.7, 0.84), t("tree", 52, 0.92, 0.84), t("gravestone", 16, 0.4, 0.76), t("gravestone", 16, 0.52, 0.78)],
    walkers: [w(walk("knight"), 26, 0.48, 15, 0.2), w(person(0), 25, 0.62, 12, 0.3), w(walk("militia"), 25, 0.5, -16, 0.92, {}), w(seq(S + "crow", 4), 12, 0.15, 34, 0.1, { bob: 6 }), w(seq(S + "crow", 4), 12, 0.22, 38, 0.6, { bob: 6 })] }),
  tavern: (): Scene => ({ night: 0.24, road: 0.45, things: [t("tavern", 66, -0.5, 0.4, { smoke: 0.16 }), t("lanternPost0", 26, -0.22, 0.43), t("lanternPost0", 26, -0.8, 0.43), t(fire, 20, 0.5, 0.72, { ms: 180 }), t([V + "sit_1.png"], 20, 0.34, 0.74), t([V + "sit_2.png"], 20, 0.68, 0.74, { flip: true }), t(tree, 56, 0.35, 0.3), t(tree, 52, 0.9, 0.35), t(tree, 54, -0.9, 0.9), ...greens],
    walkers: [w(seq(S + "traderWagon1Walk", 6), 36, 0.5, 16, 0.1, { ms: 130 }), ...[0, 1, 2, 3].map((i) => w(person(i), 25, 0.48 + (i % 2) * 0.05, i % 2 ? -14 : 15, 0.2 + i * 0.2)), w(seq(V + "haul_sack_", 5, 1), 25, 0.86, 13, 0.5), ...pets()] }),
  campaign: (): Scene => ({ road: 0.45, things: [t("castleLv3", 92, 0.6, 0.38), t("tentHorizontal_red", 36, -0.8, 0.34), t("tentHorizontal_red", 36, -0.5, 0.3), t("banner", 32, -0.25, 0.38), t("tentHorizontal_green", 36, 0.5, 0.9), t("clanBanner1", 30, 0.8, 0.9), t(tree, 54, -0.92, 0.92), ...greens],
    walkers: [...Array.from({ length: 12 }, (_, i) => w(walk(i < 2 ? "cavalryT3" : ["knightT3", "spearmanT3", "archer"][i % 3]), i < 2 ? 36 : 26, 0.49 + (i % 3) * 0.055, 22, 0.42 - i * 0.032)), w(seq(S + "catapultWalk", 4), 34, 0.54, 22, 0)] }),
  creative: (): Scene => ({ road: 0.45, things: [...["cottage", "church", "mill", "castleLv3", "bakery", "barracks", "blacksmith", "bazaar"].map((n, i) => t(n, n === "castleLv3" ? 72 : 52, [-0.85, -0.4, 0.3, 0.8][i % 4], i < 4 ? 0.36 : 0.82, { hop: true })), t(tree, 50, -0.1, 0.3), t(tree, 50, 0.55, 0.9)],
    walkers: [w(walk("player"), 26, 0.48, 22, 0.1), w(seq(S + "builderCarry", 4), 25, 0.52, 18, 0.5), ...pets()] }),
} satisfies Record<string, () => Scene>;
export type TitleScene = keyof typeof TITLE_SCENES | "saved";

let choose: (name: TitleScene) => void = () => {}, saved: Scene | undefined;
export const setTitleScene = (name: TitleScene) => choose(name);
// What Continue would open: as big as that town, in its season.
export function setSavedTown(s: { population: number; dayIndex: number } | null) {
  saved = s ? town(s.population, Math.floor(s.dayIndex / DAYS_PER_SEASON) % SEASONS.length) : undefined;
}

interface Cut { c: HTMLCanvasElement; w: number; h: number }
export function startTitleLife(menu: HTMLElement) {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  if (!g) return;
  canvas.id = "title-life"; canvas.setAttribute("aria-hidden", "true"); menu.prepend(canvas);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const images = new Map<string, HTMLImageElement | null>(), cuts = new Map<string, Cut>();
  let W = 0, H = 0, Z = 2, wide = 0, side = 300, scene: Scene = TITLE_SCENES.town(), name: TitleScene = "town", started = performance.now();
  let ground: HTMLCanvasElement | undefined, old: HTMLCanvasElement | undefined, fade = 0, drawn = 0, dirty = true;
  const hops: { x: number; y: number; r: number; of: object }[] = [], jumps = new Map<object, number>();

  const image = (url: string) => {
    const have = images.get(url);
    if (have !== undefined) return have;
    images.set(url, null);
    const im = new Image();
    im.onload = () => { images.set(url, im); dirty = true; if (/grassFloor|straight|dirt/.test(url)) ground = undefined; };
    im.src = url;
    return null;
  };
  // The drawing without its empty rim, at the size it is shown: `h` is the height of the first drawing of the row, so a
  // crouch in a later one stays a crouch.
  const box = (im: HTMLImageElement) => {
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
    const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 40) { const p = (i - 3) / 4, px = p % c.width, py = (p / c.width) | 0; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
    return { x: x0, y: y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
  };
  const cut = (pic: Pic, i: number, h: number): Cut | undefined => {
    const url = pic[i], id = `${url}|${h}`, have = cuts.get(id);
    if (have) return have;
    const first = image(pic[0]), im = image(url);
    if (!first || !im) return;
    const k = h * Z / box(first).h, b = box(im), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(b.w * k)); c.height = Math.max(1, Math.round(b.h * k));
    const x = c.getContext("2d")!; x.imageSmoothingEnabled = k < 1; x.imageSmoothingQuality = "high"; x.drawImage(im, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height);
    const made = { c, w: c.width, h: c.height }; cuts.set(id, made); return made;
  };
  const tint: Record<string, string> = { snow: "rgba(226,236,248,.72)", autumn: "rgba(196,112,34,.2)", ash: "rgba(30,24,22,.42)" };
  const paintGround = () => {
    const tiles = [image(S + "grassFloor1.png"), image(S + "grassFloor2.png")], path = image(S + "dirtFloor.png");
    const c = document.createElement("canvas"), x = c.getContext("2d")!, T = Math.round(32 * Z); c.width = W; c.height = H;
    x.fillStyle = "#5f5b1f"; x.fillRect(0, 0, W, H);
    for (let j = 0; j * T < H; j++) for (let i = 0; i * T < W; i++) { const im = tiles[(i * 7 + j * 13) % 3 ? 0 : 1]; if (im) x.drawImage(im, i * T, j * T, T, T); }
    if (scene.ground) { x.fillStyle = tint[scene.ground]; x.fillRect(0, 0, W, H); }
    if (scene.road !== undefined && path) {
      const y = Math.round(scene.road * H) - T * 0.12, h = T * 0.95;
      x.save(); x.beginPath(); x.moveTo(-24, y);
      for (let i = -24; i <= W + 24; i += 12) x.lineTo(i, y + Math.sin(i / 37) * 3 + Math.sin(i / 11) * 1.5);
      for (let i = W + 24; i >= -24; i -= 12) x.lineTo(i, y + h + Math.sin(i / 31 + 2) * 3 + Math.sin(i / 9) * 1.5);
      x.closePath(); x.strokeStyle = "rgba(48,32,16,.55)"; x.lineWidth = 2 * Z; x.stroke(); x.clip();
      for (let i = 0; i * T < W; i++) for (let j = 0; j < 2; j++) x.drawImage(path, i * T, y + j * T - 4, T, T);
      if (scene.ground) { x.fillStyle = tint[scene.ground]; x.globalAlpha = 0.5; x.fillRect(0, y - 8, W, h + 16); }
      x.restore();
    }
    return c;
  };
  const size = () => {
    const r = menu.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), nw = Math.max(1, Math.round(menu.clientWidth * dpr)), nh = Math.max(1, Math.round(r.height * dpr));
    const banner = Math.round(((menu.querySelector(".menu-scroll") as HTMLElement | null)?.offsetWidth ?? 480) * dpr);
    if (nw === W && nh === H && banner === wide) return;
    wide = banner;
    if (nw !== W || nh !== H) { W = canvas.width = nw; H = canvas.height = nh; old = undefined; }
    side = Math.max(W * 0.16, (W - banner) / 2);
    Z = Math.max(1.3, Math.min(3.6, side / 200, H / 330)); cuts.clear(); ground = undefined; dirty = true;
  };
  const at = (x: number) => x < 0 ? side * (1 + x) : W - side * (1 - x);
  const put = (of: object, pic: Pic, i: number, h: number, x: number, y: number, left: boolean, now: number) => {
    const c = cut(pic, i, h);
    if (!c) return;
    const jump = jumps.get(of), since = jump === undefined ? 1 : (now - jump) / 420;
    if (since >= 1) jumps.delete(of);
    const up = since < 1 ? Math.sin(since * Math.PI) * 9 * Z : 0;
    g.fillStyle = "rgba(20,14,6,.28)"; g.beginPath(); g.ellipse(x, y - 1, c.w * 0.42, Math.max(2, Math.min(c.w * 0.12, 5 * Z)), 0, 0, 7); g.fill();
    if (left) { g.save(); g.translate(Math.round(x), 0); g.scale(-1, 1); g.drawImage(c.c, -Math.round(c.w / 2), Math.round(y - c.h - up)); g.restore(); }
    else g.drawImage(c.c, Math.round(x - c.w / 2), Math.round(y - c.h - up));
    if (h < 40) hops.push({ x, y: y - c.h / 2, r: Math.max(c.w, c.h) / 2 + 4, of });
  };
  const draw = (now: number) => {
    const s = (now - started) / 1000;
    ground ??= paintGround(); g.globalAlpha = 1; g.drawImage(ground, 0, 0); hops.length = 0;
    const list: { y: number; go: () => void }[] = [];
    scene.things.forEach((o, i) => {
      const x = at(o.x), y = o.y * H, f = o.ms && !still ? Math.floor(now / o.ms) % o.pic.length : 0;
      // Creative: buildings drop in one after another. Dancers hop in time.
      const hop = o.hop && !still ? Math.abs(Math.sin(now / 260 + i)) * (o.h > 40 ? 0 : 3) * Z : 0;
      const drop = o.hop && o.h > 40 && !still ? Math.max(0, 1 - (s - i * 0.16) / 0.3) : 0;
      if (drop >= 1) return;
      list.push({ y, go: () => { put(o, o.pic, f, o.h, x, y - hop - drop * drop * 60 * Z, !!o.flip, now);
        if (o.smoke !== undefined) { const p = cut(seq(S + "chimneySmoke", 1), 0, 20), b = cut(o.pic, 0, o.h); if (p && b) for (let n = 0; n < 2; n++) { const q = ((now / 3600 + n / 2 + i * 0.3) % 1); g.globalAlpha = Math.sin(q * Math.PI) * 0.7; g.drawImage(p.c, x - b.w / 2 + b.w * o.smoke - p.w / 2 + Math.sin(q * 5 + i) * 3 * Z, y - b.h - q * 16 * Z - p.h * 0.5); } g.globalAlpha = 1; } } });
    });
    for (const o of scene.walkers) {
      const span = W + 120 * Z, raw = (o.at * span + o.v * Z * (still ? 0 : s)) % span, x = (raw + span) % span - 60 * Z, y = o.y * H;
      const frame = Math.floor(now / (o.ms ?? 3200 / Math.max(8, Math.abs(o.v)))) % o.pic.length, bob = o.bob && !still ? Math.abs(Math.sin(now / 110 + o.at * 20)) * o.bob * Z : 0;
      list.push({ y, go: () => put(o, o.pic, still ? 0 : frame, o.h, x, y - bob, o.v < 0, now) });
    }
    list.sort((a, b) => a.y - b.y); for (const o of list) o.go();
    if (scene.snow) { g.fillStyle = "rgba(255,255,255,.85)"; for (let i = 0; i < 70; i++) { const x = (i * 137.5 * Z + Math.sin(now / 900 + i) * 12 * Z) % W, y = (i * 91 * Z + now / 1000 * (14 + i % 9) * Z) % H; g.fillRect(x, y, 1.4 * Z, 1.4 * Z); } }
    if (scene.night) {
      g.fillStyle = `rgba(14,16,44,${scene.night})`; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      for (const o of scene.things) if (o.pic === fire || o.pic === bonfire || o.pic[0].includes("lantern")) { const x = at(o.x), y = o.y * H - o.h * Z * 0.5, r = (o.pic === bonfire ? 90 : 62) * Z * (1 + (still ? 0 : Math.sin(now / 130 + o.x * 9) * 0.03)), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, "rgba(255,166,70,.42)"); q.addColorStop(1, "rgba(255,140,40,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
      g.globalCompositeOperation = "source-over";
    }
    if (old) { const a = 1 - (now - fade) / 380; if (a <= 0) old = undefined; else { g.globalAlpha = a; g.drawImage(old, 0, 0); g.globalAlpha = 1; } }
  };
  choose = (next) => {
    const real = next === "saved" && !saved ? "town" : next;
    if (real === name) return;
    name = real; canvas.dataset.scene = real;
    if (W) { old = document.createElement("canvas"); old.width = W; old.height = H; old.getContext("2d")!.drawImage(canvas, 0, 0); fade = performance.now(); }
    scene = real === "saved" ? saved! : TITLE_SCENES[real](); ground = undefined; jumps.clear(); started = performance.now(); dirty = true;
  };
  canvas.dataset.scene = name;
  // A click on somebody small makes them jump.
  menu.addEventListener("pointerdown", (e) => {
    if (e.target !== menu && e.target !== canvas) return;
    const k = W / Math.max(1, menu.clientWidth), x = e.clientX * k, y = e.clientY * k;
    const hit = hops.filter((o) => Math.hypot(o.x - x, o.y - y) < o.r).pop();
    if (hit) jumps.set(hit.of, performance.now());
  });
  const loop = (now: number) => {
    if (menu.hidden) { canvas.remove(); choose = () => {}; images.clear(); cuts.clear(); return; }
    requestAnimationFrame(loop);
    if (document.hidden || now - drawn < 32 || (still && !dirty && !old)) return;
    drawn = now; dirty = false; size(); draw(now);
  };
  requestAnimationFrame(loop);
}
