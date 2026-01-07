import { describe, expect, it } from "vitest";
import { createRngState, rngNextFloat01, rngNextIntInclusive } from "./rng";
import { rollDice } from "./dice";

describe("seeded RNG", () => {
  it("is deterministic for numeric seeds", () => {
    const a0 = createRngState(123);
    const b0 = createRngState(123);

    let a = a0;
    let b = b0;
    const aSeq: number[] = [];
    const bSeq: number[] = [];

    for (let i = 0; i < 10; i++) {
      const [av, an] = rngNextFloat01(a);
      const [bv, bn] = rngNextFloat01(b);
      a = an;
      b = bn;
      aSeq.push(av);
      bSeq.push(bv);
    }

    expect(aSeq).toEqual(bSeq);
  });

  it("is deterministic for string seeds", () => {
    const a0 = createRngState("hello");
    const b0 = createRngState("hello");

    const [a1, aNext] = rngNextIntInclusive(a0, 1, 100);
    const [b1, bNext] = rngNextIntInclusive(b0, 1, 100);
    expect(a1).toBe(b1);

    const [a2] = rngNextIntInclusive(aNext, 1, 100);
    const [b2] = rngNextIntInclusive(bNext, 1, 100);
    expect(a2).toBe(b2);
  });

  it("dice rolls are deterministic", () => {
    const r0 = createRngState(999);
    const [r1, next] = rollDice(r0, { count: 3, sides: 6, bonus: 2 });
    const [r2] = rollDice(createRngState(999), { count: 3, sides: 6, bonus: 2 });

    expect(r1).toEqual(r2);
    // sanity: continuing advances state
    const [r3] = rollDice(next, { count: 1, sides: 6, bonus: 0 });
    expect(r3).not.toEqual(r1);
  });
});


