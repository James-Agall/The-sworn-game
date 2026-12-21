// personNames.ts (Q1.1): every person has a first name and a family name ("Edda Thatcher"), and no two living people
// share a full name. The clan's people pick a name nobody alive has (`uniqueName`); a child takes a parent's family
// name. The people of other settlements are named from their id (`fullNameFor`), the same name every time.
// The novel's named cast (LORE-PACK.md) and its plot family names (Fenwick, Ferro, Yarrow, Thorne, Ironroot) are kept
// out, so no villager is taken for a story character.

export const FIRST_NAMES = [
  // The first 28 are the game's original names.
  "Ada", "Bram", "Cora", "Dunstan", "Edda", "Fenn", "Gwen", "Hal", "Isolde", "Jory", "Kit", "Leof", "Mara", "Ned",
  "Orla", "Piers", "Quinn", "Rowan", "Sela", "Tam", "Una", "Wat", "Wynn", "Yara", "Alder", "Bess", "Cuthbert", "Dora",
  "Aelfric", "Agatha", "Alys", "Amice", "Ansel", "Avice", "Barnaby", "Beatrix", "Benedict", "Berta", "Brice", "Cecily",
  "Clement", "Colin", "Constance", "Dena", "Denholm", "Eda", "Edmund", "Elfrida", "Emma", "Enid", "Ernald", "Estrild",
  "Eudo", "Fulk", "Gilbert", "Goda", "Griselda", "Guy", "Hamon", "Hawise", "Helewise", "Herbert", "Hew", "Ida",
  "Ingram", "Isabel", "Jocelin", "Joan", "Juliana", "Lambert", "Leofwyn", "Lettice", "Lucy", "Mabel", "Margery",
  "Martin", "Matilda", "Miles", "Muriel", "Nesta", "Nicholas", "Odo", "Osbert", "Petronel", "Ralf", "Reyner",
  "Richenda", "Robin", "Roger", "Rohese", "Sabine", "Sawyl", "Serlo", "Sibyl", "Simon", "Thurstan", "Tibby", "Udo",
  "Walter", "Warin", "Wilmot", "Winifred", "Wulfstan", "Ysolda", "Alwin", "Bertha", "Cuth", "Dunn", "Elfled",
];
export const FAMILY_NAMES = [
  "Thatcher", "Miller", "Cooper", "Fletcher", "Tanner", "Weaver", "Fuller", "Carter", "Mason", "Sawyer", "Turner",
  "Chandler", "Brewer", "Baker", "Potter", "Shepherd", "Fowler", "Hayward", "Reeve", "Webb", "Dyer", "Glover",
  "Hooper", "Lister", "Marsh", "Brook", "Hill", "Wood", "Ashby", "Barrow", "Calder", "Dale", "Easton", "Fairweather",
  "Greenleaf", "Hartley", "Holt", "Langley", "Lowe", "Moss", "Netherby", "Oakes", "Pike", "Radley", "Rook", "Selby",
  "Stone", "Thornbury", "Underhill", "Wells", "Whitlock", "Yardley", "Attwood", "Bramble", "Coldwell", "Downing",
  "Elmore", "Frost", "Gale", "Hawke", "Ivy", "Kemp", "Larkin", "Mallory", "Nash", "Orchard", "Pennick", "Quarry",
  "Rudd", "Stroud", "Tilley", "Upton", "Vane", "Warrick", "Ackroyd", "Bell", "Crane", "Drover",
];

// "Edda Thatcher" -> "Thatcher"; a one-word name has none.
export function familyNameOf(name: string | undefined): string | undefined {
  const parts = (name ?? "").trim().split(/\s+/);
  return parts.length >= 2 ? parts[parts.length - 1] : undefined;
}
export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

// A full name nobody in `taken` has. `family` fixes the family name (a child's); `first` asks for a given first name
// (an Elder's kin, known by name before arriving). `rnd` returns 0-1. Random tries first, then every combination in
// turn; past that (thousands of living people) a number makes it unique.
export function uniqueName(taken: ReadonlySet<string>, rnd: () => number = Math.random, family?: string, first?: string): string {
  const pick = <T>(a: readonly T[]) => a[Math.min(a.length - 1, Math.floor(rnd() * a.length))];
  const firsts = first ? [first] : FIRST_NAMES;
  const families = family ? [family] : FAMILY_NAMES;
  for (let i = 0; i < 40; i++) {
    const n = `${pick(firsts)} ${pick(families)}`;
    if (!taken.has(n)) return n;
  }
  const f0 = Math.floor(rnd() * firsts.length), g0 = Math.floor(rnd() * families.length);
  for (let i = 0; i < firsts.length; i++) for (let j = 0; j < families.length; j++) {
    const n = `${firsts[(f0 + i) % firsts.length]} ${families[(g0 + j) % families.length]}`;
    if (!taken.has(n)) return n;
  }
  const base = `${pick(firsts)} ${pick(families)}`;
  for (let k = 2; ; k++) if (!taken.has(`${base} ${k}`)) return `${base} ${k}`;
}

// FNV-1a of a string (saveMigrations seeds its name choice from a colonist id with it).
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
// A stable full name from an id (the people of other settlements, indoors and out).
export function fullNameFor(id: string): string {
  const h = hash(id), g = hash(`${id}#family`);
  return `${FIRST_NAMES[h % FIRST_NAMES.length]} ${FAMILY_NAMES[g % FAMILY_NAMES.length]}`;
}

// Labels for a list of people where two share a name: the second and later get their role (or a number) added, so
// a "Speak to" list never shows the same name twice.
export function distinctLabels(items: readonly { name: string; role?: string }[]): string[] {
  const seen = new Map<string, number>();
  const out: string[] = [];
  for (const it of items) {
    let label = it.name;
    if (seen.has(label) && it.role) label = `${it.name} (${it.role})`;
    for (let k = 2; seen.has(label); k++) label = `${it.name} (${k})`;
    seen.set(label, 1);
    out.push(label);
  }
  return out;
}
