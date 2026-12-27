MODS FOR THE SWORN GAME

Each folder in here is one mod. In it, one .json file for each thing it adds:

  my-mod/troops/...      soldiers that towns offer you
  my-mod/items/...       things your workshops make
  my-mod/buildings/...   buildings in the Build menu

A folder whose name starts with _ is switched off. To try the sample, rename "_sample" to "sample" and start the game again.
It adds the Ferry guard (hired from towns), Hardtack (baked in the Bakery) and the Ferry inn (Build menu).

Mods are read when the game starts. Settings > Mods shows what is on, and why a file was refused. A mod cannot replace
anything the game has. If you take a mod away, a world that used it still loads: its soldiers and buildings become the
plain kind, and its items are put away until the mod is back.

A friend who joins you needs no copy of your mods.


TROOPS
  id          a short name of a-z 0-9 - _ that nothing else has
  name        what it is called
  about       one line about it (may be left out)
  kind        what it is drawn, armed, paid and promoted as: militia, spearman, archer, pikeman, knight or cavalry
  standing    offered from this standing up: neutral, friendly, allied or vassal
  towns       which towns offer it: a list of riders, guild, hill, marsh (leave it out for every town)
  count       how many at a time, 1 to 5
  cost        gold to hire one
  health, damage    against a plain soldier of that kind: 1 is the same, 1.1 is a tenth more (0.5 to 2)
  speed             the same (0.5 to 1.5)

ITEMS
  id, name, about
  group       food, material or tool
  picture     the id of a game item whose picture it borrows, such as "flatbread" (may be left out)
  food        only if it is eaten: { "food": how filling (bread is 3), "happiness": 0 to 15, "keeps": true if it is
              eaten only when the other food runs short }
  recipe      station: "hand", or a workshop such as "Bakery", "Blacksmith", "CarpentersShop"
              makes: how many at once; seconds: how long; upTo: the store it stops at
              stock: { "wood": 2 }  (wood, rock, iron, grain, meat, fruit, wool, cotton, clothes, tools)
              items: { "flour": 2 } (the game's items, or a mod's)
              stationLevel: 1 to 3 (may be left out); toOrder: true if it is made only when you order it

BUILDINGS
  id, name, about
  like        the building it looks and works like, such as "Tavern", "House", "Bakery"
  extraCost   what it costs on top of that building: { "wood": 15 } (the same goods as in "stock" above)
  work        how fast its people work: 1 is the same (0.5 to 2; may be left out)
  happiness   happiness for the whole town while it stands: 0 to 5 (all mod buildings together: 10 at most)
