import { createElement as h } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EmptyState } from "@/components/EmptyState";
import { Field } from "@/components/Field";
import { SideNav } from "@/components/SideNav";
import { StatCard } from "@/components/StatCard";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

const text = (s: string) => s.replace(/<[^>]+>/g, "");

describe("Field", () => {
  it("ties the label, hint and error to the control", () => {
    const out = html(h(Field, { label: "Harga", name: "price", hint: "Dalam RM", error: "Nombor sahaja" }));
    const id = out.match(/<input[^>]* id="([^"]+)"/)![1];
    expect(out).toContain(`for="${id}"`);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain(`aria-describedby="${id}-hint ${id}-error"`);
  });

  it("renders a select or textarea when asked", () => {
    expect(html(h(Field, { as: "select", label: "Hari" }, h("option", null, "Sabtu")))).toContain("<select");
    expect(html(h(Field, { as: "textarea", label: "Nota" }))).toContain("<textarea");
  });
});

describe("EmptyState", () => {
  it("is an alert only in the error tone", () => {
    expect(html(h(EmptyState, { icon: "inbox", title: "Tampal chat", why: "Belum ada mesej." }))).not.toContain('role="alert"');
    expect(html(h(EmptyState, { icon: "warn", title: "Tak dapat muat", why: "Cuba lagi.", tone: "alert" }))).toContain('role="alert"');
  });
});

describe("StatCard", () => {
  it("shows the figure in tabular numbers with its comparison", () => {
    const out = html(h(StatCard, { label: "Untung", value: "RM38.50", comparison: "+RM6 vs Sabtu lepas", hero: true }));
    expect(out).toContain("tabular-nums");
    expect(out).toContain("theme-dark");
    expect(text(out)).toBe("UntungRM38.50+RM6 vs Sabtu lepas");
  });
});

describe("SideNav", () => {
  it.each(["rail", "sidebar"] as const)("%s has the same five tabs, badges and current tab as the tab bar", (variant) => {
    const out = html(h(SideNav, { variant, current: "orders", lang: "en", badges: { inbox: 3 } }));
    const links = [...out.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual(["/tonight", "/inbox", "/orders", "/shop", "/stats"]);
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(text(out)).toMatch(/3 messages need a lookInbox|Inbox3 messages need a look/); // U5b: the badge says what it counts
  });
});
