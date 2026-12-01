# KedaiAgent — Product Requirements (v4.0, Jom Bina)

**Updated:** 1 Dec 2026 · **Event:** ILMUcode: Jom Bina (submit 8 Dec 2026, 12:00) · **Replaces:** PRD v3.1, the "AI agent office" version, which is kept in [archive/prd-v3.1-agent-office-2026-12-01.zip](archive/prd-v3.1-agent-office-2026-12-01.zip).

---

## 1. One line

**Mak Cik's orders are scattered across dozens of chats. KedaiAgent reads every message, sorts it, and tells her what to cook tonight, what to buy, who hasn't paid and how much she made. It runs on Malaysian AI (ILMU), and nothing goes to a customer until she taps approve.**

**Works for any chat-based seller.** On first use, the seller sets up the shop by chatting with KedaiAgent in BM or English (or snaps a photo of the price list). The video and the proof stay focused on one real kuih seller.

## 2. Problem

Small sellers who take orders through personal chats (home kuih and food first; also bakers, florists, resellers, merch and frozen food) all struggle with the same things. A home kuih seller, each night:
- scroll through many chats to tally orders by hand, and miss changes such as "tukar jadi 3" or "cancel ye";
- work out ingredients in their heads, then run short or overbuy;
- chase payments, matching transfer slips to names by memory;
- forget to answer questions like "ada lagi tak?", which are lost sales;
- don't know their real profit per batch.

## 3. User

| Who | Role |
|---|---|
| **The seller** (primary) | A real home kuih or food seller known to the team (not yet chosen). Uses a phone, not a laptop. Types in BM and Manglish. |
| **Her customers** | 3–5 friendly regulars who agree to order through the shop's Telegram bot from 3 to 7 Dec. |
| **Judges** | Use the "Try demo" page with the WhatsApp simulator. No sign-up. |

## 4. Channels

| Channel | Status | Purpose |
|---|---|---|
| **Telegram bot** | Live | The real channel. Customers message the shop's bot. Messages reach the dashboard automatically, and approved replies are sent through the bot. |
| **WhatsApp simulator** | Demo only, labelled | A fake phone in the browser. Judges type as a customer and watch the dashboard update live. |
| **WhatsApp chat export** (.txt) | Live | Imports her existing WhatsApp chats (backlog) so nothing from before Telegram is lost. |
| **Official WhatsApp Business API** | Future work | Needs Meta business verification and has per-message costs. Named in the README and video as the next step. |

All channels feed **one inbox** and the same processing.

## 5. Features

IDs are referenced by [02-TRD](02-TRD.md), [05-Implementation-Plan](05-Implementation-Plan.md) and [06-Testing](06-Testing-and-Acceptance-Plan.md). ⭐ = wow factor shown in the video.

| ID | Feature | Must or nice | Requirement |
|---|---|---|---|
| F1 | **One inbox** | Must | Messages from all channels appear per customer, newest first, with the channel shown. |
| F2 | ⭐ **Auto-sorting** | Must | ILMU labels each message: 🛒 New order · ✏️ Change/cancel · 💸 Payment · ❓ Question · 😠 Complaint · 💬 Other. The seller can change a label with one tap. |
| F3 | **Order extraction** | Must | From an order message: customer, items, quantities, pickup day/time, payment method (COD or transfer). Unknown items are flagged, never guessed. |
| F4 | ⭐ **Change and cancel detection** | Must | "Tukar jadi 3", "cancel yang semalam", "tambah 1" update the customer's **existing** open order instead of creating a new one. Each change is shown as a before/after. |
| F5 | ⭐ **Tonight's plan** | Must | Depends on the business type chosen at setup. **Made to order** (kuih, cakes, bouquets, crafts): the total of each item to make, plus a materials shopping list scaled from her recipes, minus what she has. **Sell from stock** (resellers, merch, frozen food): reserved vs left per item, low-stock warnings and a restock list. |
| F6 | ⭐ **Profit** | Must | Revenue, cost (recipe cost or buy-in price) and profit for the day. |
| F7 | ⭐ **Payment matching** | Must | A transfer slip image or a "dah transfer" message is read (amount, date, reference) and matched to an order. Flags a wrong amount, the same slip sent twice, and unpaid orders. **Never claims to detect fake slips.** It says "check your bank app". |
| F8 | ⭐ **Unanswered-question catcher** | Must | Questions with no reply after a set time (default 3 hours) are listed as "almost-missed sales". |
| F9 | **Draft replies, approve to send** | Must | Every reply is drafted in the seller's tone. She taps Approve, Edit or Discard. Nothing is sent without a tap. Telegram replies go through the bot. Simulator replies appear on the fake phone. |
| F10 | ⭐ **One-tap payment reminder** | Must | For an unpaid order, a polite reminder is drafted ("Kak, just reminder ye untuk RM24 kuih semalam 😊") and sent with one tap. |
| F11 | **Capacity limit** | Nice | Max per item per day. When an order would go over, warn her and draft a "sorry, full for Saturday" reply. |
| F12 | **Daily summary** | Must | Orders, money in, money owed, what to buy, and unanswered questions on one screen. |
| F13 | **Activity log and Undo** | Must | Every change (order created/changed/cancelled, payment matched, label changed, reply sent) is logged. Undo reverses any change except a sent message. |
| F14 | **Chat export import** | Must | Upload a WhatsApp export .txt. Only messages newer than the last import for that chat are processed. Handles both Android and iPhone date formats. |
| F15 | ⭐ **WhatsApp simulator + Try demo** | Must | Split screen: a fake phone on the left, the dashboard on the right. Two seeded demo shops with a switcher: "Kuih Kak Ani" (made to order) and "Bundle Ayu" preloved clothes (sell from stock). "Reset demo" button. No sign-up. |
| F16 | **Shop settings** | Must | Editable forms for everything setup creates: business type, items (name, aliases, price, unit), recipes or stock counts, costs, pantry, capacity, reply tone, labels. |
| F17 | ⭐ **Setup by chatting** | Must | First-run chat in BM or English. ILMU asks what she sells, prices, units, recipes or stock, and lead time, and learns her reply tone from 3 of her past replies. She can **snap a photo of her menu or price list** to fill the items. It ends with a summary card. **Nothing is saved until she taps Save.** Any seller can be set up in about 2 minutes. |

## 6. Rules the product never breaks

1. **No message is sent to a customer without the seller's tap.**
2. A reply never states a price, date or availability that disagrees with the database at that moment.
3. One customer's name, order or phone number never appears in another customer's message.
4. Unknown items, unclear quantities and unreadable slips go to the seller as "needs a look". They are never guessed.
5. Payment checks only match and flag. They never say a slip is genuine or fake.
6. The ILMU key stays on the server.
7. Simulated messages are always labelled as simulated and are never counted as real use.

## 7. Out of scope (this week)

Booking businesses (futsal courts, tuition, salons: time slots, not items), real WhatsApp API or unofficial WhatsApp bots (ban risk), Shopee or other marketplaces, voice notes (ILMU audio support not checked), multi-staff roles, the old agent office, policy compiler, Trust Score and Disruption Drill, delivery routing, e-invoicing.

## 8. Success measures

| Measure | Target by 7 Dec |
|---|---|
| Real orders handled through Telegram | ≥ 10 |
| Changes or cancellations caught | ≥ 1, shown in the video |
| Seller uses it without the team in the room | At least 2 evenings |
| Extraction accuracy on the test set ([06](06-Testing-and-Acceptance-Plan.md)) | ≥ 90% of cases correct |
| Live link works in a private window, Try demo in under 10 s | Yes |
| Seller quote and permission to show her name or voice | Yes |
| The real seller's shop was created through setup chat | Yes, in under 5 minutes |

## 9. Open questions

- [ ] Who is the seller? Which phone (Android or iPhone)?
- [ ] Will 3–5 of her customers order through Telegram from 3 Dec?
- [ ] Does ILMU read transfer slips reliably? Test on day 2.
- [ ] Does the hackathon plan's credit cover API calls, or only ILMUcode?
- [ ] Organisers' answer on other coding agents (see [09 §10](09-ILMUcode-JomBina-Plan.md)).
