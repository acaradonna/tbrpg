# tbrpg — Plan / Project Charter

This file exists to preserve **intent + constraints** across sessions. It should change slowly.

## Vision

Build a **fun, turn-based, stat-driven RPG engine** (inspired by Pokémon / Golden Sun / FF) that is:

- **Data-driven**: you can create entirely new games by swapping JSON content (characters, moves, statuses, items, XP tracks).
- **Deterministic**: battles are reproducible with the same seed + inputs (great for debugging/balancing and bot fairness).
- **Reusable**: core engine is headless and can be used by web apps, Discord bots, CLIs, etc.

## Non-goals (for now)

- Real-time combat (ATB) or multiplayer netcode.
- A full content pipeline/editor (we’ll iterate later; JSON is fine for MVP).
- A polished “game” with exploration/story (the repo is an engine + test harness first).

## Product shape

- **Core engine**: `packages/engine` (pure simulation; no DOM/fs/timers)
- **Persistence layer**: `packages/persistence` (interfaces + adapters; DB-ready)
- **Playtest UI**: `apps/web` (thin harness for selecting characters and running fights)
- **Content**: `data/` (source JSON) and `apps/web/public/` (served JSON)

## Core concepts (terminology)

- **GameData**: validated JSON definitions (stats, moves, items, statuses, xpTracks, characters, rules)
- **CampaignState**: persistent progression state (characters’ XP, inventory, equipment, leveled stats)
- **BattleState**: ephemeral combat state (HP/resources, active statuses, turn order, RNG state, rewards)
- **EngineEvent**: structured event log emitted as the battle resolves (for UI display + replay)
- **Seeded RNG**: RNG state is part of battle state, enabling deterministic replay

## Current implementation status (what’s already built)

- [x] Zod-validated `GameData` + friendly validation errors (`parseGameData`)
- [x] Seeded RNG + dice roller + deterministic tests
- [x] Battle MVP: initiative, legal actions, action application, AI step, event log
- [x] Status triggers + status stat modifiers (MVP: `OnTurnStart`/`OnTurnEnd`)
- [x] Campaign progression: XP tracks → levels → stat growth; inventory + equipment stat mods
- [x] Persistence adapters: localStorage (browser) + JSON file (node) + in-memory
- [x] Web UI: select → confirm → battle → results (saved locally)
- [x] Sample game JSON + docs

## Design principles (decisions that should rarely change)

- **Pure core**: engine functions are deterministic reducers (input state → output state + events).
- **No arbitrary code in JSON**: game content is defined via validated data, not `eval` or embedded scripts.
- **IDs over references**: stable IDs everywhere; cross-references are validated.
- **Extensions via registries, not giant DSLs**: add new effect types/triggers as code, keep JSON simple.

## Roadmap milestones (high-level)

### Next (near-term)

- Expand triggers: `OnBeforeAction`, `OnAfterAction`, `OnDamageTaken`, `OnDamageDealt`
- Add **item usage in battle** (consumables), and equipment-trigger support
- Improve targeting and multi-combatant support (parties)
- Better UI ergonomics: turn order display, status tooltips, better log filtering

### Later

- Elemental affinities / resistances
- Loot tables, crafting, quests, factions/reputation
- Bot adapter package (`@tbrpg/discord`) with command routing + persistence integration

## How to run

```bash
pnpm install
pnpm dev
```

Web preview (production build):

```bash
pnpm --filter @tbrpg/web preview -- --host 0.0.0.0 --port 4173 --strictPort
```

## Related docs

- `docs/game-data.md`: authoring `gameData.json`
- `docs/engine-usage.md`: headless engine API usage
- `backlog.md`: prioritized ideas
- `tasks.md`: “what to do next” checklist


