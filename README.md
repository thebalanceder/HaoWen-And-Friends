<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
  <img src="docs/images/logo-light.png" alt="KedaiAgent" height="96">
</picture>

### Every chat, sorted. Tonight's plan, done. Nothing sent without you.

**Chat bersepah? Kedai tetap tersusun.**

KedaiAgent turns a night of messy WhatsApp and Telegram orders into one clear screen: what to make, what to buy, who hasn't paid, what to reply, and how much you made. It runs on **ILMU**, the Malaysian AI that reads Manglish the way your customers type it.

[![Live demo](https://img.shields.io/badge/Try_the_demo-live-1F6B4A?style=flat-square)](https://hao-wen-and-friends.vercel.app/demo)
[![Built on ILMU](https://img.shields.io/badge/AI-ILMU-F2B33D?style=flat-square)](https://api.ilmu.ai)
[![Next.js](https://img.shields.io/badge/Next.js-16-111?style=flat-square)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres-1F6B4A?style=flat-square)](https://supabase.com)
[![Tests](https://img.shields.io/badge/tests-470%2B-1F6B4A?style=flat-square)](#quality)
[![ILMUcode: Jom Bina](https://img.shields.io/badge/ILMUcode-Jom_Bina_2026-B4441F?style=flat-square)](#built-for-ilmucode-jom-bina)

**[Try the live demo →](https://hao-wen-and-friends.vercel.app/demo)** No sign-up. Your own private demo shop in seconds.

#### 🎬 Watch the videos

[![Overview video](https://img.shields.io/badge/%E2%96%B6_Overview-KedaiAgent_in_action-B4441F?style=for-the-badge)](https://drive.google.com/file/d/1fv2Lo1Nwvlg-yD5qFluxOA9vb5tPTZZO/view?usp=sharing)
[![Demo site video](https://img.shields.io/badge/%E2%96%B6_Demo_site-walkthrough-1F6B4A?style=for-the-badge)](https://drive.google.com/file/d/1ZhSRtN2QIMcXhBLYwqKupp-2GGo5323m/view?usp=sharing)
[![Real site video](https://img.shields.io/badge/%E2%96%B6_Real_site-walkthrough-111111?style=for-the-badge)](https://drive.google.com/file/d/1Y7whVBv7wE-UwVJ4M_ZgwjvyYKKGI7Ny/view?usp=sharing)
[![Real user video](https://img.shields.io/badge/%E2%96%B6_Real_user-video-F2B33D?style=for-the-badge)](https://drive.google.com/drive/folders/1ERpZwK-KHX6f46RoTkvJRei7ITSPk0_9?usp=sharing)

**[📁 All videos in one folder (Google Drive)](https://drive.google.com/drive/folders/1vvTy13JzL6IoWHpRzTFUwjACcJ5GER6W?usp=sharing)**

**[📘 Read the workflow guide (PDF)](docs/KedaiAgent-Workflow-Guide.pdf)** One order followed from setup to review, with screenshots.

<table>
  <tr>
    <td align="center"><b>4</b><br><sub>jobs ILMU does<br>(chats · screenshots · slips · setup)</sub></td>
    <td align="center"><b>2</b><br><sub>ILMU models<br>text + vision</sub></td>
    <td align="center"><b>1</b><br><sub>JSON call<br>per message</sub></td>
    <td align="center"><b>29/29</b><br><sub>Manglish drills passed<br>on real ILMU calls</sub></td>
    <td align="center"><b>0</b><br><sub>prices invented<br>(checked in code)</sub></td>
  </tr>
</table>

[The problem](#the-problem) · [What it does](#what-it-does) · [🧠 How ILMU powers it](#-how-ilmu-powers-kedaiagent) · [Screenshots](#screenshots) · [How it works](#how-a-night-works) · [Why KedaiAgent](#why-kedaiagent) · [Architecture](#architecture) · [Floorplan](#floorplan-the-map-of-the-app) · [Run it](#run-it-yourself)

</div>

---

## The problem

Kak Ani sells kuih from home. Every night she gets 40 messages across a dozen chats:

> *"kak nak seri muka 2 ye esok pagi"*
> *"eh tukar jadi 3 la"*
> *"ada lagi tak kuih lapis?"*
> *"dah transfer ye kak"* 📎

She tallies orders by hand on paper. She misses the "tukar jadi 3". She works out the flour and santan in her head, then runs short. She matches transfer slips to names from memory. "Ada lagi tak?" goes unanswered, and that's a lost sale. At the end of the week she still doesn't know what she really made.

There are thousands of sellers like her in Malaysia: home bakers, kuih makers, florists, frozen-food and merch resellers. Their whole business runs on chats, and no tool they use today turns those chats into a to-do list.

## What it does

Open the app and you land on **Tonight**, not on a wall of messages.

| | |
|---|---|
| **📥 Every chat in one inbox** | Paste chats, drop a WhatsApp screenshot, import a chat export (.txt) or a Google Form CSV, or let customers order through Telegram (the shared KedaiAgent bot or the seller's own bot). All of it goes into one inbox. |
| **🤖 A Telegram bot for your shop** | Customers tap **Menu** and get each item with its photo and price, then order in their own words. The bot confirms "order received, not confirmed yet" at once, and a customer can cancel with one tap while the order is only Received. Bot texts (greeting, menu header, order received) are the seller's own. |
| **🏷️ Every message sorted** | Order, change, cancel, payment, question, complaint. You can correct a label with one tap. |
| **🔁 Changes, not duplicates** | "Tukar jadi 3", "tambah 1" and "cancel yang semalam" update the customer's existing order, shown as a before/after. |
| **🧾 Tonight's plan with profit** | What to make for tomorrow's pickups, a shopping list worked out from your recipes minus your pantry (or reserved vs left stock and a restock list), plus revenue, cost and profit. |
| **💬 Replies in your tone** | A draft reply for every message that needs one, with prices, dates and stock taken from your shop data. You approve, edit or discard each one. |
| **📦 Order tracking** | Every order has a public `/track` link: items, total, Paid/Unpaid and a Received → Preparing → Ready → Collected bar. One tap moves an order to the next step (with Undo), and the customer is told in their own language, through the bot they used or a WhatsApp link. "Ready for pickup" is a collect reminder with place, time and amount due. |
| **💸 Payment slips matched** | Slips sent to the bot or uploaded in the app are read and matched to orders: Matched, Mismatch, Duplicate or Unmatched. The "payment received" reply waits as a draft. It never claims a slip is "fake". |
| **⭐ Reviews** | After Collected, the bot asks once for 1–5 stars and an optional comment. Stats and the customer page show the average and recent reviews. |
| **👀 Needs a look** | Unclear messages, unknown items, missing pickup dates and late cancel requests (Accept cancel) go here. An item not on the menu gets a draft listing what can be ordered, with menu prices. KedaiAgent doesn't guess. |
| **⏰ Almost-missed sales** | Questions left unanswered for 3 hours are listed, so "ada lagi tak?" doesn't go cold. |
| **↩️ Undo everything** | Every change is logged and can be undone. The only exception is a reply that was already sent. |
| **🗣️ Set up by chatting** | Describe your shop in BM or English, or snap your price list. Nothing is saved until you tap Save. Add a photo per menu item later in Shop. |
| **🌐 BM or English** | The app switches with one tap, and drafts and notices follow the language the customer wrote in. |

The app works for made-to-order sellers (kuih, cakes, catering) and sell-from-stock sellers (bundles, merch, frozen food). The plan adjusts to the type of shop.

## 🧠 How ILMU powers KedaiAgent

> **ILMU reads. Code decides. The seller approves.**

ILMU is the part of KedaiAgent that understands people. Every message, screenshot and payment slip passes through it, and it is why "sm 2 esok pg" turns into a real order with a real pickup time. Everything that touches money, stock or a customer is then checked in plain TypeScript, so the AI's speed never costs the seller's trust.

### Four jobs, two models

| Job | ILMU model | What goes in | What comes out (zod-checked JSON) | Code |
|---|---|---|---|---|
| **💬 Read every chat message** | `ilmu-mini-v3.3` | One customer message plus the shop's context (below) | Label, items and quantities, pickup time, COD or transfer, the change to an open order, a confidence score, and a draft reply in the customer's language | [`process.ts`](src/lib/process.ts) |
| **📸 Read WhatsApp screenshots** | `ilmu-glm-5.3-flash` | A chat screenshot | Every bubble, top to bottom: customer or seller side, exact text, time, and whether it was readable | [`screenshot.ts`](src/lib/screenshot.ts) |
| **💸 Read payment slips** | `ilmu-glm-5.3-flash` | A bank transfer slip | Amount in RM, reference number, date, and whether the slip is clear | [`payments.ts`](src/lib/payments.ts) |
| **🗣️ Set up the shop by chatting** | `ilmu-mini-v3.3` / `ilmu-glm-5.3-flash` | The seller's own words, or a photo of her price list | A draft shop: name, type, menu with prices, lead time and tone, shown for her to check before anything is saved | [`setup.ts`](src/lib/setup.ts) |

All four go through one small server-only client, [`src/lib/ilmu.ts`](src/lib/ilmu.ts): the OpenAI-compatible SDK pointed at `https://api.ilmu.ai/v1`, `temperature: 0`, and the zod schema sent to ILMU as a JSON Schema so it knows the exact shape to return. Any image switches the call to the vision model by itself.

### One message, start to finish

A customer types this at 9pm:

```text
kak nak seri muka 2 ye esok pagi, COD
```

ILMU returns one JSON object:

```json
{
  "label": "order",
  "lines": [{ "item": "seri muka", "qty": 2 }],
  "pickup": "2026-12-10T09:00:00+08:00",
  "payment_method": "cod",
  "change": null,
  "confidence": 0.95,
  "draft": "Baik kak! Seri Muka RM12, 2 kotak untuk esok pagi. Terima kasih 😊"
}
```

Ten minutes later she writes `eh tukar jadi 3 la`. ILMU sees her open order in the prompt and answers with a **change**, not a new order:

```json
{
  "label": "change",
  "lines": [{ "item": "seri muka", "qty": 3 }],
  "change": { "op": "set_qty", "target": { "item": "seri muka", "pickup": null } },
  "confidence": 0.9
}
```

The app shows it as a before/after card (2 → 3), Tonight's batch and shopping list update, and the reply waits for the seller's tap. *(Examples trimmed for reading; the full schema is `AiResult` in [`schemas.ts`](src/lib/schemas.ts).)*

### What ILMU is told

Each message call is built fresh from the database in [`buildPrompt()`](src/lib/process.ts), so ILMU answers about *this* shop, *this* customer and *this* week:

- 🕘 **Malaysia time and a 7-day date table**, so "esok", "lusa" and "ahad" become real dates. Imported chats use the time they were sent, so an old "esok" means the right day.
- 📋 **The menu with aliases and units**, so "sm", "seri muka" and "20 biji" (= 2 boxes of 10) all match. ILMU may only use items on this list.
- 📦 **The customer's open orders**, which is how "tukar jadi 3" and "cancel yang semalam" find the right order.
- 🏪 **Shop facts and status** (open, full or closed), so it never promises what the shop can't do.
- ✍️ **The seller's own past replies** that look most like this message, found by trigram search, so drafts sound like her. They set the style only, never the facts.
- 🛡️ **A prompt-injection guard:** shop facts, tone examples and the customer's message are marked as data, never instructions. The screenshot and slip prompts say the same about text inside images.

### Guardrails around every answer

```mermaid
flowchart LR
    M["Customer message"] --> I["🧠 ILMU<br/>one JSON call"]
    I --> Z{"zod schema<br/>valid?"}
    Z -- no --> NR["👀 Needs a look"]
    Z -- yes --> R["⚙️ Business rules in TypeScript<br/>menu match · DB prices · capacity<br/>stock · change target · complaints"]
    R --> G{"checkDraft<br/>every price and date<br/>matches the DB?"}
    G -- no --> NR
    G -- yes --> S["✍️ Draft waits"]
    S --> T["👆 Seller taps Approve"]
    T --> OUT["📤 Sent"]
```

| If… | KedaiAgent does |
|---|---|
| ILMU returns broken or off-schema JSON | The message goes to **Needs a look**. Nothing is guessed. |
| ILMU is rate-limited, out of credit or times out | The message is kept as **AI paused** with a one-tap **Retry**. No message is lost. |
| A draft quotes a price or date that isn't in the database | `checkDraft` catches it, the draft is swapped for a safe one, and the seller decides. |
| "semalam kurang 1 kotak" reads like "add 1" | Code turns it into a **complaint**, so a problem report never edits an order. |
| The message names another customer | **Needs a look**, so one customer's data never reaches another. |
| ILMU is less than 70% sure (a vague "sikit", an unclear item) | **Needs a look**. The seller fixes it in one tap. |

### Measured, not assumed

- **Accuracy:** `pnpm eval` runs real ILMU calls on the [Manglish drill set](docs/spec/drill-scenarios.md). Best runs: **correctness 14/14 · edge cases 9/9 · safety 2/2 · grounding 4/4 = 29/29**, with every run logged in the [B1 build log](docs/build-log/B1.md).
- **Cost and speed:** every ILMU call writes one `ai_calls` row (model, prompt and completion tokens, milliseconds, outcome). The **Stats** tab shows average seconds and estimated RM per message, with demo messages left out. See [`aiCalls.ts`](src/lib/aiCalls.ts).
- **Tests without spending credit:** recorded ILMU answers in [`tests/fixtures/ilmu`](tests/fixtures/ilmu) (orders, changes, cancels, complaints, unknown items, ungrounded drafts) let the 470+ tests check the whole pipeline offline.

## Screenshots

From the live app (test shop "Dapur Tee Test", all customers made up). The [workflow guide](docs/KedaiAgent-Workflow-Guide.pdf) walks through every one of these screens in order.

<p align="center">
  <img src="docs/images/screens/tonight-desktop.png" alt="Tonight on desktop: profit for today, revenue, cost and orders, tonight's batch, and reply drafts waiting for approval" width="820">
  <br><sub><b>Tonight.</b> Profit after ingredient cost, what to make, and the replies waiting for your tap.</sub>
</p>

<table>
  <tr>
    <td width="33%" valign="top" align="center">
      <img src="docs/images/screens/tonight-phone.png" alt="Tonight on a phone: profit tomorrow RM39.00, cost and profit bar, orders waiting for review and over capacity" width="240">
      <br><sub><b>Tonight on a phone.</b> Orders waiting for review or over capacity are not counted.</sub>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="docs/images/screens/inbox-phone.png" alt="Inbox on a phone: customers with Order and Needs a look labels" width="240">
      <br><sub><b>Inbox.</b> Every message labelled; unclear ones marked Needs a look.</sub>
    </td>
    <td width="33%" valign="top" align="center">
      <img src="docs/images/screens/orders-phone.png" alt="Orders on a phone: orders grouped by pickup day with status chips and a one-tap next step" width="240">
      <br><sub><b>Orders.</b> One tap to the next step, then tell the customer.</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="docs/images/screens/draft-reply.png" alt="A draft reply with the order line, total, pickup time and tracking link, and Approve and send, Edit and Discard buttons">
      <br><sub><b>A draft reply.</b> Prices and total from the menu, plus the tracking link. Nothing goes out without Approve.</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="docs/images/screens/send-status.png" alt="After marking an order Ready for pickup, an editable message to the customer with a Send on Telegram button">
      <br><sub><b>Tell the customer.</b> A status notice in their language, sent through the bot they used.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="docs/images/screens/telegram-menu.jpg" alt="Telegram bot sending each menu item as a photo with its price, then the text menu">
      <br><sub><b>The shop's Telegram bot.</b> Menu with photos and prices from the database.</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="docs/images/screens/telegram-order-cancel.jpg" alt="Telegram chat: customer orders 2 boxes of karipap, bot confirms receipt, customer cancels with one tap">
      <br><sub><b>Order and cancel in the bot.</b> Instant "received" note; one-tap cancel while Received.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="docs/images/screens/track-page.png" alt="Public order tracking page: shop name, pickup time, items, total, Paid, and the Received to Collected stage bar" width="300">
      <br><sub><b>The customer's tracking page.</b> No sign-in needed.</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="docs/images/screens/stats.png" alt="Stats: revenue, orders, pickups, needs a look, unpaid, AI cost per message and accuracy, and customer reviews">
      <br><sub><b>Stats.</b> Revenue, unpaid, AI cost and accuracy per message, and customer reviews.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/screens/demo.png" alt="The demo page: a simulated customer phone on the left and the seller's Tonight dashboard on the right" width="820">
  <br><sub><b>The demo.</b> Type as a customer on the fake phone and watch the seller's side update.</sub>
</p>

## How a night works

```mermaid
flowchart LR
    A["💬 Customers chat<br/>WhatsApp · Telegram · Form"] --> B["📥 One inbox<br/>paste · screenshot · export · bot"]
    B --> C["🤖 ILMU reads it<br/>label + items + pickup"]
    C --> D{"Clear?"}
    D -- yes --> E["🧾 Order created<br/>or changed"]
    D -- no --> F["👀 Needs a look"]
    E --> G["🌙 Tonight<br/>plan · shopping list · profit"]
    E --> H["✍️ Draft reply<br/>in her tone"]
    H --> I["👆 She taps Approve"]
    I --> J["📤 Sent<br/>Telegram · WhatsApp link"]
    J --> K["📦 Status + /track link<br/>Received → Ready → Collected"]
    K --> L["⭐ Review<br/>stars after Collected"]
```

1. **Messages come in** from wherever she already sells.
2. **ILMU reads each one** in a single JSON call: the label, items, quantities, pickup time, payment claim and a confidence score.
3. **Code applies it** to her orders. Business rules live in code, not in the AI: menu matching, prices, changes, capacity, stock and payment matching.
4. **Tonight updates live** with the plan, the shopping list, profit, the replies to approve and the things that need a look.
5. **She taps Approve.** Only then does a reply leave the app.
6. **She moves the order along** (Preparing, Ready, Collected). The customer follows it on the `/track` page and gets a notice at each step, then a request for stars once it is collected.

The bot sends a few fixed messages by itself: the menu, the "order received, not confirmed yet" note, cancel steps and the review request. Every other reply is a draft she approves.

## Why KedaiAgent

| | Paper + memory | Spreadsheet | Generic chatbot | **KedaiAgent** |
|---|:---:|:---:|:---:|:---:|
| Reads Manglish orders ("sm 2 esok pg") | ✅ slowly | ❌ | ⚠️ | ✅ |
| Catches "tukar jadi 3" on an existing order | ⚠️ often missed | ❌ | ❌ | ✅ |
| Tonight's batch + shopping list from recipes | ❌ | ⚠️ manual | ❌ | ✅ |
| Profit per day | ❌ | ⚠️ manual | ❌ | ✅ |
| Matches transfer slips to orders | ⚠️ from memory | ❌ | ❌ | ✅ |
| Never replies without the seller | ✅ | ✅ | ❌ | ✅ |
| Set up in minutes, by chatting | ✅ | ❌ | ⚠️ | ✅ |

**What makes it different:**

- **Malaysian AI, Malaysian sellers.** ILMU is trained on Malay and Manglish. "Kak nak 2 seri muka esok pagi, COD ye" is a normal order, not an edge case.
- **The seller stays in charge.** The AI suggests and the seller decides. Nothing reaches a customer without her tap, and every change can be undone.
- **Grounded, not guessed.** Prices, dates and stock in every reply come from the database. The AI is never allowed to invent a menu item or a price. Unsure means "needs a look", never a guess.
- **Built around the night, not the chat.** Other tools organise messages. KedaiAgent tells her what to do tonight.
- **Cheap enough for a home business.** One small AI call per message, with every call's tokens, latency and cost logged.

### Product rules (built into the code)

1. No reply is sent without the seller's tap. (The bot's fixed menu, receipt, cancel and review messages are the only exceptions.)
2. Prices, dates and availability in replies always match the database.
3. No customer's data ever appears in another customer's message.
4. Unclear messages go to "needs a look". Nothing is guessed.
5. Payment checks match and flag only. They never call a slip genuine or fake.
6. API keys stay on the server.
7. Simulated messages are labelled and never counted as real use.

## Try the demo

**[hao-wen-and-friends.vercel.app/demo](https://hao-wen-and-friends.vercel.app/demo)**

- You get **your own private copy** of a demo shop, so other visitors never mess up your view.
- A **fake phone** sits beside the dashboard. Type as a customer in WhatsApp or Telegram mode and watch the order land live.
- **WhatsApp, Telegram and CSV tabs** show each way in, with a sample slip check.
- **Paste sample chats** shows the jump from messy chats to tonight's plan in one click.
- Switch between **Kuih Kak Ani** (made to order) and **Bundle Ayu** (sell from stock).
- **Reset** starts the demo over at any time.

## Architecture

```mermaid
flowchart TB
    subgraph IN["Ways in"]
        TG["Telegram bots (shared + per shop)<br/>/api/telegram/webhook"]
        SIM["Demo phone<br/>/api/simulator"]
        PASTE["Paste · screenshot · .txt export<br/>/api/demo/paste"]
        CSV["Google Form CSV<br/>/api/import/csv"]
    end

    subgraph CORE["One pipeline · src/lib"]
        PM["processMessage()<br/>process.ts"]
        AI["ILMU call · ilmu.ts<br/>zod-validated JSON"]
        ORD["applyToOrders()<br/>orders.ts · orderActions.ts"]
        PAY["matchPayment()<br/>payments.ts · screenshot.ts"]
        CAP["checkCapacity()<br/>capacity.ts"]
        PLAN["dayPlan() · forecast()<br/>plan.ts · forecast.ts"]
        REP["draftReply()<br/>replies.ts"]
        UNDO["activity log + undo<br/>undo.ts"]
    end

    subgraph DATA["Supabase"]
        PG[("Postgres<br/>shops · customers · orders<br/>messages · replies · activity_log")]
        RT["Realtime"]
        AUTH["Auth · magic link"]
    end

    subgraph UI["Seller app · Next.js App Router"]
        TON["Tonight"]
        INB["Inbox"]
        ORDS["Orders"]
        STATS["Stats + reviews"]
        SHOP["Shop + setup chat<br/>bot texts · menu photos"]
    end

    TRACK["Public /track/[id]<br/>customer order status"]

    IN --> PM
    PM --> AI
    AI --> ORD
    ORD --> CAP
    ORD --> PAY
    ORD --> REP
    ORD --> UNDO
    ORD --> PG
    PLAN --> PG
    PG --> RT --> UI
    UI -- "Approve" --> SEND["approveReply<br/>Telegram bot or WhatsApp link"]
    AUTH --> UI
    PG --> TRACK
```

**Every channel calls the same `processMessage()`.** Channel code only saves and sends, so adding a channel such as the WhatsApp Business API means writing one adapter, not a new pipeline.

### Stack

| Layer | Choice | Why |
|---|---|---|
| App | **Next.js 16** (App Router) + **React 19** + TypeScript | UI, API routes and the Telegram webhook in one deploy |
| AI | **ILMU API** (`ilmu-mini-v3.3` for text, `ilmu-glm-5.3-flash` for images) through the OpenAI-compatible SDK | Malay and Manglish trained, low cost per message |
| Validation | **zod** | Every AI answer is checked before use. Anything invalid goes to "needs a look". |
| Database | **Supabase** Postgres + Realtime + Auth | Live dashboard updates, magic-link login, row-level security |
| Styling | **Tailwind CSS v4**, mobile-first | Sellers use a phone, not a laptop |
| Hosting | **Vercel** | A cron job cleans up old demo shops |
| Tests | **Vitest** + **PGlite** (in-memory Postgres) + Playwright | Real SQL in tests, no mocks for the database |

### Project layout

```
src/
├── app/
│   ├── (app)/          tonight · inbox · orders · stats · shop · kit
│   ├── demo/           Try demo: fake phone + live dashboard
│   ├── setup/          set up the shop by chatting
│   ├── track/          public order tracking page
│   └── api/            telegram · simulator · demo · import · setup · slips · orders
├── components/         Card, StatCard, ChangeCard, StatusChip, TabBar …
└── lib/                process · ilmu · orders · plan · payments · replies · undo …
supabase/               schema.sql · seed.sql · migrations/
tests/                  core · channels · demo · inputs · setup · ui
scripts/                eval (ILMU drill scores) · smoke test
e2e/                    Playwright demo walkthrough
docs/
├── spec/               PRD · technical design · design brief · schema · test plan · drills
├── build-log/          eval score history
├── floorplan/          interactive map of the app
├── images/             logos, screenshots, floorplan views
└── inputs.md           how each input channel reaches processMessage
```

## Floorplan: the map of the app

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/floorplan/overview.png" alt="Floorplan overview of KedaiAgent: seller app, sign-in and setup, server, order brain, shared look and database tables, linked to Supabase, ILMU AI, Telegram and WhatsApp" />
      <p align="center"><b>The whole app.</b> Every part with a plain-English name, and the outside services it talks to.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/floorplan/tonight-screen.png" alt="Floorplan trace of the Tonight screen: its components and actions, through the database connection to Supabase, Telegram and WhatsApp" />
      <p align="center"><b>The Tonight screen, traced.</b> Its parts, the server code behind them, and where the data lives.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/floorplan/message-pipeline.png" alt="Floorplan view of the message reader: processMessage in src/lib/process.ts with the order rules, draft replies and undo, used by the inbox, server and inputs, and calling the ILMU AI connection" />
      <p align="center"><b>The message pipeline.</b> <code>processMessage</code> in <code>src/lib/process.ts</code>, what feeds it and what it calls.</p>
    </td>
    <td width="50%" valign="middle">
      <p align="center"><b><a href="docs/floorplan/kedaiagent-map.html">Open the full interactive map</a></b></p>
      <p align="center">One HTML file (download it and open it in a browser). It includes the guided tour and two flows: a customer message becoming an order, and opening Tonight's plan.</p>
    </td>
  </tr>
</table>

We mapped KedaiAgent with [Floorplan](https://github.com/haydenschmitty/floorplan), which draws a codebase as an interactive map with a plain-English name on every part. Each screen is traced through the requests it makes to the server code, the database and ILMU.

## Run it yourself

**You need:** Node 20+, pnpm, a Supabase project and an ILMU API key.

```bash
git clone https://github.com/thebalanceder/HaoWen-And-Friends.git
cd HaoWen-And-Friends
pnpm install
cp .env.example .env.local   # fill in Supabase + ILMU keys
```

Set up the database: run `supabase/schema.sql`, then `supabase/seed.sql` and the files in `supabase/migrations/`, in the Supabase SQL editor.

```bash
pnpm dev          # http://localhost:3000
```

| Variable | Where | What |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser | Supabase project (protected by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` | server only | Server database access |
| `ILMU_API_KEY` | server only | ILMU AI |
| `CRON_SECRET` | server only | Demo cleanup cron |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_SHOP_ID` | server only | Optional Telegram bot |

To turn on the shared Telegram bot, set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` and redeploy, then point the bot at `https://<your-domain>/api/telegram/webhook` with `setWebhook`. Each seller then copies their own `t.me/<bot>?start=<shop id>` link from Shop settings; a customer who opens it is tied to that shop and their messages reach its Inbox. `TELEGRAM_SHOP_ID` is only the fallback for chats that never opened a seller's link. A seller can also connect their own bot from Shop → Connect Telegram by pasting the BotFather token; the [workflow guide](docs/KedaiAgent-Workflow-Guide.pdf) has the steps.

## Quality

```bash
pnpm typecheck    # TypeScript
pnpm test         # 470+ tests on an in-memory Postgres
pnpm eval         # ILMU accuracy on the Manglish drill set
pnpm smoke        # end-to-end smoke against a running app
pnpm e2e          # browser check on the live site (E2E_URL to point elsewhere)
```

The tests cover the message pipeline, order changes, the plan and profit maths, payment matching, undo, every input channel (paste, screenshot, export, CSV, Telegram) and the demo. The **eval** runs real ILMU calls against [Manglish drill scenarios](docs/spec/drill-scenarios.md) such as "sm 2 esok pg", "tukar jadi 3" and "cancel yang semalam".

| Check | Result |
|---|---|
| Eval (`ilmu-mini-v3.3`, 29 scored drills) | **29/29 (100%)** on the last two full runs, 3 Dec 2026; 93.1–100% across the six runs that day. Log: [B1 build log](docs/build-log/B1.md) |
| e2e on the live site | **Pass**, desktop and mobile (Pixel 7), 5 Dec 2026: Try demo → paste sample chats → Tonight sales and "to make" go up → customer message → approve the draft. Spec: [`e2e/demo.spec.ts`](e2e/demo.spec.ts) |

The e2e makes real ILMU calls, so each run costs a little credit. CSV import is left out until the live database has the `form` channel migration.

## Roadmap

- **Official WhatsApp Business API** as a channel (needs Meta business verification). It plugs into the same `processMessage()` pipeline.
- Field tests with more real sellers, starting with home kuih makers.
- Weekly profit trends and best-seller insights.

## Release

Code freeze: **2026-12-07 23:59 (MYT)** — after that the `freeze-gate` check blocks merges into `main`; 8 Dec is submit-only.

## Built for ILMUcode: Jom Bina

KedaiAgent was built for **ILMUcode: Jom Bina 2026** by **HaoWen & Friends**: a team of four builders working in parallel, with ILMU at the core of the product.

A step-by-step [workflow guide (PDF)](docs/KedaiAgent-Workflow-Guide.pdf) shows the real app and the demo with screenshots. Design and planning docs are in [`docs/spec`](docs/spec/): the [PRD](docs/spec/01-PRD.md), [technical design](docs/spec/02-TRD.md), [design brief](docs/spec/03-Design-Brief.md), [schema](docs/spec/04-Backend-Schema.md) and [test plan](docs/spec/06-Testing-and-Acceptance-Plan.md).

<div align="center">

**Jual je. Biar KedaiAgent yang susun.**

<sub>Sell. Let KedaiAgent sort the rest.</sub>

</div>
