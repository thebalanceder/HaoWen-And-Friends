import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StatusChip } from "@/components/StatusChip";
import { Button } from "@/components/Button";
import { TabBar } from "@/components/TabBar";

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const text = (s: string) => s.replace(/<[^>]+>/g, "");

describe("StatusChip", () => {
  it("shows an icon and the word, in the seller's language", () => {
    const ms = html(h(StatusChip, { kind: "pay", value: "paid", lang: "ms" }));
    expect(ms).toContain("<svg");
    expect(text(ms)).toBe("Dah bayar");

    const en = html(h(StatusChip, { kind: "message", value: "needs_review", lang: "en" }));
    expect(en).toContain("<svg");
    expect(text(en)).toBe("Needs a look");
  });

  it("carries its tone for styling", () => {
    expect(html(h(StatusChip, { kind: "label", value: "complaint", lang: "en" }))).toContain('data-tone="bad"');
  });
});

describe("Button", () => {
  it("is a real button that can't double-submit while loading", () => {
    const out = html(h(Button, { loading: true, loadingText: "Sedang simpan" }, "Simpan"));
    expect(out).toMatch(/^<button/);
    expect(out).toContain('type="button"');
    expect(out).toContain('aria-busy="true"');
    expect(out).toMatch(/ disabled=""/);
    expect(text(out)).toBe("Sedang simpan");
  });

  it("can be disabled", () => {
    expect(html(h(Button, { disabled: true }, "Simpan"))).toMatch(/ disabled=""/);
  });
});

describe("TabBar", () => {
  it("has Tonight, Inbox, Orders, Shop, Stats in the seller's language, and marks the current tab", () => {
    const out = html(h(TabBar, { current: "inbox", lang: "en", badges: { inbox: 3 } }));
    const links = [...out.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)];
    expect(links.map((m) => m[1])).toEqual(["/tonight", "/inbox", "/orders", "/shop", "/stats"]);
    expect(links.map((m) => text(m[2]).replace(/\d+.*$/, ""))).toEqual(["Tonight", "Inbox", "Orders", "Shop", "Stats"]);
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(links[1][0]).toContain('aria-current="page"');
  });

  it("speaks in BM by default wording and shows a badge count", () => {
    const out = html(h(TabBar, { current: "tonight", lang: "ms", badges: { inbox: 3 } }));
    expect(text(out)).toContain("Malam ini");
    expect(text(out)).toContain("3");
  });

  it("U5b (run 6): each badge says what it counts, in the seller's language", () => {
    const en = html(h(TabBar, { current: null, lang: "en", badges: { tonight: 6, inbox: 3 } }));
    expect(en).toContain('title="6 drafts to approve"');
    expect(en).toContain('title="3 messages need a look"');
    const ms = html(h(TabBar, { current: null, lang: "ms", badges: { inbox: 3 } }));
    expect(ms).toContain('title="3 mesej perlu semak"');
  });
});
