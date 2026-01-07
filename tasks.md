# tbrpg — Tasks

This file is meant to be **small and actionable**. If something becomes a “big idea”, move it to `backlog.md`.

## Current focus

Make the playtest loop more representative of real RPG gameplay:

- items in battle
- richer trigger timings
- improved AI and targeting

## Next session checklist (recommended order)

- [ ] Add a new battle action: `UseItem` (consumables)  
  - [ ] engine: action type + legality checks (inventory qty) + apply effects
  - [ ] engine: emit events for item usage + item consumed
  - [ ] campaign: decrement inventory on use
  - [ ] web: UI buttons for usable items
  - [ ] tests: deterministic replay test covering item usage

- [ ] Implement `OnBeforeAction` / `OnAfterAction` triggers  
  - [ ] engine: fire triggers in reducer around move execution
  - [ ] sample JSON: add a status that cancels or modifies an action (e.g., “Stunned: 50% skip”)

- [ ] Implement `OnDamageTaken` / `OnDamageDealt` triggers  
  - [ ] engine: fire triggers from `DealDamage` resolution
  - [ ] sample JSON: add “Thorns” or “Lifesteal” equipment/status

## Hygiene (do these when touched)

- [ ] If you change JSON format, update `docs/game-data.md`
- [ ] Add or adjust tests to keep determinism guarantees
- [ ] Keep engine free of UI/persistence concerns

## Notes / decisions to remember

- The sample game is the primary “living spec”: `data/sample-game/gameData.json`
- Web UI consumes `apps/web/public/sample-game/gameData.json` (copy kept in sync)
- Determinism is a feature: always thread RNG through battle state updates


