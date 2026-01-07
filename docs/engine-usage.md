# Engine usage (headless)

The engine is designed to be used in **any environment** (web UI, Discord bot, CLI, etc) by importing the `@tbrpg/engine` package.

## Loading game data

```ts
import { parseGameData } from "@tbrpg/engine";

const gameData = parseGameData(json);
```

## Campaign state (progression, inventory, equipment)

Create a new campaign from `GameData`:

```ts
import { createNewCampaign } from "@tbrpg/engine";

const campaign = createNewCampaign(gameData, { campaignId: "default" });
```

Persist it using `@tbrpg/persistence` adapters.

## Starting a battle

Create a battle using character snapshots from your campaign:

```ts
import { createBattleFromCampaign } from "@tbrpg/engine";

const { nextState: battle, events } = createBattleFromCampaign(gameData, campaign, {
  seed: "any-string-or-number",
  playerCharacterId: "emberMage",
  enemyCharacterId: "stoneKnight"
});
```

## Stepping the battle

- Player turn: choose an action from `getLegalActions()` and apply it via `applyAction()`.\n- AI turn: call `stepAiTurn()`.\n\n```ts
import { applyAction, getActiveCombatantId, getLegalActions, isAiTurn, stepAiTurn } from "@tbrpg/engine";

let state = battle;
const log = [...events];

while (!state.isComplete) {
  if (isAiTurn(state)) {
    const r = stepAiTurn(gameData, state);
    state = r.nextState;
    log.push(...r.events);
    continue;
  }

  const actorId = getActiveCombatantId(state);
  const legal = getLegalActions(gameData, state, actorId);

  // Choose one (UI, bot command, etc)
  const chosen = legal[0];

  const r = applyAction(gameData, state, chosen);
  state = r.nextState;
  log.push(...r.events);
}
```

## Applying rewards back to the campaign

Once battle is complete:

```ts
import { applyBattleResultsToCampaign } from "@tbrpg/engine";

const { nextCampaign, summary } = applyBattleResultsToCampaign(gameData, campaign, state);
```

- `summary` reports XP gained, levels gained, and items gained per character.\n- `nextCampaign` contains updated base stats (from level-ups), XP totals, and inventory.

## Determinism / replays

Battles are deterministic when:\n- you keep the same `seed`\n- you apply the same sequence of player actions\n\nThis makes debugging and balancing much easier (reproducible bug reports and replay tests).


