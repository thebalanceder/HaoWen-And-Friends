import { describe, expect, it } from "vitest";
import { formRowsToMessages, formStamp, parseCsv } from "@/lib/formCsv";
import { SAMPLE_FORM_CSV } from "@/lib/demo";
import { NormalizedMessage } from "@/lib/schemas";

const NOW = new Date("2026-12-05T12:00:00+08:00");
const MIDNIGHT = "2026-12-04T16:00:00.000Z"; // NOW's day starts at 00:00 MYT

describe("parseCsv", () => {
  it("splits plain rows", () => {
    expect(parseCsv("a,b,c\n1,2,3")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
  });
  it("keeps commas, newlines and doubled quotes inside quotes", () => {
    expect(parseCsv('x,"a, b","line1\nline2","say ""hi"""')).toEqual([["x", "a, b", "line1\nline2", 'say "hi"']]);
  });
  it("strips a BOM and handles CRLF and a trailing newline", () => {
    expect(parseCsv("﻿a,b\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("keeps empty fields and drops blank lines", () => {
    expect(parseCsv("a,,c\n\n,,\n1,,")).toEqual([["a", "", "c"], ["1", "", ""]]);
  });
  it("keeps a CRLF inside quotes as written", () => {
    expect(parseCsv('"a\r\nb",c')).toEqual([["a\r\nb", "c"]]);
  });
});

describe("formStamp", () => {
  it("reads Google's formats as Malaysia time", () => {
    expect(formStamp("2026/12/04 8:01:23 PM GMT+8")).toBe("2026-12-04T12:01:23.000Z");
    expect(formStamp("4/12/2026 20:01:23")).toBe("2026-12-04T12:01:23.000Z");
    expect(formStamp("12/24/2026 9:00:00")).toBe("2026-12-24T01:00:00.000Z"); // 24 can't be a month
    expect(formStamp("2026-12-04 20:01")).toBe("2026-12-04T12:01:00.000Z");
  });
  it("rejects nonsense", () => {
    expect(formStamp("semalam")).toBeNull();
    expect(formStamp("31/2/2026 10:00")).toBeNull();
  });
});

describe("formRowsToMessages", () => {
  it("maps BM headers into one line per row", () => {
    const rows = parseCsv([
      "Cap masa,Nama,No. telefon,Pesanan,Tarikh ambil,Cara bayar,Nota",
      '4/12/2026 20:01:23,Nurul,0123456789,"Seri muka 2 kotak",6/12,COD,',
    ].join("\n"));
    expect(formRowsToMessages(rows, NOW)).toEqual([
      { sender: "Nurul", text: "Seri muka 2 kotak, COD, ambil 6/12", sent_at: "2026-12-04T12:01:23.000Z", channel: "form" },
    ]);
  });
  it("maps EN headers, falls back to phone and to midnight today (MYT), keeps other answers labelled", () => {
    const rows = parseCsv([
      "Timestamp,Email address,Phone,Order,Pickup date,Anything else?",
      ",a@b.com,0199,\"Karipap 3\nbungkus\",tomorrow 9am,Less spicy",
    ].join("\n"));
    expect(formRowsToMessages(rows, NOW)).toEqual([
      { sender: "0199", email: "a@b.com", text: "Karipap 3 bungkus, ambil tomorrow 9am, Anything else?: Less spicy", sent_at: MIDNIGHT, channel: "form" },
    ]);
  });
  it("keeps an email / e-mel column as the row's email, never in the text; blank stays unset", () => {
    const rows = parseCsv("Nama,E-mel,Pesanan\nAli,ali@example.com,Karipap 3\nSiti,,Kuih 2\nAbu, abu@example.com ,Kuih 1");
    const msgs = formRowsToMessages(rows, NOW);
    expect(msgs.map((m) => m.email)).toEqual(["ali@example.com", undefined, "abu@example.com"]);
    expect(msgs.map((m) => m.text)).toEqual(["Karipap 3", "Kuih 2", "Kuih 1"]);
    expect(formRowsToMessages(parseCsv("Name,Email,Order\nAli,ali@example.com,Karipap 3"), NOW)[0].email).toBe("ali@example.com");
  });
  it("stamp-less rows get the same times on every read, 1 ms apart in file order", () => {
    const csv = "Name,Order\nAli,Karipap 3\nSiti,Kuih 2";
    const first = formRowsToMessages(parseCsv(csv), NOW);
    expect(first.map((m) => m.sent_at)).toEqual([MIDNIGHT, "2026-12-04T16:00:00.001Z"]);
    expect(formRowsToMessages(parseCsv(csv), new Date(NOW.getTime() + 3600_000))).toEqual(first);
  });
  it("skips rows with nothing to read and an empty file", () => {
    expect(formRowsToMessages(parseCsv("Timestamp,Name,Order\n4/12/2026 9:00,Ali,"), NOW)).toEqual([]);
    expect(formRowsToMessages([], NOW)).toEqual([]);
  });
  it("demo samples parse into 4 valid form messages per shop", () => {
    for (const csv of Object.values(SAMPLE_FORM_CSV)) {
      const msgs = formRowsToMessages(parseCsv(csv), NOW);
      expect(msgs).toHaveLength(4);
      for (const m of msgs) expect(NormalizedMessage.parse(m)).toMatchObject({ channel: "form" });
    }
    expect(formRowsToMessages(parseCsv(SAMPLE_FORM_CSV["Kuih Kak Ani"]), NOW).map((m) => m.email))
      .toEqual(["farah@example.com", "hakim@example.com", undefined, undefined]);
  });
});
