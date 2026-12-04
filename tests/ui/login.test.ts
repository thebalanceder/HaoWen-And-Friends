// P13: which shop the seller app opens for the signed-in user, and what the login form accepts as an email.
import { describe, expect, it } from "vitest";
import { loginError, pickShop, toCredentials, toEmail } from "@/app/login/session";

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

  it("two copies made in the same instant (Try demo): the same one opens every time, whatever order they come in", () => {
    const at = "2026-12-04T08:58:32.403Z";
    expect(pickShop([shop("b-ayu", true, at), shop("a-kuih", true, at)])).toBe("a-kuih");
    expect(pickShop([shop("a-kuih", true, at), shop("b-ayu", true, at)])).toBe("a-kuih");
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

describe("toCredentials", () => {
  it("a clean email and a password of 6 or more pass through (the password is kept exactly as typed)", () => {
    expect(toCredentials(" Ani@Gmail.com ", " kuih 1")).toEqual({ ok: true, email: "ani@gmail.com", password: " kuih 1" });
    expect(toCredentials("ani@gmail.com", "123456")).toEqual({ ok: true, email: "ani@gmail.com", password: "123456" });
  });

  it("a bad email is caught before the password", () => {
    expect(toCredentials("ani", "12")).toEqual({ ok: false, error: "bad_email" });
  });

  it("a password under 6 characters, or missing, is too short", () => {
    for (const bad of ["", "12345", null, undefined]) {
      expect(toCredentials("ani@gmail.com", bad)).toEqual({ ok: false, error: "short_password" });
    }
  });
});

describe("loginError", () => {
  it("turns Supabase's error codes into the message the seller sees", () => {
    expect(loginError("invalid_credentials")).toBe("wrong_password");
    expect(loginError("user_already_exists")).toBe("email_used");
    expect(loginError("email_exists")).toBe("email_used");
    expect(loginError("weak_password")).toBe("short_password");
    expect(loginError("email_address_invalid")).toBe("bad_email");
    expect(loginError("over_request_rate_limit")).toBe("too_many");
  });

  it("anything else, or no code, is a plain try-again", () => {
    expect(loginError("unexpected_failure")).toBe("failed");
    expect(loginError(undefined)).toBe("failed");
  });
});
