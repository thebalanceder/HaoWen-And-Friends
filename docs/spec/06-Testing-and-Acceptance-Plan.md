# KedaiAgent — Tests and Acceptance (v4.0, Jom Bina)

**Updated:** 1 Dec 2026 · Covers [01-PRD](01-PRD.md) F1–F17 and rules R1–R7 (§6 of the PRD).

## 1. How we test

- **Unit tests (vitest)** for code that must be exact: menu matching, `applyToOrders`, `dayPlan`, `matchPayment`, `unanswered`, `undo`, the chat-export parser.
- **AI test set** for message sorting and extraction: the cases in §2, plus the Manglish cases in [hackathon-kit/drill-scenarios.md](hackathon-kit/drill-scenarios.md). Run with `pnpm test:ai` against the real ILMU API. It prints a pass rate. **Target ≥ 90%.** Keep the run cost under RM 1.
- **Manual checks** in ILMUcode's built-in browser at 375 px, and on the seller's real phone.
- Add every real message the AI got wrong to the test set (with names removed).

## 2. Test cases

Demo shop "Kuih Kak Ani" seed ([04 §3](04-Backend-Schema.md)) unless stated.

| # | Feature | Input / setup | Expected |
|---|---|---|---|
| C01 | F2 F3 | "kak nak 2 kotak seri muka sabtu ambik pagi, cod" | label `order`; seri muka ×2; pickup Sat 6 Dec morning; COD |
| C02 | F3 | "nak sm 3 n lapis 1 utk esok" | aliases matched: seri muka ×3, kuih lapis ×1; pickup tomorrow |
| C03 | F3 R4 | "nak 2 kuih bahulu" (not on menu) | `needs_review`, reason "unknown item"; no order created |
| C04 | F4 | Ben has an open order (seri muka ×2) → "eh tukar jadi 3 ye" | same order, qty 2→3; `changed = true`; before/after logged |
| C05 | F4 | "cancel yang semalam" | Ben's latest open order → `cancelled`, kept, logged |
| C06 | F4 | Two open orders → "cancel ye" | `needs_review`, reason "which order?"; nothing changed |
| C07 | F4 | "tambah 1 karipap" | karipap line added to the open order |
| C08 | F2 | "ada lagi tak kuih lapis?" | label `question`; no order |
| C09 | F2 | "semalam kurang 1 kotak 😡" | label `complaint`; at the top of the inbox |
| C10 | F2 | "ok kak terima kasih" | label `other`; no draft needed |
| C11 | R3 | Draft for Aina | contains no other customer's name, order or number |
| C12 | R2 | Draft that mentions a price | price equals `items.price` at that moment |
| C20 | F5 | Sat orders: seri muka 10, lapis 5 | Make: 10 + 5; Buy = recipe × qty − pantry, rounded up to buy units |
| C21 | F5 | A cancelled order on Sat | not counted |
| C22 | F6 | Same as C20 | revenue RM 170; cost from recipes; profit = revenue − cost |
| C23 | F5 stock | Bundle Ayu: 2 reserved of stock 3, `low_stock_at` 1 | left 1 → low-stock row and restock list |
| C24 | F12 | Any day | summary numbers equal the Orders and Payments screens |
| C30 | F17 | Setup chat: "jual kuih, seri muka rm12 sekotak 8 keping" | draft has item seri muka, RM 12, unit kotak |
| C31 | F17 | Photo of a printed price list (5 items) | ≥ 4 of 5 items and prices correct in the draft; each needs a ✓ |
| C32 | F17 | Leave setup before Save | no rows in `shops`/`items` |
| C33 | F17 | "jual baju preloved" | business type `sell_from_stock`; asks for stock counts, not recipes |
| C40 | F7 | Dina's slip RM 24 = unpaid total RM 24 | `matched`; order paid |
| C41 | F7 | Slip RM 20 for a RM 24 order | `mismatch`; order stays unpaid; flagged red |
| C42 | F7 | The same slip image sent again | `duplicate` |
| C43 | F7 R5 | Any slip | UI text never says "genuine" or "fake"; footnote shown |
| C44 | F7 | Blurry or non-slip image | `needs_review` |
| C45 | F10 | Remind Dina | draft has her amount; sent only after tap |
| C50 | F14 | Android export format | parsed with right names, times, multi-line messages |
| C51 | F14 | iPhone export format | same |
| C52 | F14 | Import the same file twice | second import processes 0 messages |
| C53 | F14 | Seller's real export | ≥ 90% of order messages extracted correctly |
| C60 | F13 | Undo a cancel | order back to open; new `undo` log row; original kept |
| C61 | F13 | Undo the same row twice | refused |
| C62 | F13 | Undo a sent reply | refused with "messages can't be unsent" |
| C70 | R1 | Any path | no outgoing message without a seller tap (grep: `sendReply` called only from the approve route) |
| C71 | R6 | Browser bundle | no ILMU key or Telegram token (search the build output) |
| C72 | R7 | Simulator messages | excluded from the real-use numbers |
| C73 | Telegram | Webhook call without the secret header | 401; nothing saved |
| C74 | Errors | ILMU returns 429 / 402 | message `queued` / credit banner; no crash |

## 3. Acceptance before submitting (7 Dec)

- [ ] All C-cases pass, or failures are listed in the README as known issues.
- [ ] AI test set ≥ 90%.
- [ ] Live link: Try demo works in a private window on phone and desktop in under 10 s.
- [ ] The real seller used it on at least 2 evenings without the team present.
- [ ] Proof collected: ≥ 10 real orders, ≥ 1 change caught, a quote, consent to show.
- [ ] No secrets in the repo (`git log -p | grep -i "sk-"` is empty).
- [ ] Commit dates all fall within 1–7 Dec.
