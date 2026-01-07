import type { GameData, Item, XpTrack } from "../data/gameData";
import type { BattleState, CombatantInit, StatModifierInstance } from "../battle/battle";
import { createBattle } from "../battle/battle";

export type CampaignCharacter = {
  /** Stable id (usually the GameData character id) */
  id: string;
  name: string;
  baseStats: Record<string, number>;
  moveIds: string[];
  xp: Record<string, number>;
  /** itemId -> quantity */
  inventory: Record<string, number>;
  /** equipmentSlot -> itemId */
  equipment: Record<string, string>;
};

export type CampaignState = {
  campaignId: string;
  dataVersion: number;
  characters: Record<string, CampaignCharacter>;
};

function mustGetXpTrack(gameData: GameData, trackId: string): XpTrack {
  const track = gameData.xpTracks.find((t) => t.id === trackId);
  if (!track) throw new Error(`Unknown xpTrack id: ${trackId}`);
  return track;
}

function mustGetItem(gameData: GameData, itemId: string): Item {
  const item = gameData.items.find((i) => i.id === itemId);
  if (!item) throw new Error(`Unknown item id: ${itemId}`);
  return item;
}

/**
 * Returns the level for a given XP amount, using cumulative thresholds.
 *
 * Example: thresholds [0, 10, 25] yields:
 * - xp 0..9 => level 1
 * - xp 10..24 => level 2
 * - xp 25.. => level 3
 */
export function getTrackLevel(track: XpTrack, xp: number): number {
  let level = 0;
  for (const threshold of track.levelThresholds) {
    if (xp >= threshold) level++;
  }
  return level;
}

export function createNewCampaign(gameData: GameData, opts?: { campaignId?: string }): CampaignState {
  const campaignId = opts?.campaignId ?? "default";
  const characters: Record<string, CampaignCharacter> = {};

  for (const ch of gameData.characters) {
    const inventory: Record<string, number> = {};
    for (const entry of ch.startingInventory) {
      inventory[entry.itemId] = (inventory[entry.itemId] ?? 0) + entry.quantity;
    }

    characters[ch.id] = {
      id: ch.id,
      name: ch.name,
      baseStats: { ...ch.baseStats },
      moveIds: [...ch.moveIds],
      xp: {},
      inventory,
      equipment: { ...ch.startingEquipment }
    };
  }

  return { campaignId, dataVersion: gameData.dataVersion, characters };
}

export function addItemToInventory(character: CampaignCharacter, itemId: string, quantity: number): CampaignCharacter {
  if (!Number.isInteger(quantity) || quantity === 0) return character;
  const nextQty = (character.inventory[itemId] ?? 0) + quantity;
  const nextInv = { ...character.inventory };
  if (nextQty <= 0) delete nextInv[itemId];
  else nextInv[itemId] = nextQty;
  return { ...character, inventory: nextInv };
}

export function equipItem(
  gameData: GameData,
  character: CampaignCharacter,
  slot: string,
  itemId: string
): CampaignCharacter {
  const item = mustGetItem(gameData, itemId);
  if (item.kind !== "Equipment") throw new Error(`Item '${itemId}' is not Equipment`);
  if (item.slot !== slot) throw new Error(`Cannot equip '${itemId}' into slot '${slot}' (item.slot='${item.slot}')`);

  const owned = character.inventory[itemId] ?? 0;
  const alreadyEquipped = character.equipment[slot] === itemId;
  if (!alreadyEquipped && owned <= 0) throw new Error(`Character does not own item '${itemId}'`);

  // Unequip previous item (returns to inventory)
  let next = character;
  const prev = character.equipment[slot];
  if (prev && prev !== itemId) next = addItemToInventory(next, prev, 1);

  // Consume from inventory if newly equipping
  if (!alreadyEquipped) next = addItemToInventory(next, itemId, -1);

  return { ...next, equipment: { ...next.equipment, [slot]: itemId } };
}

export function getEquipmentStatModifiers(gameData: GameData, character: CampaignCharacter): StatModifierInstance[] {
  const mods: StatModifierInstance[] = [];
  for (const itemId of Object.values(character.equipment)) {
    const item = mustGetItem(gameData, itemId);
    if (item.kind !== "Equipment") continue;
    for (const m of item.modifiers) {
      mods.push({ statId: m.statId, add: m.add, mult: m.mult, sourceId: itemId });
    }
  }
  return mods;
}

export function grantXp(
  gameData: GameData,
  campaign: CampaignState,
  characterId: string,
  trackId: string,
  amount: number
): {
  nextCampaign: CampaignState;
  levelsGained: number;
  previousLevel: number;
  newLevel: number;
} {
  if (!Number.isInteger(amount) || amount === 0) {
    const character = campaign.characters[characterId];
    if (!character) throw new Error(`Unknown characterId: ${characterId}`);
    const track = mustGetXpTrack(gameData, trackId);
    const xp = character.xp[trackId] ?? 0;
    const level = getTrackLevel(track, xp);
    return { nextCampaign: campaign, levelsGained: 0, previousLevel: level, newLevel: level };
  }

  const character = campaign.characters[characterId];
  if (!character) throw new Error(`Unknown characterId: ${characterId}`);
  const track = mustGetXpTrack(gameData, trackId);

  const prevXp = character.xp[trackId] ?? 0;
  const nextXp = prevXp + amount;

  const previousLevel = getTrackLevel(track, prevXp);
  const newLevel = getTrackLevel(track, nextXp);
  const levelsGained = Math.max(0, newLevel - previousLevel);

  let nextStats = { ...character.baseStats };
  if (levelsGained > 0) {
    for (const [statId, inc] of Object.entries(track.statIncreasesPerLevel)) {
      nextStats[statId] = (nextStats[statId] ?? 0) + inc * levelsGained;
    }
  }

  const nextChar: CampaignCharacter = {
    ...character,
    baseStats: nextStats,
    xp: { ...character.xp, [trackId]: nextXp }
  };

  return {
    nextCampaign: { ...campaign, characters: { ...campaign.characters, [characterId]: nextChar } },
    levelsGained,
    previousLevel,
    newLevel
  };
}

export function createBattleFromCampaign(
  gameData: GameData,
  campaign: CampaignState,
  opts: {
    seed: number | string;
    battleId?: string;
    playerCharacterId: string;
    enemyCharacterId: string;
  }
) {
  const p1 = campaign.characters[opts.playerCharacterId];
  const p2 = campaign.characters[opts.enemyCharacterId];
  if (!p1) throw new Error(`Unknown playerCharacterId: ${opts.playerCharacterId}`);
  if (!p2) throw new Error(`Unknown enemyCharacterId: ${opts.enemyCharacterId}`);

  const combatants: CombatantInit[] = [
    {
      combatantId: "p1",
      characterId: p1.id,
      controller: "Player",
      name: p1.name,
      baseStats: p1.baseStats,
      moveIds: p1.moveIds,
      statModifiers: getEquipmentStatModifiers(gameData, p1)
    },
    {
      combatantId: "p2",
      characterId: p2.id,
      controller: "AI",
      name: p2.name,
      baseStats: p2.baseStats,
      moveIds: p2.moveIds,
      statModifiers: getEquipmentStatModifiers(gameData, p2)
    }
  ];

  return createBattle(gameData, { seed: opts.seed, battleId: opts.battleId, combatants });
}

export type CampaignBattleRewardsSummary = {
  winnerCharacterId: string | null;
  perCharacter: Record<
    string,
    {
      xpGained: Record<string, number>;
      itemsGained: Record<string, number>;
      levelsGained: Record<string, number>;
    }
  >;
};

export function applyBattleResultsToCampaign(
  gameData: GameData,
  campaign: CampaignState,
  battle: BattleState
): { nextCampaign: CampaignState; summary: CampaignBattleRewardsSummary } {
  if (!battle.isComplete) throw new Error("Battle must be complete to apply results");

  let nextCampaign = campaign;
  const summary: CampaignBattleRewardsSummary = { winnerCharacterId: null, perCharacter: {} };

  for (const characterId of Object.keys(campaign.characters)) {
    summary.perCharacter[characterId] = { xpGained: {}, itemsGained: {}, levelsGained: {} };
  }

  // Start with rewards accumulated during battle (effects).
  for (const [combatantId, rewards] of Object.entries(battle.pendingRewards)) {
    const combatant = battle.combatants[combatantId];
    if (!combatant) continue;
    const characterId = combatant.characterId;
    if (!nextCampaign.characters[characterId]) continue;

    // XP rewards
    for (const [trackId, amount] of Object.entries(rewards.xp)) {
      const res = grantXp(gameData, nextCampaign, characterId, trackId, amount);
      nextCampaign = res.nextCampaign;
      summary.perCharacter[characterId]!.xpGained[trackId] = (summary.perCharacter[characterId]!.xpGained[trackId] ?? 0) + amount;
      summary.perCharacter[characterId]!.levelsGained[trackId] =
        (summary.perCharacter[characterId]!.levelsGained[trackId] ?? 0) + res.levelsGained;
    }

    // Item rewards
    for (const [itemId, quantity] of Object.entries(rewards.items)) {
      const character = nextCampaign.characters[characterId]!;
      nextCampaign = {
        ...nextCampaign,
        characters: {
          ...nextCampaign.characters,
          [characterId]: addItemToInventory(character, itemId, quantity)
        }
      };
      summary.perCharacter[characterId]!.itemsGained[itemId] = (summary.perCharacter[characterId]!.itemsGained[itemId] ?? 0) + quantity;
    }
  }

  // Apply default victory rewards from rules.
  if (battle.winnerCombatantId) {
    const winnerCharId = battle.combatants[battle.winnerCombatantId]?.characterId ?? null;
    summary.winnerCharacterId = winnerCharId;

    if (winnerCharId && nextCampaign.characters[winnerCharId]) {
      // XP
      for (const [trackId, amount] of Object.entries(gameData.rules.battleRewards.winXp)) {
        const res = grantXp(gameData, nextCampaign, winnerCharId, trackId, amount);
        nextCampaign = res.nextCampaign;
        summary.perCharacter[winnerCharId]!.xpGained[trackId] = (summary.perCharacter[winnerCharId]!.xpGained[trackId] ?? 0) + amount;
        summary.perCharacter[winnerCharId]!.levelsGained[trackId] =
          (summary.perCharacter[winnerCharId]!.levelsGained[trackId] ?? 0) + res.levelsGained;
      }

      // Items
      for (const it of gameData.rules.battleRewards.winItems) {
        const character = nextCampaign.characters[winnerCharId]!;
        nextCampaign = {
          ...nextCampaign,
          characters: {
            ...nextCampaign.characters,
            [winnerCharId]: addItemToInventory(character, it.itemId, it.quantity)
          }
        };
        summary.perCharacter[winnerCharId]!.itemsGained[it.itemId] =
          (summary.perCharacter[winnerCharId]!.itemsGained[it.itemId] ?? 0) + it.quantity;
      }
    }
  }

  return { nextCampaign, summary };
}


