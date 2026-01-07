# tbrpg — Backlog

This is the **prioritized feature backlog**. It can be large, but should be organized and easy to scan.

Guidelines:

- Prefer small, shippable slices.
- New systems should come with at least one sample JSON example and a test.

## Now (next 1–3 sessions)

- [ ] **Battle items**: allow using `Consumable` items during battle (UI + engine action + event).
- [ ] **More triggers**: implement and expose `OnBeforeAction`/`OnAfterAction` in the battle reducer.
- [ ] **Damage triggers**: implement `OnDamageTaken` and `OnDamageDealt` (good for thorns/lifesteal).
- [ ] **Turn order UI**: show the upcoming turn order / active speed value.
- [ ] **Status UX**: tooltip/hover for status details, show remaining turns more clearly.
- [ ] **AI improvements**: simple heuristics (heal when low, cleanse poison, etc).

## Soon

### Combat depth

- [ ] **Targeting patterns**: self, single enemy, random enemy, all enemies, ally, all allies.
- [ ] **Resource system**: add MP/energy + move costs + regen.
- [ ] **Cooldowns/charges**: move cooldowns, limited uses, channeling.
- [ ] **Accuracy/evasion stat hooks**: map to stats instead of per-move constants.
- [ ] **Damage formulas in rules**: allow selecting formula presets in JSON (without arbitrary code).

### Status/effect system

- [ ] **Stacks policies**: separate stack count vs duration refresh behavior for more flexibility.
- [ ] **Immunities**: tag-based immunity/resistance rules.
- [ ] **Diminishing returns**: optional DR on repeated CC.
- [ ] **Dispel types**: cleanse by tag/category, or “buff-only” dispel.

### Progression and meta

- [ ] **Multiple XP tracks in sample**: add e.g. `reputation.guildA` and `skill.sword`.
- [ ] **Unlocks**: moves unlocked at levels; equipment slots unlocked by level.
- [ ] **Loot tables**: battle rewards defined as weighted tables instead of fixed items.

### Persistence and integration

- [ ] **Storage interface evolution**: split campaign vs per-player vs per-guild (Discord-ready).
- [ ] **Migration strategy**: dataVersion migrations for long-running saves.
- [ ] **Discord adapter package**: command parsing → engine actions → rendering outputs.

## Later (bigger systems)

- [ ] **Parties**: 2–6 combatants per side; formations.
- [ ] **Elemental affinities**: weak/resist/immune and elemental statuses.
- [ ] **Summons / companions**: Golden Sun-style summons as effects/resources.
- [ ] **Crafting + economy**: item recipes, shops, currency.
- [ ] **Quest system**: objectives + rewards + unlocks (mostly out-of-combat).

## Quality / DX

- [ ] **CI**: run `pnpm test` + `pnpm build` + `pnpm typecheck` on PRs.
- [ ] **Content authoring helpers**: scripts to validate JSON and show errors nicely in CLI.
- [ ] **Balance harness**: scripted sim runner to compute win rates across seeds.
- [ ] **Snapshot tests for event logs**: ensure changes don’t unintentionally alter combat outputs.


