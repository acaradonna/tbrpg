# AGENTS.md

This repo is designed to work well with AI coding agents and human contributors.

## What this project is

- A **data-driven**, **deterministic** turn-based RPG engine (`packages/engine`)
- A thin **persistence layer** (`packages/persistence`)
- A **web playtest harness** (`apps/web`)

## Golden rules (please follow)

- **Keep the engine pure**: `@tbrpg/engine` must not depend on DOM, filesystem, or timers.
- **Preserve determinism**: all randomness must come from the battle’s seeded RNG state.
- **No arbitrary code in JSON**: game content is data (validated), not scripts.
- **Add tests with new mechanics**: if you change combat logic or data format, add/adjust tests.

## Where to put things

- **Engine logic**: `packages/engine/src/**`
- **Persistence adapters**: `packages/persistence/src/**`
- **Sample content**: `data/sample-game/gameData.json`
  - Web UI serves a copy: `apps/web/public/sample-game/gameData.json`
- **Authoring docs**: `docs/game-data.md` and `docs/engine-usage.md`
- **Project intent**: `plan.md`, `backlog.md`, `tasks.md`

## Commands to run before finishing work

```bash
pnpm test
pnpm build
pnpm typecheck
```

## Suggested workflow

1. Pick the next item from `tasks.md` (small) or `backlog.md` (bigger).
2. Implement in engine first, then update sample JSON + UI.
3. Update docs if the JSON shape or behavior changes.


