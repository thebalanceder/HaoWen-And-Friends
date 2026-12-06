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
[![Tests](https://img.shields.io/badge/tests-462_passing-1F6B4A?style=flat-square)](#quality)
[![ILMUcode: Jom Bina](https://img.shields.io/badge/ILMUcode-Jom_Bina_2026-B4441F?style=flat-square)](#built-for-ilmucode-jom-bina)

**[Try the live demo →](https://hao-wen-and-friends.vercel.app/demo)** No sign-up. Your own private demo shop in seconds.

[The problem](#the-problem) · [What it does](#what-it-does) · [How it works](#how-a-night-works) · [Why KedaiAgent](#why-kedaiagent) · [Architecture](#architecture) · [Floorplan](#floorplan-the-map-of-the-app) · [Run it](#run-it-yourself)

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
| **📥 Every chat in one inbox** | Paste chats, drop a WhatsApp screenshot, import a chat export (.txt) or a Google Form CSV, or let customers order through a Telegram bot. All of it goes into one inbox. |
| **🏷️ Every message sorted** | Order, change, cancel, payment, question, complaint. You can correct a label with one tap. |
| **🔁 Changes, not duplicates** | "Tukar jadi 3", "tambah 1" and "cancel yang semalam" update the customer's existing order, shown as a before/after. |
| **🧾 Tonight's plan with profit** | What to make for tomorrow's pickups, a shopping list worked out from your recipes minus your pantry (or reserved vs left stock and a restock list), plus revenue, cost and profit. |
| **💬 Replies in your tone** | A draft reply for every message that needs one, with prices, dates and stock taken from your shop data. You approve, edit or discard each one. |
| **💸 Payment slips matched** | Slips are read and matched to orders. Wrong amounts and duplicate slips are flagged. It never claims a slip is "fake". |
| **👀 Needs a look** | Unclear messages, unknown items and missing pickup dates go here. KedaiAgent doesn't guess. |
| **⏰ Almost-missed sales** | Questions left unanswered for 3 hours are listed, so "ada lagi tak?" doesn't go cold. |
| **↩️ Undo everything** | Every change is logged and can be undone. The only exception is a reply that was already sent. |
| **🗣️ Set up by chatting** | Describe your shop in BM or English, or snap your price list. Nothing is saved until you tap Save. |

The app works for made-to-order sellers (kuih, cakes, catering) and sell-from-stock sellers (bundles, merch, frozen food). The plan adjusts to the type of shop.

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
```

1. **Messages come in** from wherever she already sells.
2. **ILMU reads each one** in a single JSON call: the label, items, quantities, pickup time, payment claim and a confidence score.
3. **Code applies it** to her orders. Business rules live in code, not in the AI: menu matching, prices, changes, capacity, stock and payment matching.
4. **Tonight updates live** with the plan, the shopping list, profit, the replies to approve and the things that need a look.
5. **She taps Approve.** Only then does a reply leave the app.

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

1. No message is sent without the seller's tap.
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
- **Paste sample chats** shows the jump from messy chats to tonight's plan in one click.
- Switch between **Kuih Kak Ani** (made to order) and **Bundle Ayu** (sell from stock).
- **Reset** starts the demo over at any time.

## Architecture

```mermaid
flowchart TB
    subgraph IN["Ways in"]
        TG["Telegram bot<br/>/api/telegram/webhook"]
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
        STATS["Stats"]
        SHOP["Shop + setup chat"]
    end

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
│   └── api/            telegram · simulator · demo · import · setup · slips · orders
├── components/         Card, StatCard, ChangeCard, StatusChip, TabBar …
└── lib/                process · ilmu · orders · plan · payments · replies · undo …
supabase/               schema.sql · seed.sql · migrations/
tests/                  core · channels · demo · inputs · setup · ui
docs/spec/              PRD · technical design · design brief · schema · test plan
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

To turn on the Telegram bot, set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` and redeploy, then point the bot at `https://<your-domain>/api/telegram/webhook` with `setWebhook`. Each seller then copies their own `t.me/<bot>?start=<shop id>` link from Shop settings; a customer who opens it is tied to that shop and their messages reach its Inbox. `TELEGRAM_SHOP_ID` is only the fallback for chats that never opened a seller's link.

## Quality

```bash
pnpm typecheck    # TypeScript
pnpm test         # 466 tests on an in-memory Postgres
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

Design and planning docs are in [`docs/spec`](docs/spec/): the [PRD](docs/spec/01-PRD.md), [technical design](docs/spec/02-TRD.md), [design brief](docs/spec/03-Design-Brief.md), [schema](docs/spec/04-Backend-Schema.md) and [test plan](docs/spec/06-Testing-and-Acceptance-Plan.md).

<div align="center">

**Jual je. Biar KedaiAgent yang susun.**

<sub>Sell. Let KedaiAgent sort the rest.</sub>

</div>
