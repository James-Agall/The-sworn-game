# NPC talk v2: lore pack (for James to review)

Source: `~/my_novel/lore/` (read only, nothing there was changed). Code: `shared/src/lore.ts`, 72 entries of at most 60 words,
each `{id, topic, keywords[], names[], text, knownBy}`. The test `server/npc-talk-v2-regression.mts` enforces the size,
the 60-word limit, unique ids, that every listed name appears in its text (the name guard only accepts names that are in
the supplied facts) and that no Book One plot names leak.

## Who knows what

- `all` (45 entries): realm geography, the Crusade and tithe, the Church in plain terms, Saint Wren (both the doctrine
  version and the Millbeck "kitchen table" folk version), the household saints (Ferrow, Corwyn, Halloway, Perren, Loel,
  Mecuma), ward stones and circuit clergy, Half-Latch, petty demons (Skarn, Pinch), festivals and superstitions.
- `devout` (devout persona, or priest / monk / clergy roles): the Voice of the Vigil and Prelates, Saint Wren's Abbey,
  relics, the named Rites, Vigilia, Quiesca, the Aurun icon, the Widow Moth, Sister Rhoswen, the Proverbs.
- `soldier` (knight / guard / archer / militia / captain roles): the Greyfen Marches garrison, Grace and its overdraft,
  Custodia, true demons (Husks, Wracks), the six Hungers by name and how a marked beast fights (the game already shows
  Hunger marks on raid elites), Ser Halbert Thorne.
- `learned` (priests, stewards, reeves, heralds, merchants): duchies and Duke Osbert Rathmore, Crown vs Church money
  quarrel, the Fennmoor tithe scandal, Old Sanct, the Concord with King Eadric and Chancellor Vell, the Long Dark,
  Bloodmoor, Lucent, naming customs.

Each question gets only the best-matching entries (keyword / name overlap with the question and the last exchange),
inside a ~900-token fact budget shared with the speaker's own facts.

## Excluded, and why

- **The wedding massacre and everything about it** (Isolde, Edmund, the Seed, who triggered it, Agnes's Binding, the
  Wardens' investigation, Warden Grieve). Book One plot; the novel treats it as unexplained publicly.
- **Wystan, Cora, the Long Fade, Wystan's repentance and placement by the Church, House Vane's pact-made fortune.**
  Book One's central secret. House Vane appears only as heraldry (already in the game's `WORLD_LORE`).
- **Vhorrun as anyone's patron, the Deepmere, the Wound That Answered, Aldemar's corruption, the binding breaking.**
  Series-level secrets and the Book One ending. Vhorrun appears only as one of the six Hungers soldiers name, with the
  battle behaviour the game already implements.
- **The true Sundering** (mortal ritualists reaching Aurun; the First Wound as a wound in Aurun's body), **"Six Went
  Walking"'s real meaning**, the Hungers as six "mirrors" of the Hearthguard, and **the Waking**. The lore marks these as
  curated or author-only; villagers get the Church's version ("a divine trial") and the folk tale ("the sky bled").
  The rhyme's first two lines are kept as a children's rhyme with no meaning attached.
- **The Black Ledger** (pact sacrifices, Masked Taint, profane tokens, case files) and the Ward-Book's actual Rite texts.
  Restricted Warden material; only the names of four Rites and the Ninth Canticle are common clergy knowledge.
- **Father Aldous and Saint Loel's Rest, Brother Dunstan, Lark Fenwick, Tick, Fenwick, the Heron's Rest.** Act Three
  plot. Saint Loel stays as a saint.
- **Named Book One cast** (Haelred, Godfrey, Cedric, Caedmon, Elric, Ellard, Garrick, Mirelle, Thom, Perrin Hob's-son,
  Tam Ferro, Mother Yarrow, Dobbs, Corbin, Ser Branoc, Wynn). Story characters, not common knowledge, and several first
  names (Perrin, Wren, Dunstan) are already used by the game's own people; leaving them out avoids an NPC claiming a game
  villager is a novel character.
- **Harrowgate, Millbeck's tavern and mill legends, Duskmere.** Places of the novel's story. Millbeck is named once, as
  where Saint Wren's Abbey stands, because the abbey is common knowledge.
- **Exact present year (AV 812).** The game has its own calendar; NPCs say "eight hundred years and more since the
  founding".

## Name checks against the game

- Game already uses: Ashwick, Aurentia, Hallowlands, the Vigil, Saint Wren, Sworn, Wardens, Greyfen Marches, Vessern,
  Fellmarch, Saltway Coast, Mecuma, Widow's Watch, Harrow / Vane / Merrick heraldry, Half-Latch, the six Hunger marks
  (`shared/src/interactables.ts` WORLD_LORE, `protocol.ts` HungerMark). The pack agrees with all of these.
- Possible confusion for you to judge: the game has villagers or cast named **Wren** (Tilda Wren, Wren Ironroot) and a
  story called **Witnesses of Thorn**; the pack has Saint Wren and Ser Halbert Thorne. Different people, similar names.
- Goblins, orcs, trolls, ogres, giant spiders and skeletons exist in the game but not in the novel. The pack says
  nothing about them; NPCs learn about them only from live game state (nearby camps, bosses, raids).
