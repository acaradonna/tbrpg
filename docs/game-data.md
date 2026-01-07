# Game data authoring (`gameData.json`)

The engine is **data-driven**: characters, moves, items, and statuses are defined in JSON and validated at runtime via `parseGameData()`.

The sample ruleset lives at:

- `data/sample-game/gameData.json` (source-of-truth copy)
- `apps/web/public/sample-game/gameData.json` (served to the web UI)

## Top-level shape

```json
{
  "dataVersion": 1,
  "rules": { "...": "..." },
  "stats": [],
  "xpTracks": [],
  "moves": [],
  "statuses": [],
  "items": [],
  "characters": []
}
```

### IDs

Most entities have an `id` which must match:

- `^[a-zA-Z0-9._-]+$`

All IDs must be **unique within their type** (e.g., two moves can’t share the same `id`).

## `rules`

```json
{
  "hpStatId": "hp",
  "speedStatId": "spd",
  "battleRewards": {
    "winXp": { "combat": 10 },
    "winItems": [{ "itemId": "potion", "quantity": 1 }]
  }
}
```

- `hpStatId`: which stat is treated as the HP resource.
- `speedStatId`: which stat is used for turn order.
- `battleRewards`:
  - `winXp`: XP tracks granted to the winning character (trackId → amount).
  - `winItems`: items granted to the winner.

## `stats`

Defines stat IDs and display names:

```json
[{ "id": "atk", "name": "Attack" }]
```

Stats are referenced by ID in moves, statuses, items, characters, and XP tracks.

## `xpTracks`

XP tracks are **independent** (combat XP, reputation XP, skill XP, etc).

```json
{
  "id": "combat",
  "name": "Combat",
  "levelThresholds": [0, 10, 25],
  "statIncreasesPerLevel": { "hp": 5, "atk": 1 }
}
```

- `levelThresholds` are cumulative thresholds. Example: `[0, 10, 25]` yields levels 1..3.
- `statIncreasesPerLevel` applies when a character levels up in this track.

## `moves`

Moves are actions characters can take. A move has an `effects` array.

```json
{
  "id": "strike",
  "name": "Strike",
  "target": "Enemy",
  "effects": [{ "type": "DealDamage", "...": "..." }]
}
```

Moves may also define:

- `tags`: free-form tags (IDs) used for filtering/UX
- `requirements`: status-based gating for when the move is legal

Example `requirements`:

```json
{
  "requirements": {
    "actorHasStatusIds": ["restrained"],
    "actorHasLinkedStatusIds": [],
    "forbidActorStatusIds": [],
    "targetHasStatusIds": [],
    "targetHasLinkedStatusIds": [],
    "forbidTargetStatusIds": []
  }
}
```

### Available effect types (current MVP)

- `DealDamage`
- `Heal`
- `ApplyStatus`
- `RemoveStatus`
- `ModifyStat`
- `AddResource`
- `RemoveResource`
- `Cleanse`
- `GrantXp`
- `GrantItem`
- `StatContest`

#### `DealDamage`

```json
{
  "type": "DealDamage",
  "resourceStat": "hp",
  "roll": { "count": 1, "sides": 6, "bonus": 0 },
  "attackStat": "atk",
  "defenseStat": "def",
  "accuracy": 0.9,
  "critChance": 0.1,
  "critMultiplier": 2
}
```

Damage formula (MVP): `floor(rollTotal + atk - def)`, clamped to ≥ 0.

#### `ApplyStatus`

```json
{ "type": "ApplyStatus", "statusId": "poisoned", "chance": 0.7 }
```

Optional grappling helper:

```json
{ "type": "ApplyStatus", "statusId": "restrained", "target": "Target", "linkTo": "Source" }
```

`linkTo` stores a reference to `"Source"` or `"Target"` inside the applied status instance. This enables paired states like grapples.

#### `RemoveStatus`

```json
{ "type": "RemoveStatus", "statusId": "poisoned" }
```

Optional linked removal:

```json
{ "type": "RemoveStatus", "statusId": "restrained", "target": "Self", "linkedTo": "Target" }
```

If `linkedTo` is set, it only removes status instances linked to that combatant.

#### `ModifyStat`

```json
{ "type": "ModifyStat", "statId": "def", "add": 2, "durationTurns": 2 }
```

Stat modifiers from `ModifyStat` expire after `durationTurns` (counted down on the affected combatant’s turns).

#### `Cleanse`

```json
{ "type": "Cleanse", "byTag": "poison" }
```

Either `byTag` or `byStatusId` is required.

#### `StatContest`

A deterministic opposed check (great for grapples, stuns, shoves, etc):

```json
{
  "type": "StatContest",
  "context": "Restrain",
  "sourceStatId": "str",
  "targetStatId": "str",
  "sourceRoll": { "count": 1, "sides": 20 },
  "targetRoll": { "count": 1, "sides": 20 },
  "successIf": "SourceGreater",
  "successEffects": [
    { "type": "ApplyStatus", "statusId": "restrained", "target": "Target", "linkTo": "Source" }
  ],
  "failureEffects": []
}
```

It rolls both sides, compares totals, emits a `StatContestResolved` event, then applies either `successEffects` or `failureEffects`.

## `statuses`

Statuses can:

- add stat modifiers
- run effects on triggers (e.g., poison ticks)
- restrict available moves (e.g., restrained only allows “break free”)

```json
{
  "id": "poisoned",
  "name": "Poisoned",
  "durationTurns": 3,
  "tags": ["poison"],
  "modifiers": [{ "statId": "spd", "add": -1 }],
  "triggers": [
    {
      "when": "OnTurnStart",
      "effects": [{ "type": "RemoveResource", "resourceStat": "hp", "amount": 2 }]
    }
  ]
}
```

### Status move restrictions (grappling-style)

Statuses can restrict legal moves:

- `allowOnlyMoveIds`: if non-empty, the actor can only use these moves
- `allowOnlyMoveTags`: same, but tag-based
- `forbidMoveIds` / `forbidMoveTags`: remove moves from the legal set

When multiple statuses apply `allowOnly*` restrictions, the engine intersects them (you must satisfy all restrictions).

### Trigger timings (current MVP)

- `OnBattleStart`, `OnBattleEnd` (reserved; not fired yet in MVP UI flow)
- `OnTurnStart`, `OnTurnEnd`
- `OnBeforeAction`, `OnAfterAction` (reserved; not fired yet)
- `OnDamageTaken`, `OnDamageDealt` (reserved; not fired yet)

In the MVP battle reducer:

- `OnTurnStart` and `OnTurnEnd` triggers run.

## `items`

Two item kinds:

### Consumable

```json
{
  "id": "potion",
  "kind": "Consumable",
  "name": "Potion",
  "effects": [{ "type": "Heal", "resourceStat": "hp", "roll": { "count": 2, "sides": 4 } }]
}
```

### Equipment

```json
{
  "id": "ironSword",
  "kind": "Equipment",
  "name": "Iron Sword",
  "slot": "weapon",
  "modifiers": [{ "statId": "atk", "add": 2 }]
}
```

Equipment modifiers are applied when creating a battle from a campaign (`createBattleFromCampaign()`).

## `characters`

```json
{
  "id": "emberMage",
  "name": "Ember Mage",
  "baseStats": { "hp": 28, "spd": 12, "atk": 6, "def": 2 },
  "moveIds": ["strike", "firstAid"],
  "startingInventory": [{ "itemId": "potion", "quantity": 2 }],
  "startingEquipment": { "weapon": "ironSword" }
}
```

## Validation and debugging

If JSON fails validation, `parseGameData()` throws a `GameDataValidationError` with a list of issues:

- path (like `moves.0.effects.1.statusId`)
- message

The web UI shows these errors on the error screen to make authoring iteration fast.
