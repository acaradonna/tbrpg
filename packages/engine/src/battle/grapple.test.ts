import { describe, expect, it } from "vitest";
import { applyAction, createBattle, getActiveCombatantId, getLegalActions } from "./battle";
import { parseGameData } from "../data/gameData";

function makeGrappleGameData(opts: { grapplerStr: number; victimStr: number }) {
  return parseGameData({
    dataVersion: 1,
    rules: { hpStatId: "hp", speedStatId: "spd", battleRewards: { winXp: {}, winItems: [] } },
    stats: [
      { id: "hp", name: "HP" },
      { id: "spd", name: "Speed" },
      { id: "str", name: "Strength" },
      { id: "def", name: "Defense" }
    ],
    xpTracks: [],
    moves: [
      {
        id: "strike",
        name: "Strike",
        target: "Enemy",
        effects: [
          {
            type: "DealDamage",
            resourceStat: "hp",
            roll: { count: 1, sides: 6, bonus: 0 },
            attackStat: "str",
            defenseStat: "def",
            accuracy: 1
          }
        ]
      },
      {
        id: "restrain",
        name: "Restrain",
        target: "Enemy",
        requirements: {
          actorHasStatusIds: [],
          actorHasLinkedStatusIds: [],
          forbidActorStatusIds: ["restraining", "restrained"],
          targetHasStatusIds: [],
          targetHasLinkedStatusIds: [],
          forbidTargetStatusIds: ["restraining", "restrained"]
        },
        effects: [
          {
            type: "StatContest",
            context: "Restrain",
            sourceStatId: "str",
            targetStatId: "str",
            sourceRoll: { count: 1, sides: 2, bonus: 0 },
            targetRoll: { count: 1, sides: 2, bonus: 0 },
            successIf: "SourceGreater",
            successEffects: [
              { type: "ApplyStatus", target: "Self", statusId: "restraining", linkTo: "Target" },
              { type: "ApplyStatus", target: "Target", statusId: "restrained", linkTo: "Source" }
            ],
            failureEffects: []
          }
        ]
      },
      {
        id: "noogie",
        name: "Noogie",
        target: "Enemy",
        requirements: {
          actorHasStatusIds: [],
          actorHasLinkedStatusIds: ["restraining"],
          forbidActorStatusIds: [],
          targetHasStatusIds: [],
          targetHasLinkedStatusIds: ["restrained"],
          forbidTargetStatusIds: []
        },
        effects: [
          {
            type: "DealDamage",
            resourceStat: "hp",
            roll: { count: 1, sides: 4, bonus: 0 },
            attackStat: "str",
            defenseStat: "def",
            accuracy: 1
          }
        ]
      },
      {
        id: "releaseHold",
        name: "Release Hold",
        target: "Enemy",
        requirements: {
          actorHasStatusIds: [],
          actorHasLinkedStatusIds: ["restraining"],
          forbidActorStatusIds: [],
          targetHasStatusIds: [],
          targetHasLinkedStatusIds: ["restrained"],
          forbidTargetStatusIds: []
        },
        effects: [
          { type: "RemoveStatus", target: "Target", statusId: "restrained", linkedTo: "Source" },
          { type: "RemoveStatus", target: "Self", statusId: "restraining", linkedTo: "Target" }
        ]
      },
      {
        id: "breakFree",
        name: "Attempt to Break Free",
        target: "Enemy",
        requirements: {
          actorHasStatusIds: [],
          actorHasLinkedStatusIds: ["restrained"],
          forbidActorStatusIds: [],
          targetHasStatusIds: [],
          targetHasLinkedStatusIds: ["restraining"],
          forbidTargetStatusIds: []
        },
        effects: [
          {
            type: "StatContest",
            context: "BreakFree",
            sourceStatId: "str",
            targetStatId: "str",
            sourceRoll: { count: 1, sides: 2, bonus: 0 },
            targetRoll: { count: 1, sides: 2, bonus: 0 },
            successIf: "SourceGreaterOrEqual",
            successEffects: [
              { type: "RemoveStatus", target: "Self", statusId: "restrained", linkedTo: "Target" },
              { type: "RemoveStatus", target: "Target", statusId: "restraining", linkedTo: "Source" }
            ],
            failureEffects: []
          }
        ]
      },
      {
        id: "cry",
        name: "Cry",
        target: "Self",
        requirements: {
          actorHasStatusIds: ["restrained"],
          actorHasLinkedStatusIds: [],
          forbidActorStatusIds: [],
          targetHasStatusIds: [],
          targetHasLinkedStatusIds: [],
          forbidTargetStatusIds: []
        },
        effects: [{ type: "AddResource", resourceStat: "hp", amount: 0 }]
      }
    ],
    statuses: [
      {
        id: "restrained",
        name: "Restrained",
        allowOnlyMoveIds: ["breakFree", "cry"]
      },
      {
        id: "restraining",
        name: "Restraining",
        allowOnlyMoveIds: ["noogie", "releaseHold"]
      }
    ],
    items: [],
    characters: [
      {
        id: "grappler",
        name: "Grappler",
        baseStats: { hp: 20, spd: 10, str: opts.grapplerStr, def: 0 },
        moveIds: ["strike", "restrain", "noogie", "releaseHold"]
      },
      {
        id: "victim",
        name: "Victim",
        baseStats: { hp: 20, spd: 9, str: opts.victimStr, def: 0 },
        moveIds: ["strike", "breakFree", "cry"]
      }
    ]
  });
}

describe("grappling (restrain / restrained)", () => {
  it("applies linked statuses and restricts legal moves", () => {
    const gameData = makeGrappleGameData({ grapplerStr: 100, victimStr: 0 });

    let { nextState: state } = createBattle(gameData, {
      seed: 1,
      combatants: [
        { combatantId: "p1", characterId: "grappler", controller: "Player" },
        { combatantId: "p2", characterId: "victim", controller: "Player" }
      ]
    });

    // p1 should be first (higher spd)
    expect(getActiveCombatantId(state)).toBe("p1");

    // Before grapple: p1 can restrain; noogie isn't legal yet.
    const pre = getLegalActions(gameData, state, "p1").map((a) => a.moveId);
    expect(pre).toContain("restrain");
    expect(pre).not.toContain("noogie");

    // Use restrain on p2
    const restrainAction = getLegalActions(gameData, state, "p1").find((a) => a.moveId === "restrain")!;
    state = applyAction(gameData, state, restrainAction).nextState;

    const p1 = state.combatants["p1"]!;
    const p2 = state.combatants["p2"]!;

    expect(p1.statuses.some((s) => s.statusId === "restraining" && s.linkedToCombatantId === "p2")).toBe(true);
    expect(p2.statuses.some((s) => s.statusId === "restrained" && s.linkedToCombatantId === "p1")).toBe(true);

    // While restraining: p1 only has noogie/releaseHold
    const p1Moves = getLegalActions(gameData, state, "p1").map((a) => a.moveId);
    expect(p1Moves.sort()).toEqual(["noogie", "releaseHold"].sort());

    // While restrained: p2 only has breakFree/cry
    const p2Moves = getLegalActions(gameData, state, "p2").map((a) => a.moveId);
    expect(p2Moves.sort()).toEqual(["breakFree", "cry"].sort());
  });

  it("breakFree removes linked statuses on success", () => {
    const gameData = makeGrappleGameData({ grapplerStr: 0, victimStr: 100 });

    // Start already in a grapple (linked both ways).
    let { nextState: state } = createBattle(gameData, {
      seed: 2,
      combatants: [
        {
          combatantId: "p1",
          characterId: "grappler",
          controller: "Player",
          statuses: [{ statusId: "restraining", stacks: 1, linkedToCombatantId: "p2" }]
        },
        {
          combatantId: "p2",
          characterId: "victim",
          controller: "Player",
          statuses: [{ statusId: "restrained", stacks: 1, linkedToCombatantId: "p1" }]
        }
      ]
    });

    // It's p1's turn first (higher spd). Use any legal restraining move so we advance to p2's turn.
    const p1Noogie = getLegalActions(gameData, state, "p1").find((a) => a.moveId === "noogie");
    expect(p1Noogie).toBeDefined();
    state = applyAction(gameData, state, p1Noogie!).nextState;

    // Now it should be p2's turn.
    expect(getActiveCombatantId(state)).toBe("p2");

    const breakFree = getLegalActions(gameData, state, "p2").find((a) => a.moveId === "breakFree")!;
    state = applyAction(gameData, state, breakFree).nextState;

    expect(state.combatants["p1"]!.statuses.length).toBe(0);
    expect(state.combatants["p2"]!.statuses.length).toBe(0);
  });
});


