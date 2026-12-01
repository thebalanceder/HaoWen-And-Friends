# KedaiAgent — Technical Design (v4.0, Jom Bina)

**Updated:** 1 Dec 2026 · Implements [01-PRD](01-PRD.md). Schema in [04-Backend-Schema](04-Backend-Schema.md).

---

## 1. Stack (decided)

| Part | Choice | Why |
|---|---|---|
| App | **Next.js (App Router) + TypeScript**, one repo | One deploy for the UI, API routes and the Telegram webhook |
| Hosting | **Vercel** (free tier) | Live link from day 2 |
| Database | **Supabase** (Postgres, free tier) | Hosted, persists data. **Realtime** updates the dashboard instantly when a simulator or Telegram message lands, which is the demo's wow moment. Auth for the seller's login. Storage for slip images. |
| AI | **ILMU API** via the `openai` npm package, `baseURL: https://api.ilmu.ai/v1` | OpenAI-compatible. Malay and Manglish trained. Bills the ILMU PAYG balance. |
| Models | `ilmu-glm-5.3-flash` for message sorting, extraction and slips (accepts images; RM 0.55 in / RM 1.85 out per 1M tokens). Try `ilmu-mini-v3.3` (cheaper) for sorting once tests pass. Try `ilmu-v3.1` if BM parsing is weak. | Cost and accuracy |
| Telegram | Bot API with a **webhook** (no polling, no extra library; plain `fetch`) | Free, no approval |
| Styling | Tailwind CSS, mobile-first | Seller uses a phone |
| Build tool | **ILMUcode** (see [09 §10](09-ILMUcode-JomBina-Plan.md)) | Event requirement |

## 2. How a message flows

```
Telegram webhook ─┐
Simulator form ───┼─► saveMessage() ─► processMessage() ─► Supabase ─► Realtime ─► Dashboard
Chat export .txt ─┘                         │
                                            ├─ 1. ILMU: sort + extract (one JSON call)
                                            ├─ 2. applyToOrders(): new / change / cancel
                                            ├─ 3. matchPayment() if payment
                                            ├─ 4. draftReply() → status "draft" (never sent)
                                            └─ 5. log every change in activity_log
Seller taps Approve ─► sendReply() ─► Telegram sendMessage | simulator thread
```

All channels call the same `processMessage(messageId)`. Channel code only saves and sends.

## 3. The AI call (one call per message)

- `response_format: { type: "json_object" }` (supported by ILMU).
- The system prompt includes: the menu (item names, aliases, prices), **the customer's open orders** (so it can detect changes), today's date in Malaysia time (UTC+8), and the label list.
- Output, validated with **zod** before use. Anything invalid becomes `needs_review`:

```json
{
  "label": "order | change | cancel | payment | question | complaint | other",
  "items": [{ "menu_item": "seri muka", "qty": 2 }],
  "target_order_id": "uuid or null (for change/cancel)",
  "change": { "op": "set_qty | add | remove | cancel", "menu_item": "...", "qty": 3 },
  "pickup": "2026-12-06T10:00+08:00 or null",
  "payment_method": "cod | transfer | null",
  "payment_claim": { "amount": 24.00, "reference": "...", "date": "..." },
  "confidence": 0.0,
  "needs_review_reason": "string or null"
}
```

- Item names are matched to the menu **in code** (aliases plus a lowercase match). The AI may never invent a menu item or a price; prices always come from the database.
- If confidence is below 0.7 or an item is unknown, the message goes to "Needs a look".
- **Slips:** an image message is sent as an image input to `ilmu-glm-5.3-flash`, which extracts the amount, date and reference.

## 4. Business logic (in code, not the AI)

| Function | Rule |
|---|---|
| `applyToOrders` | `order` → a new order. `change`/`cancel` → update `target_order_id` only if it belongs to the same customer and is still open. Otherwise use the customer's latest open order, or "needs a look" if there are two or more. Store before/after in `activity_log`. |
| `checkCapacity` | Sum per item per pickup day against `capacity`. If over, the draft reply becomes "sorry, full" and the order is set to `over_capacity` for her to decide. |
| `matchPayment` | Match on customer, amount equal to the unpaid total, and date within 3 days. The same `reference` (or the same image hash) seen before → `duplicate` flag. The amount differs → `mismatch` flag. Otherwise `matched`. Never a "fake" label. |
| `dayPlan(day)` | Sum the quantities of non-cancelled orders for that pickup day. **Made to order:** × recipe → minus the pantry → shopping list. **Sell from stock:** reserved vs `stock_qty` → left, low-stock (≤ `low_stock_at`) and restock list. Revenue = Σ qty × price. Cost = Σ qty × unit cost (recipe cost or buy-in price). Profit = revenue − cost. |
| `unanswered()` | Messages labelled `question` with no sent reply to that customer after them, older than `settings.unanswered_hours` (default 3). |
| `undo(activityId)` | Applies the stored `before` snapshot as a new activity row (the log is never edited). A sent message can't be undone. |

## 5. Channels

**Telegram**
- Bot created with @BotFather. `setWebhook` to `https://<app>/api/telegram/webhook` with a `secret_token`. The route rejects any request without the matching `X-Telegram-Bot-Api-Secret-Token` header.
- Customer = Telegram `chat.id`. On `/start`, the bot asks for a name, then sends a short welcome in BM.
- Photos: `getFile`, then download, store in Supabase Storage, and run the slip reader.
- Sending: `sendMessage` to `chat.id`, only from `sendReply()`, which only runs on the seller's tap.
- Return 200 quickly. If processing is slow on Vercel, save first and process in the same request with a timeout guard. Test on day 3.

**WhatsApp simulator**
- `/demo` page. The fake phone posts to `/api/simulator/send` with `{ customerName, text | image }`, and replies show up in the phone through Realtime.
- Every message is saved with `channel = 'simulator'`. These are excluded from all "real use" counts.

**Chat export import**
- Upload a .txt (one chat). The parser handles `[dd/mm/yyyy, hh:mm:ss] Name: text` (iPhone) and `dd/mm/yyyy, hh:mm - Name: text` (Android), and multi-line messages.
- The seller picks which sender is her. Only messages after `chat_imports.last_message_at` are processed.
- **Get a real export from the seller on day 1.** Formats change with phone language.

## 5A. Setup by chatting (F17)

- A `/setup` page runs a chat with ILMU (`ilmu-glm-5.3-flash`). The system prompt holds a fixed checklist: business type, items (name, aliases, price, unit), recipes with costs **or** stock counts with buy-in prices, pantry, capacity, lead time, and 3 example replies for tone.
- Each turn returns JSON `{ "reply": "next question", "draft": { ...partial shop config }, "done": false }`. The draft is validated with zod and shown live as a card beside the chat.
- **Menu photo:** an uploaded image goes in as an image input with "list items and prices" → merged into `draft.items`. The seller confirms every item.
- **Save** writes the draft to `shops`, `items`, `recipe_lines`/stock and `settings` in one transaction. Before Save, nothing touches the database except the chat log.
- The message-sorting prompt is built from the shop's config, so a reseller gets "size/colour" extraction and a kuih seller gets "kotak/keping", with no code change.
- Shortcut: no booking/time-slot type. Upgrade path: add a `booking` business type with a `slots` table.

## 6. Accounts and the demo shops

- Each shop has a row in `shops`. The seller signs in with Supabase email magic link and sees only her shop (row-level security on `shop_id`).
- **Try demo** opens two seeded demo shops with a switcher: "Kuih Kak Ani (demo)" (made to order) and "Bundle Ayu (demo)" (sell from stock). No sign-up. It runs server-side as the demo shops only. "Reset demo" re-seeds them. The demo can't send real Telegram messages. Judges can also try `/setup` in demo mode; the result is saved only as a temporary demo shop.

## 7. Errors and limits

| Case | Handling |
|---|---|
| ILMU 429 (60 req/min PAYG default) | Retry once after the `retry-after` time. Otherwise mark "queued", and a "Process again" button appears. |
| ILMU 402 (out of credit) | Banner: "AI credit used up". Messages are still saved. |
| Bad JSON from the AI | One retry, then "needs a look" |
| Telegram send fails | The reply stays a draft with an error. The seller can retry. |

## 8. Security and privacy

- `ILMU_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` are server-only env vars on Vercel and in `.env.local` (gitignored). **Never committed.**
- Real customer names and messages appear in the video only with consent. Blur phone numbers. The demo uses invented data.
- Customers see a one-line notice from the bot: messages are read by the shop's AI assistant.

## 9. Environment variables

```
ILMU_API_KEY=            # sk-... from console.ilmu.ai
ILMU_MODEL=ilmu-glm-5.3-flash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
DEMO_SHOP_IDS=           # comma-separated: kuih, bundle
```
