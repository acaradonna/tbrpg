import { describe, expect, it } from "vitest";
import { applyAction, createBattle, getActiveCombatantId, getLegalActions, isAiTurn, stepAiTurn } from "./battle";
import { parseGameData } from "../data/gameData";
import type { EngineEvent } from "../sim/events";

function buildTestGameData() {
  return parseGameData({
    dataVersion: 1,
    rules: { hpStatId: "hp", speedStatId: "spd" },
    stats: [
      { id: "hp", name: "HP" },
      { id: "spd", name: "Speed" },
      { id: "atk", name: "Attack" },
      { id: "def", name: "Defense" }
    ],
    xpTracks: [],
    statuses: [],
    items: [],
    moves: [
      {
        id: "punch",
        name: "Punch",
        target: "Enemy",
        effects: [
          {
            type: "DealDamage",
            resourceStat: "hp",
            roll: { count: 1, sides: 6, bonus: 0 },
            attackStat: "atk",
            defenseStat: "def"
          }
        ]
      },
      {
        id: "healSelf",
        name: "Heal Self",
        target: "Self",
        effects: [{ type: "Heal", resourceStat: "hp", roll: { count: 1, sides: 4, bonus: 0 } }]
      }
    ],
    characters: [
      {
        id: "hero",
        name: "Hero",
        baseStats: { hp: 18, spd: 10, atk: 4, def: 1 },
        moveIds: ["punch"]
      },
      {
        id: "enemy",
        name: "Enemy",
        baseStats: { hp: 18, spd: 9, atk: 3, def: 2 },
        moveIds: ["punch", "healSelf"]
      }
    ]
  });
}

function runScript(seed: number | string) {
  const gameData = buildTestGameData();
  let { nextState: state, events } = createBattle(gameData, {
    seed,
    combatants: [
      { combatantId: "p1", characterId: "hero", controller: "Player" },
      { combatantId: "p2", characterId: "enemy", controller: "AI" }
    ]
  });

  const log: EngineEvent[] = [...events];

  // Simple script: player always uses first legal move; AI uses stepAiTurn.
  for (let safety = 0; safety < 50 && !state.isComplete; safety++) {
    if (isAiTurn(state)) {
      const res = stepAiTurn(gameData, state);
      state = res.nextState;
      log.push(...res.events);
      continue;
    }

    const actorId = getActiveCombatantId(state);
    const legal = getLegalActions(gameData, state, actorId);
    const res = applyAction(gameData, state, legal[0]!);
    state = res.nextState;
    log.push(...res.events);
  }

  return { state, log };
}

describe("battle reducer determinism", () => {
  it("produces identical state+events for the same seed and inputs", () => {
    const a = runScript(12345);
    const b = runScript(12345);

    expect(a.state).toEqual(b.state);
    expect(a.log).toEqual(b.log);
  });
});


