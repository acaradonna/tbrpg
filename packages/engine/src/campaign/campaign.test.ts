import { describe, expect, it } from "vitest";
import { applyAction, getActiveCombatantId, getLegalActions, isAiTurn, stepAiTurn } from "../battle/battle";
import { applyBattleResultsToCampaign, createBattleFromCampaign, createNewCampaign } from "./campaign";
import { parseGameData } from "../data/gameData";

describe("campaign progression", () => {
  it("grants win XP and applies stat growth on level up", () => {
    const gameData = parseGameData({
      dataVersion: 1,
      rules: {
        hpStatId: "hp",
        speedStatId: "spd",
        battleRewards: { winXp: { combat: 10 }, winItems: [] }
      },
      stats: [
        { id: "hp", name: "HP" },
        { id: "spd", name: "Speed" },
        { id: "atk", name: "Attack" },
        { id: "def", name: "Defense" }
      ],
      xpTracks: [
        {
          id: "combat",
          name: "Combat",
          levelThresholds: [0, 10, 30],
          statIncreasesPerLevel: { hp: 5, atk: 1 }
        }
      ],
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
        }
      ],
      characters: [
        {
          id: "hero",
          name: "Hero",
          baseStats: { hp: 30, spd: 10, atk: 10, def: 5 },
          moveIds: ["punch"]
        },
        {
          id: "enemy",
          name: "Enemy",
          baseStats: { hp: 10, spd: 9, atk: 2, def: 1 },
          moveIds: ["punch"]
        }
      ]
    });

    let campaign = createNewCampaign(gameData, { campaignId: "t" });
    const beforeHero = campaign.characters["hero"]!;
    expect(beforeHero.baseStats.hp).toBe(30);
    expect(beforeHero.baseStats.atk).toBe(10);

    let { nextState: battle } = createBattleFromCampaign(gameData, campaign, {
      seed: 123,
      playerCharacterId: "hero",
      enemyCharacterId: "enemy"
    });

    // Drive the battle to completion
    for (let safety = 0; safety < 50 && !battle.isComplete; safety++) {
      if (isAiTurn(battle)) {
        battle = stepAiTurn(gameData, battle).nextState;
        continue;
      }
      const actorId = getActiveCombatantId(battle);
      const legal = getLegalActions(gameData, battle, actorId);
      battle = applyAction(gameData, battle, legal[0]!).nextState;
    }

    expect(battle.isComplete).toBe(true);
    expect(battle.winnerCombatantId).toBe("p1");

    const res = applyBattleResultsToCampaign(gameData, campaign, battle);
    campaign = res.nextCampaign;

    const afterHero = campaign.characters["hero"]!;
    expect(res.summary.winnerCharacterId).toBe("hero");
    expect(res.summary.perCharacter["hero"]!.xpGained.combat).toBe(10);
    expect(afterHero.baseStats.hp).toBe(35);
    expect(afterHero.baseStats.atk).toBe(11);
  });
});


