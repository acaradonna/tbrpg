import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGameData } from "./gameData";

describe("sample game data", () => {
  it("parses data/sample-game/gameData.json", async () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const path = resolve(here, "../../../../data/sample-game/gameData.json");
    const raw = await readFile(path, "utf8");
    const json = JSON.parse(raw) as unknown;

    const data = parseGameData(json);
    expect(data.characters.length).toBeGreaterThanOrEqual(2);
    expect(data.moves.length).toBeGreaterThanOrEqual(1);
  });
});


