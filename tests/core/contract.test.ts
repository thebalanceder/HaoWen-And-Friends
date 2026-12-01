import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AiResult, NormalizedMessage } from "@/lib/schemas";

const dir = join(__dirname, "../fixtures/ilmu");
const fixtures = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => ({ name: f, ...JSON.parse(readFileSync(join(dir, f), "utf8")) }));

describe("ILMU fixtures", () => {
  it("has the P00 recorded fixtures", () => {
    expect(fixtures.map((f) => f.name)).toEqual(expect.arrayContaining(["change.json", "new-order.json", "question.json"]));
  });

  it.each(fixtures)("$name parses as NormalizedMessage + AiResult", (f) => {
    expect(NormalizedMessage.safeParse(f.message).success).toBe(true);
    expect(AiResult.safeParse(f.ai).success).toBe(true);
  });

  it("rejects an AI result with an unknown label", () => {
    const bad = { ...fixtures[0].ai, label: "spam" };
    expect(AiResult.safeParse(bad).success).toBe(false);
  });
});
