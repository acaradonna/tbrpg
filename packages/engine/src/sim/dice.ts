import type { Dice } from "../data/gameData";
import type { RngState } from "./rng";
import { rngNextIntInclusive } from "./rng";

export type DiceRollResult = {
  rolls: number[];
  total: number;
};

export function rollDice(rng: RngState, dice: Dice): [DiceRollResult, RngState] {
  let next = rng;
  const rolls: number[] = [];
  let total = dice.bonus ?? 0;

  for (let i = 0; i < dice.count; i++) {
    const [roll, nextRng] = rngNextIntInclusive(next, 1, dice.sides);
    next = nextRng;
    rolls.push(roll);
    total += roll;
  }

  return [{ rolls, total }, next];
}


