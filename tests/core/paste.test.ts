import { describe, expect, it } from "vitest";
import { splitPaste } from "@/lib/paste";

describe("splitPaste", () => {
  it("reads sender-prefixed WhatsApp lines (iOS, full date, Android, U+200E)", () => {
    const text = [
      "[1/12, 9:01 pm] Aina: 2 nasi lemak",
      "‎[1/12/26, 9:02:15 PM] Kak Ros: 1 kuih lapis",
      "1/12/26, 9:03 pm - Ali: ada rendang?",
    ].join("\n");
    expect(splitPaste(text)).toEqual([
      { sender: "Aina", text: "2 nasi lemak", stamp: "1/12, 9:01 pm" },
      { sender: "Kak Ros", text: "1 kuih lapis", stamp: "1/12/26, 9:02:15 PM" },
      { sender: "Ali", text: "ada rendang?", stamp: "1/12/26, 9:03 pm" },
    ]);
  });

  it("returns plain lines with no sender", () => {
    expect(splitPaste("2 nasi lemak\n1 teh tarik")).toEqual([{ text: "2 nasi lemak" }, { text: "1 teh tarik" }]);
  });

  it("handles mixed input: plain lines before a prefix stand alone, after it they continue", () => {
    expect(splitPaste("nak order\n[1/12, 9:01 pm] Aina: 2 nasi lemak\npickup 6pm")).toEqual([
      { text: "nak order" },
      { sender: "Aina", text: "2 nasi lemak\npickup 6pm", stamp: "1/12, 9:01 pm" },
    ]);
  });

  it("joins multi-line messages and drops blank lines", () => {
    const text = "\r\n[1/12, 9:01 pm] Aina: order:\r\n- 2 nasi lemak\r\n\r\n   \r\n- 1 teh\r\n[1/12, 9:05 pm] Ali: ok\n\n";
    expect(splitPaste(text)).toEqual([
      { sender: "Aina", text: "order:\n- 2 nasi lemak\n- 1 teh", stamp: "1/12, 9:01 pm" },
      { sender: "Ali", text: "ok", stamp: "1/12, 9:05 pm" },
    ]);
  });

  it("returns nothing for empty input", () => {
    expect(splitPaste(" \n\n")).toEqual([]);
  });
});
