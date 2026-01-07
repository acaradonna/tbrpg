import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import {
  GameDataValidationError,
  applyAction,
  applyBattleResultsToCampaign,
  createBattleFromCampaign,
  createNewCampaign,
  getActiveCombatantId,
  getLegalActions,
  getTrackLevel,
  isAiTurn,
  parseGameData,
  stepAiTurn,
  type BattleState,
  type CampaignBattleRewardsSummary,
  type CampaignState,
  type EngineEvent,
  type GameData
} from "@tbrpg/engine";
import { LocalStorageCampaignStore } from "@tbrpg/persistence/browser";

type View = "loading" | "select" | "confirm" | "battle" | "results" | "error";

const CAMPAIGN_ID = "default";
const GAME_DATA_URL = "/sample-game/gameData.json";

function formatPath(path: (string | number)[]) {
  return path.length ? path.join(".") : "<root>";
}

function formatEvent(gameData: GameData, battle: BattleState, ev: EngineEvent): string {
  const nameOf = (combatantId: string) => battle.combatants[combatantId]?.name ?? combatantId;
  const moveName = (moveId: string) => gameData.moves.find((m) => m.id === moveId)?.name ?? moveId;
  const statusName = (statusId: string) => gameData.statuses.find((s) => s.id === statusId)?.name ?? statusId;

  switch (ev.type) {
    case "BattleStarted":
      return "Battle started.";
    case "BattleEnded":
      return ev.winnerCombatantId ? `Battle ended. Winner: ${nameOf(ev.winnerCombatantId)}.` : "Battle ended in a draw.";
    case "TurnStarted":
      return `Turn ${ev.turn}: ${nameOf(ev.actorId)} starts.`;
    case "TurnEnded":
      return `Turn ${ev.turn}: ${nameOf(ev.actorId)} ends.`;
    case "ActionChosen":
      return `${nameOf(ev.actorId)} uses ${moveName(ev.actionId)}${ev.targetId ? ` on ${nameOf(ev.targetId)}` : ""}.`;
    case "DiceRolled": {
      const d = ev.dice;
      const bonus = d.bonus ? `+${d.bonus}` : "";
      return `${ev.context}: rolled ${d.count}d${d.sides}${bonus} → ${ev.total} (${ev.rolls.join(", ")}).`;
    }
    case "StatContestResolved": {
      const outcome = ev.success ? "success" : "failure";
      return `${ev.context}: ${nameOf(ev.sourceId)} (${ev.sourceBase}+${ev.sourceRollTotal}=${ev.sourceTotal}) vs ${nameOf(ev.targetId)} (${ev.targetBase}+${ev.targetRollTotal}=${ev.targetTotal}) → ${outcome}.`;
    }
    case "DamageApplied":
      return `${nameOf(ev.sourceId)} deals ${ev.amount} damage to ${nameOf(ev.targetId)}.`;
    case "HealApplied":
      return `${nameOf(ev.sourceId)} heals ${nameOf(ev.targetId)} for ${ev.amount}.`;
    case "StatusApplied":
      return `${nameOf(ev.sourceId)} applied ${statusName(ev.statusId)} to ${nameOf(ev.targetId)} (stacks: ${ev.stacks}).`;
    case "StatusRemoved":
      return `${statusName(ev.statusId)} was removed from ${nameOf(ev.targetId)}.`;
    case "XpGranted":
      return `${ev.targetId} gained ${ev.amount} XP (${ev.trackId}).`;
    case "ItemGranted":
      return `${ev.targetId} gained ${ev.quantity}x ${ev.itemId}.`;
    default:
      return JSON.stringify(ev);
  }
}

function autoAdvanceAi(
  gameData: GameData,
  state: BattleState,
  initialEvents: EngineEvent[],
  maxSteps = 50
): { state: BattleState; events: EngineEvent[] } {
  let s = state;
  const events: EngineEvent[] = [...initialEvents];

  for (let i = 0; i < maxSteps; i++) {
    if (s.isComplete) break;
    if (!isAiTurn(s)) break;
    const res = stepAiTurn(gameData, s);
    s = res.nextState;
    events.push(...res.events);
  }

  return { state: s, events };
}

function App() {
  const [view, setView] = useState<View>("loading");
  const [error, setError] = useState<unknown>(null);

  const [gameData, setGameData] = useState<GameData | null>(null);
  const [campaign, setCampaign] = useState<CampaignState | null>(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);

  const [seed, setSeed] = useState<string>(() => `${Date.now()}`);
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [battleLog, setBattleLog] = useState<EngineEvent[]>([]);
  const [results, setResults] = useState<CampaignBattleRewardsSummary | null>(null);

  const store = useMemo(() => new LocalStorageCampaignStore({ keyPrefix: "tbrpg:campaign:" }), []);

  const resetSave = useCallback(async () => {
    await store.deleteCampaign(CAMPAIGN_ID);
    setCampaign(null);
    setSelectedCharacterId(null);
    setBattle(null);
    setBattleLog([]);
    setResults(null);
    setSeed(`${Date.now()}`);
    setView("loading");
  }, [store]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setError(null);
      setView("loading");

      const resp = await fetch(GAME_DATA_URL);
      if (!resp.ok) throw new Error(`Failed to load game data (${resp.status}): ${GAME_DATA_URL}`);
      const raw = (await resp.json()) as unknown;
      const gd = parseGameData(raw);

      let camp = await store.loadCampaign(CAMPAIGN_ID);
      if (!camp || camp.dataVersion !== gd.dataVersion) {
        camp = createNewCampaign(gd, { campaignId: CAMPAIGN_ID });
        await store.saveCampaign(camp);
      }

      if (cancelled) return;
      setGameData(gd);
      setCampaign(camp);
      setView("select");
    }

    load().catch((e) => {
      if (cancelled) return;
      setError(e);
      setView("error");
    });

    return () => {
      cancelled = true;
    };
  }, [store]);

  const statName = useCallback(
    (statId: string) => gameData?.stats.find((s) => s.id === statId)?.name ?? statId,
    [gameData]
  );

  const combatTrack = useMemo(() => gameData?.xpTracks.find((t) => t.id === "combat") ?? null, [gameData]);

  const characters = useMemo(() => {
    if (!gameData || !campaign) return [];
    return gameData.characters
      .map((c) => campaign.characters[c.id])
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
  }, [campaign, gameData]);

  const selected = useMemo(() => {
    if (!campaign || !selectedCharacterId) return null;
    return campaign.characters[selectedCharacterId] ?? null;
  }, [campaign, selectedCharacterId]);

  const enemy = useMemo(() => {
    if (!campaign || !selectedCharacterId || !gameData) return null;
    const enemyId = gameData.characters.map((c) => c.id).find((id) => id !== selectedCharacterId) ?? null;
    return enemyId ? campaign.characters[enemyId] ?? null : null;
  }, [campaign, gameData, selectedCharacterId]);

  const startBattle = useCallback(async () => {
    if (!gameData || !campaign || !selected || !enemy) return;

    const initial = createBattleFromCampaign(gameData, campaign, {
      seed,
      playerCharacterId: selected.id,
      enemyCharacterId: enemy.id
    });

    const advanced = autoAdvanceAi(gameData, initial.nextState, initial.events);
    setBattle(advanced.state);
    setBattleLog(advanced.events);
    setResults(null);
    setView("battle");

    if (advanced.state.isComplete) {
      const applied = applyBattleResultsToCampaign(gameData, campaign, advanced.state);
      await store.saveCampaign(applied.nextCampaign);
      setCampaign(applied.nextCampaign);
      setResults(applied.summary);
      setView("results");
    }
  }, [campaign, enemy, gameData, seed, selected, store]);

  const onPlayerUseMove = useCallback(
    async (moveId: string) => {
      if (!gameData || !campaign || !battle) return;
      if (battle.isComplete) return;

      const actorId = getActiveCombatantId(battle);
      const legal = getLegalActions(gameData, battle, actorId);
      const action = legal.find((a) => a.moveId === moveId);
      if (!action) return;

      const res = applyAction(gameData, battle, action);
      const advanced = autoAdvanceAi(gameData, res.nextState, [...battleLog, ...res.events]);

      setBattle(advanced.state);
      setBattleLog(advanced.events);

      if (advanced.state.isComplete) {
        const applied = applyBattleResultsToCampaign(gameData, campaign, advanced.state);
        await store.saveCampaign(applied.nextCampaign);
        setCampaign(applied.nextCampaign);
        setResults(applied.summary);
        setView("results");
      }
    },
    [battle, battleLog, campaign, gameData, store]
  );

  if (view === "loading") {
    return (
      <div className="app">
        <div className="container">
          <header className="header">
            <div>
              <div className="title">tbrpg</div>
              <div className="subtitle">Loading sample game data…</div>
            </div>
          </header>
          <div className="card">Please wait…</div>
        </div>
      </div>
    );
  }

  if (view === "error") {
    const err = error as any;
    return (
      <div className="app">
        <div className="container">
          <header className="header">
            <div>
              <div className="title">tbrpg</div>
              <div className="subtitle">Failed to load</div>
            </div>
            <div className="headerActions">
              <button className="btn secondary" onClick={() => void resetSave()}>
                Reset save
              </button>
            </div>
          </header>

          <div className="card">
            <div className="sectionTitle">Error</div>
            {err instanceof GameDataValidationError ? (
              <>
                <p className="muted">Game data JSON failed validation:</p>
                <ul className="list">
                  {err.issues.slice(0, 20).map((i: any, idx: number) => (
                    <li key={idx}>
                      <code>{formatPath(i.path)}</code>: {i.message}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <pre className="pre">{String(err?.stack ?? err?.message ?? err)}</pre>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!gameData || !campaign) return null;

  return (
    <div className="app">
      <div className="container">
        <header className="header">
          <div>
            <div className="title">tbrpg</div>
            <div className="subtitle">Turn-based sandbox (sample game)</div>
          </div>
          <div className="headerActions">
            <a className="link" href={GAME_DATA_URL} target="_blank" rel="noreferrer">
              View JSON
            </a>
            <button className="btn secondary" onClick={() => void resetSave()}>
              Reset save
            </button>
          </div>
        </header>

        {view === "select" && (
          <>
            <div className="card">
              <div className="sectionTitle">Choose your character</div>
              <div className="muted">Progression is saved locally. Win battles to gain XP and grow stronger.</div>
            </div>

            <div className="grid cards">
              {characters.map((c) => {
                const isSelected = c.id === selectedCharacterId;
                const combatLevel = combatTrack ? getTrackLevel(combatTrack, c.xp.combat ?? 0) : 1;
                return (
                  <div key={c.id} className={`card characterCard ${isSelected ? "selected" : ""}`}>
                    <div className="cardHeader">
                      <div>
                        <div className="cardTitle">{c.name}</div>
                        <div className="muted">{gameData.characters.find((x) => x.id === c.id)?.description ?? ""}</div>
                      </div>
                      <div className="pill">Combat L{combatLevel}</div>
                    </div>

                    <div className="statGrid">
                      {Object.entries(c.baseStats).map(([statId, value]) => (
                        <div key={statId} className="statRow">
                          <div className="statKey">{statName(statId)}</div>
                          <div className="statVal">{value}</div>
                        </div>
                      ))}
                    </div>

                    <div className="smallRow">
                      <div className="muted">Moves</div>
                      <div className="mono">{c.moveIds.map((id) => gameData.moves.find((m) => m.id === id)?.name ?? id).join(", ")}</div>
                    </div>

                    <div className="btnRow">
                      <button className="btn" onClick={() => setSelectedCharacterId(c.id)}>
                        {isSelected ? "Selected" : "Select"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="card footerBar">
              <div className="muted">
                Selected: <span className="mono">{selectedCharacterId ?? "—"}</span>
              </div>
              <button
                className="btn"
                onClick={() => setView("confirm")}
                disabled={!selectedCharacterId || !enemy}
                title={!selectedCharacterId ? "Select a character first" : undefined}
              >
                Continue
              </button>
            </div>
          </>
        )}

        {view === "confirm" && selected && enemy && (
          <div className="grid">
            <div className="card">
              <div className="sectionTitle">Confirm battle</div>
              <div className="muted">
                You will fight the character you didn’t select. Seed controls deterministic rolls and AI choices.
              </div>
            </div>

            <div className="grid twoCols">
              <div className="card">
                <div className="cardTitle">You</div>
                <div className="bigName">{selected.name}</div>
              </div>
              <div className="card">
                <div className="cardTitle">Opponent</div>
                <div className="bigName">{enemy.name}</div>
              </div>
            </div>

            <div className="card">
              <div className="sectionTitle">Battle seed</div>
              <div className="muted">Try different seeds to test edge cases and balance.</div>
              <div className="fieldRow">
                <input className="input" value={seed} onChange={(e) => setSeed(e.target.value)} />
                <button className="btn secondary" onClick={() => setSeed(`${Date.now()}`)}>
                  Randomize
                </button>
              </div>
            </div>

            <div className="card footerBar">
              <button className="btn secondary" onClick={() => setView("select")}>
                Back
              </button>
              <button className="btn" onClick={() => void startBattle()}>
                Start battle
              </button>
            </div>
          </div>
        )}

        {view === "battle" && battle && (
          <div className="grid">
            <div className="card">
              <div className="sectionTitle">Battle</div>
              <div className="muted">
                Turn <span className="mono">{battle.turn}</span> • Active:{" "}
                <span className="mono">{battle.combatants[getActiveCombatantId(battle)]?.name}</span>
              </div>
            </div>

            <div className="grid twoCols">
              {Object.values(battle.combatants).map((c) => {
                const hpId = gameData.rules.hpStatId;
                const hp = c.resources[hpId] ?? 0;
                const maxHp = c.baseStats[hpId] ?? 0;
                const pct = maxHp > 0 ? Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100))) : 0;

                return (
                  <div key={c.id} className="card">
                    <div className="cardHeader">
                      <div>
                        <div className="cardTitle">{c.name}</div>
                        <div className="muted">
                          <span className="pill small">{c.controller}</span>
                        </div>
                      </div>
                      <div className="mono">
                        {hp}/{maxHp} {statName(hpId)}
                      </div>
                    </div>

                    <div className="hpBar">
                      <div className="hpFill" style={{ width: `${pct}%` }} />
                    </div>

                    <div className="smallRow">
                      <div className="muted">Statuses</div>
                      <div className="mono">
                        {c.statuses.length
                          ? c.statuses
                              .map((s) => {
                                const name = gameData.statuses.find((x) => x.id === s.statusId)?.name ?? s.statusId;
                                const dur = s.remainingTurns != null ? ` (${s.remainingTurns}t)` : "";
                                const stacks = s.stacks > 1 ? ` x${s.stacks}` : "";
                                return `${name}${stacks}${dur}`;
                              })
                              .join(", ")
                          : "—"}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid twoCols">
              <div className="card">
                <div className="sectionTitle">Actions</div>
                {!battle.isComplete ? (
                  <>
                    {(() => {
                      const actorId = getActiveCombatantId(battle);
                      const actor = battle.combatants[actorId]!;
                      if (actor.controller !== "Player") {
                        return <div className="muted">Enemy is thinking…</div>;
                      }

                      const legal = getLegalActions(gameData, battle, actorId);
                      return (
                        <div className="btnGrid">
                          {legal.map((a) => {
                            const move = gameData.moves.find((m) => m.id === a.moveId);
                            return (
                              <button key={a.moveId} className="btn" onClick={() => void onPlayerUseMove(a.moveId)}>
                                <div className="btnTitle">{move?.name ?? a.moveId}</div>
                                <div className="btnDesc">{move?.description ?? ""}</div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </>
                ) : (
                  <div className="muted">Battle complete.</div>
                )}
              </div>

              <div className="card">
                <div className="sectionTitle">Combat log</div>
                <div className="log">
                  {battleLog.slice(-200).map((ev, idx) => (
                    <div key={idx} className="logLine">
                      {formatEvent(gameData, battle, ev)}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="card footerBar">
              <button className="btn secondary" onClick={() => setView("confirm")}>
                Back
              </button>
              <button className="btn" disabled={!battle.isComplete} onClick={() => setView("results")}>
                View results
              </button>
            </div>
          </div>
        )}

        {view === "results" && selected && enemy && results && (
          <div className="grid">
            <div className="card">
              <div className="sectionTitle">Results</div>
              <div className="muted">
                Winner: <span className="mono">{results.winnerCharacterId ?? "Draw"}</span>
              </div>
            </div>

            <div className="grid twoCols">
              {[selected.id, enemy.id].map((charId) => {
                const c = campaign.characters[charId]!;
                const summary = results.perCharacter[charId]!;
                const xpRows = Object.entries(summary.xpGained);
                const itemRows = Object.entries(summary.itemsGained);
                const levelRows = Object.entries(summary.levelsGained).filter(([, v]) => v > 0);

                return (
                  <div key={charId} className="card">
                    <div className="cardTitle">{c.name}</div>

                    <div className="smallRow">
                      <div className="muted">XP gained</div>
                      <div className="mono">
                        {xpRows.length ? xpRows.map(([t, v]) => `${t}: +${v}`).join(", ") : "—"}
                      </div>
                    </div>

                    <div className="smallRow">
                      <div className="muted">Levels gained</div>
                      <div className="mono">
                        {levelRows.length ? levelRows.map(([t, v]) => `${t}: +${v}`).join(", ") : "—"}
                      </div>
                    </div>

                    <div className="smallRow">
                      <div className="muted">Items gained</div>
                      <div className="mono">
                        {itemRows.length ? itemRows.map(([id, q]) => `${id} x${q}`).join(", ") : "—"}
                      </div>
                    </div>

                    <div className="sectionDivider" />

                    <div className="sectionTitle">Current stats</div>
                    <div className="statGrid">
                      {Object.entries(c.baseStats).map(([statId, value]) => (
                        <div key={statId} className="statRow">
                          <div className="statKey">{statName(statId)}</div>
                          <div className="statVal">{value}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="card footerBar">
              <button className="btn secondary" onClick={() => setView("select")}>
                Character select
              </button>
              <button className="btn" onClick={() => void startBattle()}>
                Fight again
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
