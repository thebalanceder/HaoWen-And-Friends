// P13: which shop the seller app opens for the signed-in user, and what the login form accepts as an email.
import { describe, expect, it } from "vitest";
import { pickShop, toEmail } from "@/app/login/session";

const shop = (id: string, is_demo: boolean, created_at: string) => ({ id, is_demo, created_at });

describe("pickShop", () => {
  it("no shop yet: nothing to open (the app sends them to Setup)", () => {
    expect(pickShop([])).toBeNull();
  });

  it("a real shop beats a demo copy, even a newer one", () => {
    expect(pickShop([
      shop("demo-old", true, "2026-12-01T00:00:00Z"),
      shop("real-new", false, "2026-12-03T00:00:00Z"),
    ])).toBe("real-new");
  });

  it("among real shops the oldest opens, whatever order they come in", () => {
    expect(pickShop([
      shop("b", false, "2026-12-03T00:00:00Z"),
      shop("a", false, "2026-12-01T00:00:00Z"),
      shop("c", false, "2026-12-02T00:00:00Z"),
    ])).toBe("a");
  });

  it("only demo copies (a Try demo visitor): the oldest copy opens", () => {
    expect(pickShop([
      shop("ayu", true, "2026-12-04T10:00:00.002Z"),
      shop("kuih", true, "2026-12-04T10:00:00.001Z"),
    ])).toBe("kuih");
  });
});

describe("toEmail", () => {
  it("cleans what the seller typed: spaces trimmed, lower case", () => {
    expect(toEmail("  Ani.Kuih@Gmail.com ")).toBe("ani.kuih@gmail.com");
  });

  it("refuses anything that isn't one email address", () => {
    for (const bad of ["", "   ", "ani", "ani@", "@gmail.com", "ani@gmail", "ani @gmail.com", "a@b.com, c@d.com", null, undefined, 42]) {
      expect(toEmail(bad)).toBeNull();
    }
  });
});
