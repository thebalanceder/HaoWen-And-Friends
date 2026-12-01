import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AiResult, NormalizedMessage, ProcessResult } from "@/lib/schemas";
import { processMessage } from "@/lib/process";

const dir = join(__dirname, "../fixtures/ilmu");
const fixtures = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => ({ name: f, ...JSON.parse(readFileSync(join(dir, f), "utf8")) }));

describe("ILMU fixtures", () => {
  it("has the 3 recorded fixtures", () => {
    expect(fixtures.map((f) => f.name).sort()).toEqual(["change.json", "new-order.json", "question.json"]);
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

describe("processMessage stub", () => {
  it.each([
    ["new-order.json", "order"],
    ["change.json", "change"],
    ["question.json", "question"],
  ])("%s returns a valid result labelled %s", async (name, label) => {
    const f = fixtures.find((x) => x.name === name)!;
    const res = ProcessResult.parse(await processMessage("shop-1", f.message));
    expect(res.status).toBe("processed");
    expect(res.ai?.label).toBe(label);
  });
});
