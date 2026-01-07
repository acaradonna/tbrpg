import { z, ZodError } from "zod";

const idSchema = z
  .string()
  .min(1, "id is required")
  .regex(/^[a-zA-Z0-9._-]+$/, "id must match /^[a-zA-Z0-9._-]+$/");

const diceSchema = z.object({
  count: z.number().int().min(1),
  sides: z.number().int().min(2),
  bonus: z.number().int().default(0)
});

export type Dice = z.infer<typeof diceSchema>;

const effectTargetSchema = z.enum(["Self", "Target"]);
const combatantRefSchema = z.enum(["Source", "Target"]);

const dealDamageEffectSchema = z.object({
  type: z.literal("DealDamage"),
  target: effectTargetSchema.optional(),
  resourceStat: idSchema,
  roll: diceSchema,
  attackStat: idSchema,
  defenseStat: idSchema.optional(),
  accuracy: z.number().min(0).max(1).optional(),
  critChance: z.number().min(0).max(1).optional(),
  critMultiplier: z.number().positive().optional()
});

const healEffectSchema = z.object({
  type: z.literal("Heal"),
  target: effectTargetSchema.optional(),
  roll: diceSchema,
  resourceStat: idSchema
});

const applyStatusEffectSchema = z.object({
  type: z.literal("ApplyStatus"),
  target: effectTargetSchema.optional(),
  statusId: idSchema,
  chance: z.number().min(0).max(1).optional(),
  /**
   * Optional battle link: store a reference to a combatant in the applied StatusInstance.
   * Useful for paired states (e.g. grapples).
   */
  linkTo: combatantRefSchema.optional()
});

const removeStatusEffectSchema = z.object({
  type: z.literal("RemoveStatus"),
  target: effectTargetSchema.optional(),
  statusId: idSchema,
  /**
   * If set, only remove status instances whose `linkedToCombatantId` matches the referenced combatant.
   */
  linkedTo: combatantRefSchema.optional()
});

const modifyStatEffectSchema = z.object({
  type: z.literal("ModifyStat"),
  target: effectTargetSchema.optional(),
  statId: idSchema,
  add: z.number().optional(),
  mult: z.number().optional(),
  durationTurns: z.number().int().min(1).optional()
});

const addResourceEffectSchema = z.object({
  type: z.literal("AddResource"),
  target: effectTargetSchema.optional(),
  resourceStat: idSchema,
  amount: z.number()
});

const removeResourceEffectSchema = z.object({
  type: z.literal("RemoveResource"),
  target: effectTargetSchema.optional(),
  resourceStat: idSchema,
  amount: z.number()
});

const cleanseEffectSchema = z.object({
  type: z.literal("Cleanse"),
  target: effectTargetSchema.optional(),
  byTag: idSchema.optional(),
  byStatusId: idSchema.optional()
});

const grantXpEffectSchema = z.object({
  type: z.literal("GrantXp"),
  target: effectTargetSchema.optional(),
  trackId: idSchema,
  amount: z.number().int()
});

const grantItemEffectSchema = z.object({
  type: z.literal("GrantItem"),
  target: effectTargetSchema.optional(),
  itemId: idSchema,
  quantity: z.number().int().min(1)
});

export const effectSchema = (() => {
  // Use a lazy reference for recursive effects (StatContest -> success/failure effects).
  const effectSchemaLazy: z.ZodTypeAny = z.lazy(() => effectUnion);

  const statContestEffectSchema = z.object({
    type: z.literal("StatContest"),
    context: z.string().optional(),
    sourceStatId: idSchema,
    targetStatId: idSchema,
    sourceRoll: diceSchema,
    targetRoll: diceSchema,
    successIf: z.enum(["SourceGreater", "SourceGreaterOrEqual"]).default("SourceGreater"),
    successEffects: z.array(effectSchemaLazy).default([]),
    failureEffects: z.array(effectSchemaLazy).default([])
  });

  const effectUnion = z
    .discriminatedUnion("type", [
      dealDamageEffectSchema,
      healEffectSchema,
      applyStatusEffectSchema,
      removeStatusEffectSchema,
      modifyStatEffectSchema,
      addResourceEffectSchema,
      removeResourceEffectSchema,
      cleanseEffectSchema,
      grantXpEffectSchema,
      grantItemEffectSchema,
      statContestEffectSchema
    ])
    .superRefine((v, ctx) => {
      if (v.type === "ModifyStat") {
        if (v.add == null && v.mult == null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "ModifyStat must define at least one of add or mult"
          });
        }
      }

      if (v.type === "Cleanse") {
        if (v.byTag == null && v.byStatusId == null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Cleanse must define at least one of byTag or byStatusId"
          });
        }
      }
    });

  return effectUnion;
})();

const statDefSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().optional()
});

const battleRewardItemSchema = z.object({
  itemId: idSchema,
  quantity: z.number().int().min(1)
});

const battleRewardsSchema = z.object({
  winXp: z.record(z.number().int()).default({}),
  winItems: z.array(battleRewardItemSchema).default([])
});

const rulesSchema = z.object({
  hpStatId: idSchema,
  speedStatId: idSchema,
  battleRewards: battleRewardsSchema.default({ winXp: {}, winItems: [] })
});

const xpTrackSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().optional(),
  levelThresholds: z.array(z.number().int().min(0)).min(1),
  statIncreasesPerLevel: z.record(z.number()).default({})
});

const moveRequirementsSchema = z.object({
  actorHasStatusIds: z.array(idSchema).default([]),
  actorHasLinkedStatusIds: z.array(idSchema).default([]),
  forbidActorStatusIds: z.array(idSchema).default([]),
  targetHasStatusIds: z.array(idSchema).default([]),
  targetHasLinkedStatusIds: z.array(idSchema).default([]),
  forbidTargetStatusIds: z.array(idSchema).default([])
});

const moveSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().optional(),
  target: z.enum(["Enemy", "Self"]).default("Enemy"),
  priority: z.number().int().default(0),
  tags: z.array(idSchema).default([]),
  requirements: moveRequirementsSchema.default({
    actorHasStatusIds: [],
    actorHasLinkedStatusIds: [],
    forbidActorStatusIds: [],
    targetHasStatusIds: [],
    targetHasLinkedStatusIds: [],
    forbidTargetStatusIds: []
  }),
  effects: z.array(effectSchema).min(1)
});

const statusTriggerSchema = z.object({
  when: z.enum([
    "OnBattleStart",
    "OnBattleEnd",
    "OnTurnStart",
    "OnTurnEnd",
    "OnBeforeAction",
    "OnAfterAction",
    "OnDamageTaken",
    "OnDamageDealt"
  ]),
  chance: z.number().min(0).max(1).optional(),
  effects: z.array(effectSchema).min(1)
});

const statModifierSchema = z
  .object({
    statId: idSchema,
    add: z.number().optional(),
    mult: z.number().optional()
  })
  .superRefine((v, ctx) => {
    if (v.add == null && v.mult == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Stat modifier must define at least one of add or mult"
      });
    }
  });

const statusSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().optional(),
  durationTurns: z.number().int().min(1).optional(),
  maxStacks: z.number().int().min(1).optional(),
  refreshPolicy: z.enum(["RefreshDuration", "Stack", "Ignore"]).default("RefreshDuration"),
  tags: z.array(idSchema).default([]),
  // Optional move restrictions while this status is present.
  allowOnlyMoveIds: z.array(idSchema).default([]),
  allowOnlyMoveTags: z.array(idSchema).default([]),
  forbidMoveIds: z.array(idSchema).default([]),
  forbidMoveTags: z.array(idSchema).default([]),
  modifiers: z.array(statModifierSchema).default([]),
  triggers: z.array(statusTriggerSchema).default([])
});

const inventoryEntrySchema = z.object({
  itemId: idSchema,
  quantity: z.number().int().min(1)
});

const itemBaseSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().optional(),
  tags: z.array(idSchema).default([])
});

const consumableItemSchema = itemBaseSchema.extend({
  kind: z.literal("Consumable"),
  effects: z.array(effectSchema).min(1)
});

const equipmentItemSchema = itemBaseSchema.extend({
  kind: z.literal("Equipment"),
  slot: idSchema,
  modifiers: z.array(statModifierSchema).default([]),
  triggers: z.array(statusTriggerSchema).default([])
});

const itemSchema = z.discriminatedUnion("kind", [consumableItemSchema, equipmentItemSchema]);

const characterSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().optional(),
  baseStats: z.record(z.number()),
  moveIds: z.array(idSchema).min(1),
  startingInventory: z.array(inventoryEntrySchema).default([]),
  startingEquipment: z.record(idSchema).default({})
});

function addDuplicateIdIssue(ctx: z.RefinementCtx, typeName: string, id: string, path: (string | number)[]) {
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path,
    message: `Duplicate ${typeName} id: ${id}`
  });
}

function requireRef(
  ctx: z.RefinementCtx,
  what: string,
  id: string,
  ok: boolean,
  path: (string | number)[]
) {
  if (ok) return;
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path,
    message: `Unknown ${what} id: ${id}`
  });
}

export const gameDataSchema = z
  .object({
    dataVersion: z.number().int().min(1),
    rules: rulesSchema,
    stats: z.array(statDefSchema).min(1),
    xpTracks: z.array(xpTrackSchema).default([]),
    moves: z.array(moveSchema).default([]),
    statuses: z.array(statusSchema).default([]),
    items: z.array(itemSchema).default([]),
    characters: z.array(characterSchema).min(2)
  })
  .superRefine((data, ctx) => {
    const statIds = new Set<string>();
    data.stats.forEach((s, i) => {
      if (statIds.has(s.id)) addDuplicateIdIssue(ctx, "stat", s.id, ["stats", i, "id"]);
      statIds.add(s.id);
    });

    requireRef(ctx, "stat", data.rules.hpStatId, statIds.has(data.rules.hpStatId), ["rules", "hpStatId"]);
    requireRef(ctx, "stat", data.rules.speedStatId, statIds.has(data.rules.speedStatId), ["rules", "speedStatId"]);

    const xpTrackIds = new Set<string>();
    data.xpTracks.forEach((t, i) => {
      if (xpTrackIds.has(t.id)) addDuplicateIdIssue(ctx, "xpTrack", t.id, ["xpTracks", i, "id"]);
      xpTrackIds.add(t.id);
    });

    data.xpTracks.forEach((t, i) => {
      Object.keys(t.statIncreasesPerLevel).forEach((statId) => {
        requireRef(ctx, "stat", statId, statIds.has(statId), ["xpTracks", i, "statIncreasesPerLevel", statId]);
      });
    });

    Object.keys(data.rules.battleRewards.winXp).forEach((trackId) => {
      requireRef(ctx, "xpTrack", trackId, xpTrackIds.has(trackId), ["rules", "battleRewards", "winXp", trackId]);
    });

    const moveIds = new Set<string>();
    data.moves.forEach((m, i) => {
      if (moveIds.has(m.id)) addDuplicateIdIssue(ctx, "move", m.id, ["moves", i, "id"]);
      moveIds.add(m.id);
    });

    const statusIds = new Set<string>();
    data.statuses.forEach((s, i) => {
      if (statusIds.has(s.id)) addDuplicateIdIssue(ctx, "status", s.id, ["statuses", i, "id"]);
      statusIds.add(s.id);
    });

    const itemIds = new Set<string>();
    data.items.forEach((it, i) => {
      if (itemIds.has(it.id)) addDuplicateIdIssue(ctx, "item", it.id, ["items", i, "id"]);
      itemIds.add(it.id);
    });

    data.rules.battleRewards.winItems.forEach((it, i) => {
      requireRef(ctx, "item", it.itemId, itemIds.has(it.itemId), ["rules", "battleRewards", "winItems", i, "itemId"]);
    });

    const characterIds = new Set<string>();
    data.characters.forEach((c, i) => {
      if (characterIds.has(c.id)) addDuplicateIdIssue(ctx, "character", c.id, ["characters", i, "id"]);
      characterIds.add(c.id);
    });

    // Reference validation
    const validateEffectRefs = (eff: any, path: (string | number)[]) => {
      if (eff.type === "DealDamage") {
        requireRef(ctx, "stat", eff.resourceStat, statIds.has(eff.resourceStat), [...path, "resourceStat"]);
        requireRef(ctx, "stat", eff.attackStat, statIds.has(eff.attackStat), [...path, "attackStat"]);
        if (eff.defenseStat) requireRef(ctx, "stat", eff.defenseStat, statIds.has(eff.defenseStat), [...path, "defenseStat"]);
      } else if (eff.type === "Heal") {
        requireRef(ctx, "stat", eff.resourceStat, statIds.has(eff.resourceStat), [...path, "resourceStat"]);
      } else if (eff.type === "ApplyStatus" || eff.type === "RemoveStatus") {
        requireRef(ctx, "status", eff.statusId, statusIds.has(eff.statusId), [...path, "statusId"]);
      } else if (eff.type === "ModifyStat") {
        requireRef(ctx, "stat", eff.statId, statIds.has(eff.statId), [...path, "statId"]);
      } else if (eff.type === "AddResource" || eff.type === "RemoveResource") {
        requireRef(ctx, "stat", eff.resourceStat, statIds.has(eff.resourceStat), [...path, "resourceStat"]);
      } else if (eff.type === "GrantXp") {
        requireRef(ctx, "xpTrack", eff.trackId, xpTrackIds.has(eff.trackId), [...path, "trackId"]);
      } else if (eff.type === "GrantItem") {
        requireRef(ctx, "item", eff.itemId, itemIds.has(eff.itemId), [...path, "itemId"]);
      } else if (eff.type === "StatContest") {
        requireRef(ctx, "stat", eff.sourceStatId, statIds.has(eff.sourceStatId), [...path, "sourceStatId"]);
        requireRef(ctx, "stat", eff.targetStatId, statIds.has(eff.targetStatId), [...path, "targetStatId"]);

        eff.successEffects?.forEach((nested: any, i: number) => validateEffectRefs(nested, [...path, "successEffects", i]));
        eff.failureEffects?.forEach((nested: any, i: number) => validateEffectRefs(nested, [...path, "failureEffects", i]));
      }
    };

    data.moves.forEach((m, mi) => {
      // Move requirements reference validation
      const req = m.requirements;
      req.actorHasStatusIds.forEach((statusId: string, i: number) =>
        requireRef(ctx, "status", statusId, statusIds.has(statusId), ["moves", mi, "requirements", "actorHasStatusIds", i])
      );
      req.actorHasLinkedStatusIds.forEach((statusId: string, i: number) =>
        requireRef(
          ctx,
          "status",
          statusId,
          statusIds.has(statusId),
          ["moves", mi, "requirements", "actorHasLinkedStatusIds", i]
        )
      );
      req.forbidActorStatusIds.forEach((statusId: string, i: number) =>
        requireRef(ctx, "status", statusId, statusIds.has(statusId), ["moves", mi, "requirements", "forbidActorStatusIds", i])
      );
      req.targetHasStatusIds.forEach((statusId: string, i: number) =>
        requireRef(ctx, "status", statusId, statusIds.has(statusId), ["moves", mi, "requirements", "targetHasStatusIds", i])
      );
      req.targetHasLinkedStatusIds.forEach((statusId: string, i: number) =>
        requireRef(
          ctx,
          "status",
          statusId,
          statusIds.has(statusId),
          ["moves", mi, "requirements", "targetHasLinkedStatusIds", i]
        )
      );
      req.forbidTargetStatusIds.forEach((statusId: string, i: number) =>
        requireRef(ctx, "status", statusId, statusIds.has(statusId), ["moves", mi, "requirements", "forbidTargetStatusIds", i])
      );

      // Effect reference validation (recursive)
      m.effects.forEach((eff, ei) => validateEffectRefs(eff, ["moves", mi, "effects", ei]));
    });

    data.statuses.forEach((s, si) => {
      // Status move restriction reference validation
      s.allowOnlyMoveIds.forEach((moveId: string, i: number) =>
        requireRef(ctx, "move", moveId, moveIds.has(moveId), ["statuses", si, "allowOnlyMoveIds", i])
      );
      s.forbidMoveIds.forEach((moveId: string, i: number) =>
        requireRef(ctx, "move", moveId, moveIds.has(moveId), ["statuses", si, "forbidMoveIds", i])
      );

      // Modifiers
      s.modifiers.forEach((m, mi) => {
        requireRef(ctx, "stat", m.statId, statIds.has(m.statId), ["statuses", si, "modifiers", mi, "statId"]);
      });

      // Triggers (recursive effects)
      s.triggers.forEach((t, ti) => {
        t.effects.forEach((eff, ei) => validateEffectRefs(eff, ["statuses", si, "triggers", ti, "effects", ei]));
      });
    });

    data.items.forEach((it, ii) => {
      if (it.kind === "Equipment") {
        it.modifiers.forEach((m, mi) => {
          requireRef(ctx, "stat", m.statId, statIds.has(m.statId), ["items", ii, "modifiers", mi, "statId"]);
        });
        it.triggers.forEach((t, ti) => {
          t.effects.forEach((eff, ei) => validateEffectRefs(eff, ["items", ii, "triggers", ti, "effects", ei]));
        });
      }

      if (it.kind === "Consumable") {
        it.effects.forEach((eff, ei) => validateEffectRefs(eff, ["items", ii, "effects", ei]));
      }
    });

    data.characters.forEach((c, ci) => {
      Object.keys(c.baseStats).forEach((statId) => {
        requireRef(ctx, "stat", statId, statIds.has(statId), ["characters", ci, "baseStats", statId]);
      });

      c.moveIds.forEach((moveId, mi) => {
        requireRef(ctx, "move", moveId, moveIds.has(moveId), ["characters", ci, "moveIds", mi]);
      });

      c.startingInventory.forEach((inv, ii) => {
        requireRef(ctx, "item", inv.itemId, itemIds.has(inv.itemId), ["characters", ci, "startingInventory", ii, "itemId"]);
      });

      Object.entries(c.startingEquipment).forEach(([slot, itemId]) => {
        requireRef(ctx, "item", itemId, itemIds.has(itemId), ["characters", ci, "startingEquipment", slot]);
        const item = data.items.find((it) => it.id === itemId);
        if (item && item.kind === "Equipment") {
          if (item.slot !== slot) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["characters", ci, "startingEquipment", slot],
              message: `Equipment slot mismatch: character equips item '${itemId}' in slot '${slot}', but item.slot is '${item.slot}'`
            });
          }
        }
        if (item && item.kind !== "Equipment") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["characters", ci, "startingEquipment", slot],
            message: `Item '${itemId}' is not Equipment`
          });
        }
      });
    });
  });

export type StatDef = z.infer<typeof statDefSchema>;
export type XpTrack = z.infer<typeof xpTrackSchema>;
export type Move = z.infer<typeof moveSchema>;
export type Effect = z.infer<typeof effectSchema>;
export type Status = z.infer<typeof statusSchema>;
export type Item = z.infer<typeof itemSchema>;
export type Character = z.infer<typeof characterSchema>;
export type GameData = z.infer<typeof gameDataSchema>;

export class GameDataValidationError extends Error {
  readonly issues: { path: (string | number)[]; message: string }[];

  constructor(message: string, issues: { path: (string | number)[]; message: string }[]) {
    super(message);
    this.name = "GameDataValidationError";
    this.issues = issues;
  }

  toString() {
    return `${this.name}: ${this.message}\n${this.issues
      .map((i) => `- ${i.path.length ? i.path.join(".") : "<root>"}: ${i.message}`)
      .join("\n")}`;
  }

  static fromZodError(error: ZodError) {
    const issues = error.issues.map((i) => ({ path: i.path, message: i.message }));
    return new GameDataValidationError("Invalid game data JSON", issues);
  }
}

export function parseGameData(input: unknown): GameData {
  const result = gameDataSchema.safeParse(input);
  if (!result.success) throw GameDataValidationError.fromZodError(result.error);
  return result.data;
}


