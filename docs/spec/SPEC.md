# KedaiAgent — Build Spec (v4.1, from grilling 1 Dec 2026)

Overrides [01-PRD](01-PRD.md) and [05-Implementation-Plan](05-Implementation-Plan.md) where they disagree. Tickets: the slices in ../slices/. Feature IDs (F1–F17) are from the PRD.

## Problem Statement

A small seller who takes orders through WhatsApp (home kuih first) has dozens of chats every night. They tally orders by hand, miss "tukar jadi 3" and "cancel ye", work out ingredients or stock in their head, forget to answer "ada lagi tak?", and don't know their profit. Nothing they use today turns messy Manglish chats into a list of what to do tonight.

## Solution

A phone-first web app. The seller drops in their chats (paste, WhatsApp screenshot or chat export). ILMU reads each message, sorts it, creates or **changes** the right order, and the home screen shows **Tonight**: replies to approve, things that need a look, and tonight's plan with profit. Nothing goes to a customer until the seller taps. Any chat seller can set up a shop by chatting with it. Judges use a private Try demo with a fake phone.

## User Stories

**Getting messages in**
1. As a seller, I want to paste a block of WhatsApp messages, so that I don't have to retype orders.
2. As a seller, I want to be asked "From who?" when a paste has no sender, so that orders never land on the wrong customer.
3. As a seller, I want "From who?" to autocomplete my existing customers or add a new one, so that it takes one tap.
4. As a seller, I want to upload WhatsApp screenshots, so that I can share chats straight from my phone.
5. As a seller, I want only my customer's bubbles (left side) read from a screenshot, with my own replies used as context only, so that my replies aren't turned into orders.
6. As a seller, I want unclear bubbles to go to "needs a look", so that nothing is guessed.
7. As a seller, I want to import a WhatsApp chat export (.txt) from Android or iPhone, so that my backlog isn't lost.
8. As a seller, I want re-importing a chat to process only messages newer than the last import, so that orders aren't duplicated.

**Sorting and orders**
9. As a seller, I want every message labelled (order, change, cancel, payment, question, complaint, other), so that I see what matters first.
10. As a seller, I want to change a label with one tap, so that I can correct the AI.
11. As a seller, I want orders extracted with items, quantities, pickup day/time and payment method, so that I don't tally by hand.
12. As a seller, I want item aliases ("sm", "seri muka") matched to my menu, so that casual spelling works.
13. As a seller, I want unknown items, unclear quantities and missing pickup dates flagged to "needs a look", so that nothing is guessed.
14. As a seller, I want AI-created orders to go live straight away with a one-tap fix on each card, so that I'm not confirming 30 orders a night.
15. As a seller, I want "tukar jadi 3", "tambah 1" and "cancel yang semalam" to update the customer's existing open order, so that I don't get duplicate orders.
16. As a seller, I want each change shown as before/after, so that I can trust it.
17. As a seller, I want a change from a customer with only one open order applied there, so that it just works.
18. As a seller, I want a change from a customer with several open orders matched by item and day, and if still unclear, shown in "needs a look" with the candidate orders as one-tap choices, so that it never picks the wrong order.
19. As a seller, I want messages to stay in the inbox marked "AI paused, retry" when ILMU is rate-limited, out of credit or times out, so that no message is lost.

**Tonight**
20. As a seller, I want the app to open on Tonight (To approve · Needs a look · Plan + profit), so that I see what to do, not a wall of messages.
21. As a made-to-order seller, I want the total of each item to make for pickups within my lead time (default 1 day), so that I know tonight's batch.
22. As a made-to-order seller, I want a shopping list scaled from my recipes minus my pantry, so that I don't run short or overbuy.
23. As a sell-from-stock seller, I want reserved vs left per item, low-stock warnings and a restock list, so that I don't oversell.
24. As a sell-from-stock seller, I want stock reserved when an order is created, released on cancel and deducted when collected, so that counts are right.
25. As a seller, I want revenue, cost and profit for the day, so that I know what I really made.
26. As a seller, I want orders with no pickup date kept out of the plan and in "needs a look", so that the plan is never wrong.

**Replies**
27. As a seller, I want a draft reply in my tone for messages that need one, so that I answer faster.
28. As a seller, I want to Approve, Edit or Discard each draft, so that nothing goes out without me.
29. As a seller, I want Approve to copy the reply and open WhatsApp to that customer when I have their number, so that sending is one tap.
30. As a seller, I want prices, dates and availability in drafts to always match my shop data, so that I never quote wrong.
31. As a customer, I never want to see another customer's name, order or number in my reply.

**Setup and settings**
32. As a new seller, I want to set up my shop by chatting in BM or English, so that I don't fill forms.
33. As a new seller, I want to snap my price list to fill my items, so that setup is fast.
34. As a new seller, I want to choose made to order or sell from stock, so that the plan fits my business.
35. As a new seller, I want my reply tone learned from 3 of my past replies, so that drafts sound like me.
36. As a new seller, I want a summary card and nothing saved until I tap Save, so that I stay in control.
37. As a seller, I want to edit everything setup created in Settings (items, aliases, prices, recipes or stock, pantry, lead time, tone), so that I can fix it later.
38. As a seller, I want to log in with an email magic link, so that I have no password to remember.
39. As a seller, I want the UI in BM by default with an English toggle, so that it's comfortable.

**Try demo (judges)**
40. As a judge, I want a Try demo button with no sign-up that loads in under 10 s, so that I can see it working immediately.
41. As a judge, I want my own private copy of the demo shop, so that other judges' tests don't mess up what I see.
42. As a judge, I want a fake phone next to the dashboard where I type as a customer, so that I see messages flow in live.
43. As a judge, I want a "Paste sample chats" button, so that one click shows the messy-chats → tonight's plan moment.
44. As a judge, I want to switch between Kuih Kak Ani (made to order) and Bundle Ayu (sell from stock), so that I see it works for any seller.
45. As a judge, I want a Reset demo button, so that I can start again.
46. As a judge, I want simulated messages clearly labelled, so that I know what's demo.

**Extras (after the core loop works)**
47. As a seller, I want transfer slips read and matched to orders with wrong-amount and duplicate-slip flags (never "fake"), so that I chase payments less. (F7)
48. As a seller, I want questions with no reply after 3 hours listed as almost-missed sales. (F8)
49. As a seller, I want a one-tap polite payment reminder for unpaid orders. (F10)
50. As a seller, I want a daily summary screen. (F12)
51. As a seller, I want an activity log with Undo for every change except a sent message. (F13)
52. As a seller, I want a per-item daily capacity with a "sorry, full" draft. (F11)
53. As a seller, I want customers to optionally order through a Telegram bot, with approved replies sent through it. (bonus channel)

## Implementation Decisions

- **Stack:** Next.js + TypeScript + Tailwind, Supabase (Postgres, Auth, Realtime, Storage), Vercel. ILMU through the OpenAI SDK at `https://api.ilmu.ai/v1`, called **only from the server**.
- **Models:** `ilmu-mini-v3.3` for text, `ilmu-glm-5.3-flash` for images (screenshots, slips, price-list photos). Both set in one config. If mini fails the Manglish eval, text switches to flash.
- **One AI call per message.** Input: the message, the customer's open orders, and the shop's item list with aliases. Output: strict JSON (label, extracted order lines, pickup, payment method, change target and operation, confidence, draft reply). Validated with zod. Invalid JSON or low confidence → `needs_review`. 429/402/timeout → `ai_paused` with a retry.
- **Core module `processMessage(shopId, message)`.** This is the main seam. It resolves the customer, calls ILMU, applies the deterministic rules (create, change or cancel order, needs-a-look routing, stock reservation) and writes the effects. Business rules stay in plain code, not in the prompt.
- **Change-target rule (deterministic):** one open order → that one; several → the one that matches the item and/or day; still ambiguous → `needs_review` with the candidate orders.
- **Plan window:** open orders with `pickup_at` within `lead_time_days`; orders without a pickup are excluded and flagged.
- **Stock:** reserved on create, released on cancel, deducted on collected (`done`).
- **One shop-config schema** (zod) shared by setup by chatting and Settings. The setup chat produces a draft config; Save writes it; Settings edits the same shape.
- **Input adapters** turn each source into a list of normalized messages `{sender?, text?, image?, sent_at, channel}` before `processMessage`: paste (sender from "From who?"), screenshot (flash reads left-side bubbles + timestamps), chat export (parser for Android and iPhone formats, incremental by `chat_imports.last_message_at`), simulator, and later Telegram.
- **Replies:** Approve = copy to clipboard + `wa.me/<number>?text=` when the customer's phone is known. Prices and dates in drafts are filled from the DB, not trusted from the model.
- **Try demo:** Supabase anonymous sign-in. Each visitor gets a private copy of the seeded shops (`is_demo`, `expires_at` = +24 h), cleaned up on a schedule. RLS scopes everything to the shop owner.
- **Auth:** email magic link for real sellers.
- **UI:** one mobile layout (centered on desktop). Tabs: Tonight · Inbox · Orders · Shop. BM by default + English toggle from one strings file. Monolith look per [03-Design-Brief](03-Design-Brief.md), frozen until the polish pass.
- **Schema changes vs [04](04-Backend-Schema.md):**
  - `messages.channel` and `customers.channel` add `paste` and `screenshot`.
  - `messages.status` adds `ai_paused`.
  - `customers.phone` (nullable).
  - `shops.expires_at` (nullable, demo copies).
  - `orders.status` `done` means collected.
  - A `needs_review` reason and the candidate order ids live in `messages.ai_json`.
- **Rules from PRD §6 stand:** nothing sent without a tap, replies match the DB, no cross-customer data, never guess, slips only match/flag, key on the server, simulated messages labelled and never counted.

## Testing Decisions

- A good test checks behaviour through the public seam (what orders, labels and plan come out for a given set of messages), never prompt text or internal helpers.
- **Seam 1 (main): `processMessage`** against a real test database, with ILMU replaced by recorded JSON responses. This covers new/change/cancel, the change-target rule, needs-a-look routing, `ai_paused`, stock reserve/release, the plan window and profit maths.
- **Eval: `npm run eval`** runs [drill-scenarios.md](drill-scenarios.md) against the real ILMU API and prints accuracy. It's run by hand (not CI, to save credit) and must be **≥ 90%** before freeze.
- **Input adapters:** chat export parser tested on Android and iPhone samples, plus incremental re-import.
- **Seam 2: one end-to-end browser check** of the Try demo: open it, tap Paste sample chats, see Tonight fill in, approve a draft.
- Prior art: test IDs C01–C74 in [06-Testing-and-Acceptance-Plan](06-Testing-and-Acceptance-Plan.md); reuse their cases as fixtures.

## Out of Scope

Booking businesses, the real WhatsApp Business API or unofficial WhatsApp bots, marketplaces, voice notes, multi-staff roles, the v3.1 agent office (policy compiler, Trust Score, Disruption Drill), delivery routing, e-invoicing, a separate desktop design. Parked for later (not dropped): the 2-minute video script, proof-of-use collection and the real seller's onboarding.

## Further Notes

- **Builder:** one person, prototyping in **Claude Code** first. This departs from decision D8 (ILMUcode as the main builder). Before submission, confirm with the organisers whether that's allowed, and disclose the tools in the README.
- Commits every day 1–7 Dec; freeze 7 Dec 12:00; no commits on 8 Dec.
- The real seller is still unknown (target 4 Dec). Build on the seeded Kuih Kak Ani shop until then.
