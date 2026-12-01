# Companion immersion — 1 December 2026

Implemented on `companion-immersion`, based on `ff917a8e`. Not deployed or pushed. The live checkout is unchanged.

## Player changes

- Party panel combines the existing six soldier followers and one named expedition companion. Existing recruitment, equipment, damage, recovery and ownership rules remain authoritative. Portraits reuse current complete sprites; no hero rig or new artwork dependency.
- Talk, Follow, Hold, Regroup, Retreat and Dismiss; health, order, condition, relationship stage, injured members and native recovery controls. Party state is private to its owner. Mute is saved.
- Contextual conversations cover condition, surroundings, the tracked story, biography, shared memories, rest and introductions to an actual nearby friendly contact. Conversations use the existing physical hold and damage/range interruption rules. Existing optional local-model wording receives bounded facts; Off remains native and calls no model. Models make no state changes.
- Outdoor followers reuse native movement and pathfinding, with bounded hero breadcrumbs for obstructed formation slots. Named companions use the same movement hook. Interior followers use separate nearby slots, safe prop idles and clear sight tests; hostile-room combat remains native.
- Saved relationships have three stages (Acquainted, Companion, Trusted). Native rescues, clues, clearing locations, decisions, quest endings and recovery supply memories and bond milestones. Greetings give no bond. Trusted companions offer +5 skill experience once per game day in a safe room. Aveline and Alden can express different views about decisions. Occasional two-person remarks use actual party members; chatter has a 30-game-second cooldown and can be muted.
- Three personal story arcs use the existing journal, interactions, supplies, encounters, decisions, rewards and world improvements: Alden's **A road kept open**, Neri's **Read the trail**, Aveline's **Room at the sanctuary**. They unlock through actual recruitment, remain playable after dismissal, and retain existing missing-contact handling. Existing ten storylines remain available. A travelling named contact counts as present for its story.
- Hesta prefers a real Blacksmith building when one exists; the previous shared smithy-interior match could place her at a charcoal burner. Existing fallback remains when that building does not exist.

## Performance design and measurements

Social processing runs once per simulation second, with no model wait in the simulation. Private party snapshots are content-deduplicated; rendering occurs on changed state while the panel is open. Runtime data uses weak player keys. Per hero: 32 remembered people, 8 memories and 128 bond milestone keys per person; 128 breadcrumb samples. Wildlife observation examines at most 192 animals. Recovery lists paginate 24 patients.

Synthetic measurement: seven party members plus 1,000 background actors, 150 social updates. Final sample averaged **0.106 ms**, **p95 0.283 ms**; earlier runs p95 0.178–0.221 ms. This measures the social update, not total simulation, pathfinding or GPU frame time. It does not certify 100 FPS; use the game's performance overlay on James's display for that check. The existing catch-up/teleport and follower caps are unchanged.

## Validation

- Type checks: shared, server, client passed. Production client build passed (existing large-bundle warning).
- Targeted suites **9/9**: adventure-experience, adventure, companion-immersion, conversation-hold, followers, forest-column, llm-integration, llm-phase3, save-load.
- Final targeted rerun companion-immersion and llm-phase3 **2/2**. Companion suite covers 12 scenarios; LLM phase 3 covers 26 checks using a fake HTTP model only.
- Smoke **35/35**. Tests booted private servers with fresh temporary saves and test hooks; no live server or saves used.
- All three new stories completed through native objectives, cage/note interactions and decisions; rewards apply once. Ownership, invalid commands, hold/regroup/retreat, conversation interruption, dismissal/recruitment, bounded memory, lessons and save/load covered.
- One-off private Chrome readiness review checked two followers, orders, mute, opening the conversation and recruiting Alden with a loaded named portrait; zero browser errors or failed art requests. Screenshots were reviewed; panel background and toolbar offset corrected. This is not a substitute for James's play checklist below.

Two pre-existing test fixture assumptions were corrected without removing assertions: follower combat advances its spell clock and avoids an invulnerable hero winning enemy target selection; smoke captures the actual family-parting response before a later close overwrites it. Adventure tests now explicitly cover all 13 stories. Six protected historical tests were untouched.

## James's browser checklist

1. Recruit Alden, Neri or Aveline through the journal after the existing rescue prerequisite, and ask soldiers to follow. Open Party; check names, portraits, health and orders.
2. Walk through forest/gates, then enter a tavern, stairs, cave and ruin. Check following, distinct indoor positions, door clearance, combat, retreat and recovery.
3. Talk from Party or interact nearby. Ask about condition, place, objective and shared history. Check the companion stops, then resumes on Farewell, walking away or combat. Optional local Talk wording must fall back with the model unavailable.
4. Complete each companion's story, including its decision and aftermath. Recruit a different named companion, save/load, then return: memories and story access should persist.
5. Earn Trusted through actual adventures, practise in a safe room, then try again the same day. Mute chatter, save/load, and confirm the preference stays saved.
6. Use `?perf=1` on the normal play machine in a busy town/forest with a full party, including optional model Talk. Compare frame/tick times with the release baseline; the synthetic social measurement alone does not establish 100 FPS.
