export type EngineEvent =
  | { type: "BattleStarted"; battleId: string }
  | { type: "BattleEnded"; battleId: string; winnerCombatantId: string | null }
  | { type: "TurnStarted"; battleId: string; turn: number; actorId: string }
  | { type: "TurnEnded"; battleId: string; turn: number; actorId: string }
  | { type: "ActionChosen"; battleId: string; turn: number; actorId: string; actionId: string; targetId?: string }
  | {
      type: "DiceRolled";
      battleId: string;
      context: string;
      dice: { count: number; sides: number; bonus: number };
      rolls: number[];
      total: number;
    }
  | {
      type: "StatContestResolved";
      battleId: string;
      context: string;
      sourceId: string;
      targetId: string;
      sourceStatId: string;
      targetStatId: string;
      sourceBase: number;
      targetBase: number;
      sourceRollTotal: number;
      targetRollTotal: number;
      sourceTotal: number;
      targetTotal: number;
      success: boolean;
    }
  | { type: "DamageApplied"; battleId: string; sourceId: string; targetId: string; amount: number }
  | { type: "HealApplied"; battleId: string; sourceId: string; targetId: string; amount: number }
  | { type: "StatusApplied"; battleId: string; sourceId: string; targetId: string; statusId: string; stacks: number }
  | { type: "StatusRemoved"; battleId: string; sourceId: string; targetId: string; statusId: string }
  | { type: "XpGranted"; battleId: string; targetId: string; trackId: string; amount: number }
  | { type: "ItemGranted"; battleId: string; targetId: string; itemId: string; quantity: number };

export type EngineEventLog = EngineEvent[];


