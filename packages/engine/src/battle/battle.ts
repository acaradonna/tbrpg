import type { Effect, GameData, Move, Status } from "../data/gameData";
import type { EngineEvent } from "../sim/events";
import type { RngState } from "../sim/rng";
import { createRngState, rngNextFloat01, rngNextIntInclusive } from "../sim/rng";
import { rollDice } from "../sim/dice";

export type CombatantController = "Player" | "AI";

export type StatusInstance = {
  statusId: string;
  stacks: number;
  remainingTurns?: number;
  /**
   * Optional reference to another combatant. Used for paired states (e.g. grapple: restraining <-> restrained).
   */
  linkedToCombatantId?: string;
};

export type StatModifierInstance = {
  statId: string;
  add?: number;
  mult?: number;
  remainingTurns?: number;
  sourceId?: string;
};

export type CombatantState = {
  id: string;
  characterId: string;
  name: string;
  controller: CombatantController;
  moveIds: string[];
  /** Base stats as loaded from character JSON */
  baseStats: Record<string, number>;
  /** Temporary in-battle stat modifiers (from effects/statuses/equipment) */
  statModifiers: StatModifierInstance[];
  /** Current resource values (HP/MP/etc). Missing keys default to baseStats[statId] or 0. */
  resources: Record<string, number>;
  statuses: StatusInstance[];
};

export type PendingRewards = {
  xp: Record<string, number>;
  items: Record<string, number>;
};

export type BattleState = {
  battleId: string;
  turn: number;
  turnIndex: number;
  turnOrder: string[];
  rng: RngState;
  combatants: Record<string, CombatantState>;
  isComplete: boolean;
  winnerCombatantId: string | null;
  pendingRewards: Record<string, PendingRewards>;
};

export type BattleAction = {
  type: "UseMove";
  actorId: string;
  moveId: string;
  targetId: string;
};

export type BattleStepResult = { nextState: BattleState; events: EngineEvent[] };

export type CombatantInit = {
  combatantId: string;
  /** Stable character identifier (used for persistence); usually the GameData character id. */
  characterId: string;
  controller: CombatantController;
  /**
   * Optional snapshot overrides. If omitted, `createBattle` will use the corresponding GameData character entry.
   * These are typically supplied from a CampaignState (after XP + equipment applied).
   */
  name?: string;
  baseStats?: Record<string, number>;
  moveIds?: string[];
  statModifiers?: StatModifierInstance[];
  statuses?: StatusInstance[];
  resources?: Record<string, number>;
};

function mustGetMove(gameData: GameData, moveId: string): Move {
  const move = gameData.moves.find((m) => m.id === moveId);
  if (!move) throw new Error(`Unknown moveId: ${moveId}`);
  return move;
}

function mustGetStatus(gameData: GameData, statusId: string): Status {
  const status = gameData.statuses.find((s) => s.id === statusId);
  if (!status) throw new Error(`Unknown statusId: ${statusId}`);
  return status;
}

function getEnemyIds(state: BattleState, actorId: string): string[] {
  return Object.keys(state.combatants).filter((id) => id !== actorId);
}

export function getActiveCombatantId(state: BattleState): string {
  return state.turnOrder[state.turnIndex]!;
}

export function isAiTurn(state: BattleState): boolean {
  const actorId = getActiveCombatantId(state);
  return state.combatants[actorId]?.controller === "AI";
}

export function getBaseStat(combatant: CombatantState, statId: string): number {
  return combatant.baseStats[statId] ?? 0;
}

export function getStat(gameData: GameData, combatant: CombatantState, statId: string): number {
  const base = getBaseStat(combatant, statId);

  let add = 0;
  let mult = 1;

  // Explicit (temporary) stat modifiers
  for (const m of combatant.statModifiers) {
    if (m.statId !== statId) continue;
    if (m.add != null) add += m.add;
    if (m.mult != null) mult *= m.mult;
  }

  // Status-based modifiers (scaled by stacks)
  for (const s of combatant.statuses) {
    const def = mustGetStatus(gameData, s.statusId);
    for (const mod of def.modifiers) {
      if (mod.statId !== statId) continue;
      if (mod.add != null) add += mod.add * s.stacks;
      if (mod.mult != null) mult *= Math.pow(mod.mult, s.stacks);
    }
  }

  return (base + add) * mult;
}

export function getResource(combatant: CombatantState, statId: string): number {
  return combatant.resources[statId] ?? combatant.baseStats[statId] ?? 0;
}

export function setResource(combatant: CombatantState, statId: string, value: number): CombatantState {
  return { ...combatant, resources: { ...combatant.resources, [statId]: value } };
}

function getResourceCapMax(combatant: CombatantState, statId: string): number {
  // Default max is base stat value if present; otherwise unbounded.
  const max = combatant.baseStats[statId];
  return typeof max === "number" ? max : Number.POSITIVE_INFINITY;
}

function applyStatusToTarget(
  gameData: GameData,
  battleId: string,
  sourceId: string,
  target: CombatantState,
  statusId: string,
  linkedToCombatantId?: string
): [CombatantState, EngineEvent[]] {
  const statusDef = mustGetStatus(gameData, statusId);
  const existingIdx = target.statuses.findIndex(
    (s) => s.statusId === statusId && s.linkedToCombatantId === linkedToCombatantId
  );

  const maxStacks = statusDef.maxStacks ?? 1;
  const duration = statusDef.durationTurns;

  if (existingIdx === -1) {
    const inst: StatusInstance = { statusId, stacks: 1, remainingTurns: duration, linkedToCombatantId };
    return [
      { ...target, statuses: [...target.statuses, inst] },
      [{ type: "StatusApplied", battleId, sourceId, targetId: target.id, statusId, stacks: 1 }]
    ];
  }

  const existing = target.statuses[existingIdx]!;
  if (statusDef.refreshPolicy === "Ignore") return [target, []];

  let nextStacks = existing.stacks;
  if (statusDef.refreshPolicy === "Stack") nextStacks = Math.min(maxStacks, existing.stacks + 1);

  const next: StatusInstance = {
    ...existing,
    stacks: nextStacks,
    remainingTurns: duration ?? existing.remainingTurns
  };

  const nextStatuses = target.statuses.slice();
  nextStatuses[existingIdx] = next;
  return [
    { ...target, statuses: nextStatuses },
    [{ type: "StatusApplied", battleId, sourceId, targetId: target.id, statusId, stacks: nextStacks }]
  ];
}

function removeStatusFromTarget(
  battleId: string,
  sourceId: string,
  target: CombatantState,
  statusId: string,
  linkedToCombatantId?: string
): [CombatantState, EngineEvent[]] {
  const matches = target.statuses.filter(
    (s) => s.statusId === statusId && (linkedToCombatantId == null || s.linkedToCombatantId === linkedToCombatantId)
  );
  if (matches.length === 0) return [target, []];

  const nextStatuses = target.statuses.filter(
    (s) => !(s.statusId === statusId && (linkedToCombatantId == null || s.linkedToCombatantId === linkedToCombatantId))
  );

  return [
    { ...target, statuses: nextStatuses },
    matches.map(() => ({ type: "StatusRemoved", battleId, sourceId, targetId: target.id, statusId }))
  ];
}

function tickDurationsForCombatant(state: BattleState, combatantId: string): [BattleState, EngineEvent[]] {
  const events: EngineEvent[] = [];
  const combatant = state.combatants[combatantId];
  if (!combatant) return [state, events];

  // Status durations
  const nextStatuses: StatusInstance[] = [];
  for (const s of combatant.statuses) {
    if (s.remainingTurns == null) {
      nextStatuses.push(s);
      continue;
    }
    const nextRemaining = s.remainingTurns - 1;
    if (nextRemaining <= 0) {
      events.push({
        type: "StatusRemoved",
        battleId: state.battleId,
        sourceId: combatantId,
        targetId: combatantId,
        statusId: s.statusId
      });
    } else {
      nextStatuses.push({ ...s, remainingTurns: nextRemaining });
    }
  }

  // Stat modifier durations
  const nextMods: StatModifierInstance[] = [];
  for (const m of combatant.statModifiers) {
    if (m.remainingTurns == null) {
      nextMods.push(m);
      continue;
    }
    const nextRemaining = m.remainingTurns - 1;
    if (nextRemaining > 0) nextMods.push({ ...m, remainingTurns: nextRemaining });
  }

  const nextCombatant: CombatantState = { ...combatant, statuses: nextStatuses, statModifiers: nextMods };
  return [{ ...state, combatants: { ...state.combatants, [combatantId]: nextCombatant } }, events];
}

function applyStatusTriggers(
  gameData: GameData,
  state: BattleState,
  combatantId: string,
  when: Status["triggers"][number]["when"]
): [BattleState, EngineEvent[]] {
  let nextState = state;
  const events: EngineEvent[] = [];

  const combatant = nextState.combatants[combatantId];
  if (!combatant) return [nextState, events];

  // Snapshot statuses to avoid iteration surprises if effects mutate statuses.
  const statuses = [...combatant.statuses];
  for (const inst of statuses) {
    const def = mustGetStatus(gameData, inst.statusId);
    const triggers = def.triggers.filter((t) => t.when === when);
    for (const trig of triggers) {
      // Chance gate (optional)
      if (trig.chance != null) {
        const [p, nextRng] = rngNextFloat01(nextState.rng);
        nextState = { ...nextState, rng: nextRng };
        if (p > trig.chance) continue;
      }

      for (const eff of trig.effects) {
        const [s, ev] = applyEffect(gameData, nextState, combatantId, combatantId, eff);
        nextState = s;
        events.push(...ev);
      }
    }
  }

  return [nextState, events];
}

function resolveEffectTarget(sourceId: string, targetId: string, effectTarget?: "Self" | "Target") {
  if (effectTarget === "Self") return sourceId;
  if (effectTarget === "Target" || effectTarget == null) return targetId;
  return targetId;
}

function applyEffect(
  gameData: GameData,
  state: BattleState,
  sourceId: string,
  targetId: string,
  effect: Effect
): [BattleState, EngineEvent[]] {
  const battleId = state.battleId;
  const actualTargetId = resolveEffectTarget(sourceId, targetId, "target" in effect ? effect.target : undefined);
  const source = state.combatants[sourceId];
  const target = state.combatants[actualTargetId];
  if (!source) throw new Error(`Unknown source combatant: ${sourceId}`);
  if (!target) throw new Error(`Unknown target combatant: ${actualTargetId}`);

  const events: EngineEvent[] = [];

  if (effect.type === "DealDamage") {
    // Accuracy check (optional)
    let rng = state.rng;
    if (effect.accuracy != null) {
      const [accRoll, next] = rngNextFloat01(rng);
      rng = next;
      if (accRoll > effect.accuracy) {
        return [{ ...state, rng }, events];
      }
    }

    const [rolled, nextRng] = rollDice(rng, effect.roll);
    rng = nextRng;
    events.push({
      type: "DiceRolled",
      battleId,
      context: "DealDamage",
      dice: { ...effect.roll, bonus: effect.roll.bonus ?? 0 },
      rolls: rolled.rolls,
      total: rolled.total
    });

    const atk = getStat(gameData, source, effect.attackStat);
    const def = effect.defenseStat ? getStat(gameData, target, effect.defenseStat) : 0;
    let dmg = Math.max(0, Math.floor(rolled.total + atk - def));

    if (effect.critChance != null) {
      const [critRoll, nextCrit] = rngNextFloat01(rng);
      rng = nextCrit;
      if (critRoll < effect.critChance) {
        const mult = effect.critMultiplier ?? 2;
        dmg = Math.floor(dmg * mult);
      }
    }

    const before = getResource(target, effect.resourceStat);
    const after = Math.max(0, before - dmg);
    const nextTarget = setResource(target, effect.resourceStat, after);
    const nextCombatants = { ...state.combatants, [actualTargetId]: nextTarget };
    events.push({ type: "DamageApplied", battleId, sourceId, targetId: actualTargetId, amount: dmg });
    return [{ ...state, rng, combatants: nextCombatants }, events];
  }

  if (effect.type === "Heal") {
    let rng = state.rng;
    const [rolled, nextRng] = rollDice(rng, effect.roll);
    rng = nextRng;
    events.push({
      type: "DiceRolled",
      battleId,
      context: "Heal",
      dice: { ...effect.roll, bonus: effect.roll.bonus ?? 0 },
      rolls: rolled.rolls,
      total: rolled.total
    });

    const amount = Math.max(0, Math.floor(rolled.total));
    const before = getResource(target, effect.resourceStat);
    const max = getResourceCapMax(target, effect.resourceStat);
    const after = Math.min(max, before + amount);

    const nextTarget = setResource(target, effect.resourceStat, after);
    const nextCombatants = { ...state.combatants, [actualTargetId]: nextTarget };
    events.push({ type: "HealApplied", battleId, sourceId, targetId: actualTargetId, amount });
    return [{ ...state, rng, combatants: nextCombatants }, events];
  }

  if (effect.type === "ApplyStatus") {
    let rng = state.rng;
    if (effect.chance != null) {
      const [p, next] = rngNextFloat01(rng);
      rng = next;
      if (p > effect.chance) return [{ ...state, rng }, events];
    }

    const linkedToCombatantId =
      effect.linkTo === "Source" ? sourceId : effect.linkTo === "Target" ? targetId : undefined;
    const [nextTarget, ev] = applyStatusToTarget(
      gameData,
      battleId,
      sourceId,
      target,
      effect.statusId,
      linkedToCombatantId
    );
    return [{ ...state, rng, combatants: { ...state.combatants, [actualTargetId]: nextTarget } }, [...events, ...ev]];
  }

  if (effect.type === "RemoveStatus") {
    const linkedToCombatantId =
      effect.linkedTo === "Source" ? sourceId : effect.linkedTo === "Target" ? targetId : undefined;
    const [nextTarget, ev] = removeStatusFromTarget(battleId, sourceId, target, effect.statusId, linkedToCombatantId);
    return [{ ...state, combatants: { ...state.combatants, [actualTargetId]: nextTarget } }, [...events, ...ev]];
  }

  if (effect.type === "Cleanse") {
    let nextTarget = target;
    if (effect.byStatusId) {
      const [t, ev] = removeStatusFromTarget(battleId, sourceId, nextTarget, effect.byStatusId);
      nextTarget = t;
      events.push(...ev);
    }
    if (effect.byTag) {
      const toRemove = nextTarget.statuses
        .filter((s) => mustGetStatus(gameData, s.statusId).tags.includes(effect.byTag!))
        .map((s) => s.statusId);
      for (const statusId of toRemove) {
        const [t, ev] = removeStatusFromTarget(battleId, sourceId, nextTarget, statusId);
        nextTarget = t;
        events.push(...ev);
      }
    }
    return [{ ...state, combatants: { ...state.combatants, [actualTargetId]: nextTarget } }, events];
  }

  if (effect.type === "ModifyStat") {
    const mod: StatModifierInstance = {
      statId: effect.statId,
      add: effect.add,
      mult: effect.mult,
      remainingTurns: effect.durationTurns,
      sourceId
    };
    const nextTarget: CombatantState = { ...target, statModifiers: [...target.statModifiers, mod] };
    return [{ ...state, combatants: { ...state.combatants, [actualTargetId]: nextTarget } }, events];
  }

  if (effect.type === "AddResource" || effect.type === "RemoveResource") {
    const statId = effect.resourceStat;
    const before = getResource(target, statId);
    const delta = effect.type === "AddResource" ? effect.amount : -effect.amount;
    const max = getResourceCapMax(target, statId);
    const after = Math.max(0, Math.min(max, before + delta));
    const nextTarget = setResource(target, statId, after);
    return [{ ...state, combatants: { ...state.combatants, [actualTargetId]: nextTarget } }, events];
  }

  if (effect.type === "GrantXp") {
    const existing = state.pendingRewards[actualTargetId] ?? { xp: {}, items: {} };
    const nextRewards: PendingRewards = {
      ...existing,
      xp: { ...existing.xp, [effect.trackId]: (existing.xp[effect.trackId] ?? 0) + effect.amount }
    };
    const nextPending = { ...state.pendingRewards, [actualTargetId]: nextRewards };
    events.push({ type: "XpGranted", battleId, targetId: actualTargetId, trackId: effect.trackId, amount: effect.amount });
    return [{ ...state, pendingRewards: nextPending }, events];
  }

  if (effect.type === "GrantItem") {
    const existing = state.pendingRewards[actualTargetId] ?? { xp: {}, items: {} };
    const nextRewards: PendingRewards = {
      ...existing,
      items: { ...existing.items, [effect.itemId]: (existing.items[effect.itemId] ?? 0) + effect.quantity }
    };
    const nextPending = { ...state.pendingRewards, [actualTargetId]: nextRewards };
    events.push({ type: "ItemGranted", battleId, targetId: actualTargetId, itemId: effect.itemId, quantity: effect.quantity });
    return [{ ...state, pendingRewards: nextPending }, events];
  }

  if (effect.type === "StatContest") {
    let rng = state.rng;

    const sourceStat = getStat(gameData, source, effect.sourceStatId);
    const targetStat = getStat(gameData, target, effect.targetStatId);

    const [sourceRoll, rngAfterSource] = rollDice(rng, effect.sourceRoll);
    rng = rngAfterSource;
    events.push({
      type: "DiceRolled",
      battleId,
      context: `StatContest:${effect.context ?? "contest"}:Source`,
      dice: { ...effect.sourceRoll, bonus: effect.sourceRoll.bonus ?? 0 },
      rolls: sourceRoll.rolls,
      total: sourceRoll.total
    });

    const [targetRoll, rngAfterTarget] = rollDice(rng, effect.targetRoll);
    rng = rngAfterTarget;
    events.push({
      type: "DiceRolled",
      battleId,
      context: `StatContest:${effect.context ?? "contest"}:Target`,
      dice: { ...effect.targetRoll, bonus: effect.targetRoll.bonus ?? 0 },
      rolls: targetRoll.rolls,
      total: targetRoll.total
    });

    const sourceTotal = sourceStat + sourceRoll.total;
    const targetTotal = targetStat + targetRoll.total;
    const success =
      effect.successIf === "SourceGreaterOrEqual" ? sourceTotal >= targetTotal : sourceTotal > targetTotal;

    events.push({
      type: "StatContestResolved",
      battleId,
      context: effect.context ?? "contest",
      sourceId,
      targetId: actualTargetId,
      sourceStatId: effect.sourceStatId,
      targetStatId: effect.targetStatId,
      sourceBase: sourceStat,
      targetBase: targetStat,
      sourceRollTotal: sourceRoll.total,
      targetRollTotal: targetRoll.total,
      sourceTotal,
      targetTotal,
      success
    });

    let nextState: BattleState = { ...state, rng };
    const toApply = success ? effect.successEffects : effect.failureEffects;
    for (const nested of toApply) {
      const [s, ev] = applyEffect(gameData, nextState, sourceId, targetId, nested);
      nextState = s;
      events.push(...ev);
    }

    return [nextState, events];
  }

  return [state, events];
}

function hasStatus(combatant: CombatantState, statusId: string): boolean {
  return combatant.statuses.some((s) => s.statusId === statusId);
}

function hasLinkedStatus(combatant: CombatantState, statusId: string, linkedToCombatantId: string): boolean {
  return combatant.statuses.some((s) => s.statusId === statusId && s.linkedToCombatantId === linkedToCombatantId);
}

function applyStatusMoveRestrictions(gameData: GameData, combatant: CombatantState): string[] {
  const allMoveIds = combatant.moveIds;
  const allowed = new Set(allMoveIds);

  // Forbid rules apply first.
  for (const inst of combatant.statuses) {
    const def = mustGetStatus(gameData, inst.statusId);

    for (const moveId of def.forbidMoveIds) allowed.delete(moveId);
    for (const tag of def.forbidMoveTags) {
      for (const moveId of Array.from(allowed)) {
        const move = mustGetMove(gameData, moveId);
        if (move.tags.includes(tag)) allowed.delete(moveId);
      }
    }
  }

  // Allow-only rules: if any status defines them, intersect.
  const allowOnlySets: Set<string>[] = [];
  for (const inst of combatant.statuses) {
    const def = mustGetStatus(gameData, inst.statusId);
    if (def.allowOnlyMoveIds.length === 0 && def.allowOnlyMoveTags.length === 0) continue;

    const set = new Set<string>();
    for (const id of def.allowOnlyMoveIds) set.add(id);
    if (def.allowOnlyMoveTags.length) {
      for (const moveId of allMoveIds) {
        const move = mustGetMove(gameData, moveId);
        if (def.allowOnlyMoveTags.some((t) => move.tags.includes(t))) set.add(moveId);
      }
    }
    allowOnlySets.push(set);
  }

  if (allowOnlySets.length > 0) {
    for (const moveId of Array.from(allowed)) {
      const okInAll = allowOnlySets.every((s) => s.has(moveId));
      if (!okInAll) allowed.delete(moveId);
    }
  }

  return Array.from(allowed);
}

function meetsMoveRequirements(gameData: GameData, state: BattleState, actorId: string, targetId: string, move: Move): boolean {
  const actor = state.combatants[actorId];
  const target = state.combatants[targetId];
  if (!actor || !target) return false;

  const req = move.requirements;
  for (const statusId of req.actorHasStatusIds) if (!hasStatus(actor, statusId)) return false;
  for (const statusId of req.forbidActorStatusIds) if (hasStatus(actor, statusId)) return false;
  for (const statusId of req.targetHasStatusIds) if (!hasStatus(target, statusId)) return false;
  for (const statusId of req.forbidTargetStatusIds) if (hasStatus(target, statusId)) return false;

  for (const statusId of req.actorHasLinkedStatusIds) if (!hasLinkedStatus(actor, statusId, targetId)) return false;
  for (const statusId of req.targetHasLinkedStatusIds) if (!hasLinkedStatus(target, statusId, actorId)) return false;

  return true;
}

function resolveTurnOrder(gameData: GameData, combatants: Record<string, CombatantState>): string[] {
  const speedStat = gameData.rules.speedStatId;
  return Object.values(combatants)
    .slice()
    .sort((a, b) => {
      const ds = getStat(gameData, b, speedStat) - getStat(gameData, a, speedStat);
      if (ds !== 0) return ds;
      return a.id.localeCompare(b.id);
    })
    .map((c) => c.id);
}

export function createBattle(
  gameData: GameData,
  opts: {
    seed: number | string;
    battleId?: string;
    combatants: CombatantInit[];
  }
): BattleStepResult {
  const rng = createRngState(opts.seed);
  const battleId = opts.battleId ?? `battle-${rng.seed.toString(16)}`;

  const combatants: Record<string, CombatantState> = {};
  const pendingRewards: Record<string, PendingRewards> = {};

  for (const c of opts.combatants) {
    const char = gameData.characters.find((ch) => ch.id === c.characterId);
    if (!char && (!c.baseStats || !c.moveIds || !c.name)) {
      throw new Error(
        `Unknown characterId '${c.characterId}' and missing snapshot fields (name/baseStats/moveIds) for combatant '${c.combatantId}'`
      );
    }

    const name = c.name ?? char!.name;
    const baseStats = c.baseStats ?? char!.baseStats;
    const moveIds = c.moveIds ?? char!.moveIds;
    const statModifiers = c.statModifiers ?? [];
    const statuses = c.statuses ?? [];

    const resources: Record<string, number> =
      c.resources ?? ({
        [gameData.rules.hpStatId]: baseStats[gameData.rules.hpStatId] ?? 0
      } as const);

    combatants[c.combatantId] = {
      id: c.combatantId,
      characterId: c.characterId,
      name,
      controller: c.controller,
      moveIds,
      baseStats: { ...baseStats },
      statModifiers: [...statModifiers],
      resources: { ...resources },
      statuses: [...statuses]
    };

    pendingRewards[c.combatantId] = { xp: {}, items: {} };
  }

  const order = resolveTurnOrder(gameData, combatants);

  const state: BattleState = {
    battleId,
    turn: 1,
    turnIndex: 0,
    turnOrder: order,
    rng,
    combatants,
    isComplete: false,
    winnerCombatantId: null,
    pendingRewards
  };

  const actorId = getActiveCombatantId(state);
  let events: EngineEvent[] = [{ type: "BattleStarted", battleId }, { type: "TurnStarted", battleId, turn: 1, actorId }];

  // Apply OnTurnStart status triggers for the opening combatant.
  {
    const [s, ev] = applyStatusTriggers(gameData, state, actorId, "OnTurnStart");
    events = [...events, ...ev];
    return { nextState: s, events };
  }
}

export function getLegalActions(gameData: GameData, state: BattleState, actorId: string): BattleAction[] {
  const actor = state.combatants[actorId];
  if (!actor) throw new Error(`Unknown combatant: ${actorId}`);

  const hpStatId = gameData.rules.hpStatId;
  if (getResource(actor, hpStatId) <= 0) return [];

  const allowedMoveIds = applyStatusMoveRestrictions(gameData, actor);
  const actions: BattleAction[] = [];

  for (const moveId of allowedMoveIds) {
    const move = mustGetMove(gameData, moveId);
    const candidates = move.target === "Self" ? [actorId] : getEnemyIds(state, actorId);

    for (const targetId of candidates) {
      const target = state.combatants[targetId];
      if (!target) continue;
      if (getResource(target, hpStatId) <= 0) continue;
      if (!meetsMoveRequirements(gameData, state, actorId, targetId, move)) continue;

      actions.push({ type: "UseMove", actorId, moveId, targetId });
    }
  }

  return actions;
}

export function applyAction(gameData: GameData, state: BattleState, action: BattleAction): BattleStepResult {
  if (state.isComplete) throw new Error("Battle is already complete");

  const activeId = getActiveCombatantId(state);
  if (action.actorId !== activeId) {
    throw new Error(`It is not ${action.actorId}'s turn (active=${activeId})`);
  }

  const actor = state.combatants[action.actorId];
  if (!actor) throw new Error(`Unknown combatant: ${action.actorId}`);

  if (!actor.moveIds.includes(action.moveId)) {
    throw new Error(`Combatant ${action.actorId} cannot use moveId ${action.moveId}`);
  }

  const move = mustGetMove(gameData, action.moveId);

  const events: EngineEvent[] = [];
  events.push({
    type: "ActionChosen",
    battleId: state.battleId,
    turn: state.turn,
    actorId: action.actorId,
    actionId: action.moveId,
    targetId: action.targetId
  });

  let nextState = state;
  for (const eff of move.effects) {
    const [s, ev] = applyEffect(gameData, nextState, action.actorId, action.targetId, eff);
    nextState = s;
    events.push(...ev);
  }

  // OnTurnEnd status triggers (after action resolution)
  {
    const [s, ev] = applyStatusTriggers(gameData, nextState, action.actorId, "OnTurnEnd");
    nextState = s;
    events.push(...ev);
  }

  // End-of-turn duration tick (status/modifier duration counts down on the affected combatant's turns)
  {
    const [s, ev] = tickDurationsForCombatant(nextState, action.actorId);
    nextState = s;
    events.push(...ev);
  }

  // Check victory
  const hpStatId = gameData.rules.hpStatId;
  const alive = Object.values(nextState.combatants).filter((c) => getResource(c, hpStatId) > 0);
  if (alive.length <= 1) {
    const winnerCombatantId = alive.length === 1 ? alive[0]!.id : null;
    const finalState: BattleState = { ...nextState, isComplete: true, winnerCombatantId };

    events.push({ type: "TurnEnded", battleId: finalState.battleId, turn: finalState.turn, actorId: action.actorId });
    events.push({ type: "BattleEnded", battleId: finalState.battleId, winnerCombatantId });
    return { nextState: finalState, events };
  }

  // Advance turn
  const nextTurn = nextState.turn + 1;
  const nextTurnIndex = (nextState.turnIndex + 1) % nextState.turnOrder.length;
  const advanced: BattleState = { ...nextState, turn: nextTurn, turnIndex: nextTurnIndex };
  const nextActorId = getActiveCombatantId(advanced);

  events.push({ type: "TurnEnded", battleId: advanced.battleId, turn: state.turn, actorId: action.actorId });
  events.push({ type: "TurnStarted", battleId: advanced.battleId, turn: nextTurn, actorId: nextActorId });

  // Apply OnTurnStart triggers for the next actor before returning.
  {
    const [s, ev] = applyStatusTriggers(gameData, advanced, nextActorId, "OnTurnStart");
    let startedState = s;
    events.push(...ev);

    // If OnTurnStart triggers ended the battle, finalize now.
    const aliveAfterStart = Object.values(startedState.combatants).filter((c) => getResource(c, hpStatId) > 0);
    if (aliveAfterStart.length <= 1) {
      const winnerCombatantId = aliveAfterStart.length === 1 ? aliveAfterStart[0]!.id : null;
      startedState = { ...startedState, isComplete: true, winnerCombatantId };
      events.push({ type: "BattleEnded", battleId: startedState.battleId, winnerCombatantId });
    }

    return { nextState: startedState, events };
  }
}

export function stepAiTurn(gameData: GameData, state: BattleState): BattleStepResult {
  if (!isAiTurn(state)) throw new Error("Active combatant is not AI-controlled");
  const actorId = getActiveCombatantId(state);
  const actor = state.combatants[actorId]!;
  const legal = getLegalActions(gameData, state, actorId);
  if (legal.length === 0) throw new Error(`No legal actions for AI combatant: ${actorId}`);

  const [idx, nextRng] = rngNextIntInclusive(state.rng, 0, legal.length - 1);
  const action = legal[idx]!;
  const withRng: BattleState = { ...state, rng: nextRng };

  // Preserve deterministic choice in log by applying action normally (ActionChosen emitted there).
  return applyAction(gameData, withRng, action);
}


