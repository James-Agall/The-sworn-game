# Boat art handoff

Copy these 44 PNGs to client/public/sprites/boats/ on the boat branch and repack the atlas. Keep each sprite centred. Bow faces right. Use the boat's heading for orientation.

While under way loop rowboatRow, fishingBoatSail, riverBargeMove, seaShipSail or pirateShipSail, indices 0–3 at 180 ms. Place boatWake behind the stern, its right tip at the stern. Use the original still texture for stopped boats or incomplete rows.

On a confirmed sinking play the matching boat name + Sink, indices 0–3 once, then remove. Do not trigger on visibility changes. No boat runtime changes are included here.
