# KedaiAgent — Design Brief (v4.0, Jom Bina)

**Updated:** 1 Dec 2026 · Screens for [01-PRD](01-PRD.md) features F1–F17.

---

## 1. Direction

- **Phone first.** The seller uses it one-handed (in the kitchen, at the stall). Design at 375 px wide first; the desktop shows the same screens side by side.
- **Big and plain.** Body text 16 px minimum, tap targets 44 px minimum, short BM/English labels. Someone who has never used a dashboard must get every screen without help.
- **Monolith look, kept from v3.1:** near-black canvas, near-white text, 1px separators, colour only for status. Warmth comes from the copy and emoji, not decoration.
- Labels in **BM** or **English** (seller's choice). Messages stay as written.
- Labels follow the business type: "Masak / Make" for made-to-order shops, "Stok / Stock" for sell-from-stock shops.

| Token | Value | Use |
|---|---|---|
| Canvas | `#0B0B0C` | Background |
| Surface | `#141416` | Cards |
| Raised | `#1C1C1F` | Selected |
| Hairline | `#303034` | Separators |
| Text | `#F4F4F5` | Main text |
| Muted | `#A1A1AA` | Supporting text |
| Green | `#68B68B` | Paid, sent, done |
| Amber | `#E2B45A` | Needs a look, unanswered, over capacity, low stock |
| Red | `#EC8580` | Payment mismatch, duplicate slip, complaint |
| Gold | `#C6A66A` | Waiting on her tap (drafts) |
| Blue | `#86A7D5` | Changes (before/after) |

Status is never colour alone. Every status has an icon and a word.

## 2. Navigation

Bottom tab bar (phone), left rail (desktop):

| Tab | Screen | Badge |
|---|---|---|
| 📥 Inbox | F1, F2, F8, F9 | Drafts waiting + needs a look |
| 🧾 Orders | F3, F4, F11 | Today's orders |
| 🍳 Plan | F5, F6, F12 | Low-stock count (stock shops) |
| 💸 Payments | F7, F10 | Unpaid count |
| ⚙️ Shop | F13, F14, F16 | — |

## 3. Screens

### 3.1 Setup chat (first run) ⭐ F17
- Full-screen chat, with a **live "Your shop" card** on the right (desktop) or a pull-up sheet (phone) that fills in as she answers: business type, items and prices, recipes or stock, capacity, reply tone.
- A 📷 button: "Snap your menu / price list". Items found appear in the card, each with a ✓ / ✏️ / ✕.
- Quick-reply chips for common answers ("Buat ikut tempahan / Made to order", "Jual stok sedia ada / Sell from stock").
- It ends with the full summary card and one big **Simpan / Save** button. "Edit later in Shop settings" is shown under it.

### 3.2 Inbox (home)
- Top strip of three chips: **"3 drafts waiting"** (gold), **"2 need a look"** (amber), **"1 unanswered question"** (amber). Tapping a chip filters.
- One row per customer: name, channel icon (Telegram / simulator / imported), last message, **label chips** (🛒 ✏️ 💸 ❓ 😠), time.
- Tapping opens the **customer thread**: messages with label chips (tap to change); the linked order card; and at the bottom the **draft reply** with **Send** (approve), **Edit** and **Discard**.
- A change message shows a blue **before → after** card: "Seri muka 2 → 3".

### 3.3 Orders
- Grouped by pickup day. Each card: customer, items, total, a pay pill (Unpaid / Paid / Check), and a "changed" badge if a message edited it.
- Cancelled orders are struck through and kept, with Undo.
- Over capacity: amber banner "Saturday is full for seri muka (60/60)".

### 3.4 Plan ⭐ F5, F6, F12
- Day picker (defaults to tomorrow's pickups).
- **Made to order:** **Make** with big numbers per item ("40 seri muka"); **Buy** with the shopping list after the pantry ("2 tins santan, 1.5 kg rice flour") and tick boxes.
- **Sell from stock:** per item, reserved / left; amber **low stock** rows; a **Restock** list.
- **Profit** in large type: revenue − cost = profit.
- **Daily summary** card on top: orders, money in, money owed, to buy/restock, unanswered questions. This is the last shot of the video.
- **Share list** copies the shopping or restock list as text.

### 3.5 Payments ⭐ F7, F10
- **Unpaid** list with a one-tap **Remind** per order → opens the draft reminder for approval.
- **Slips:** thumbnail, amount read, matched order, status: ✅ Matched / ⚠️ Different amount / ⛔ Slip already used.
- A permanent footnote: "Check your bank app. KedaiAgent can't confirm a slip is genuine."

### 3.6 Shop settings F13, F14, F16
Items, recipes or stock, costs, pantry, capacity, reply tone, "Run setup chat again", chat-export import, and the activity log with Undo.

### 3.7 Try demo (judges) ⭐ F15
- Shop switcher at the top: **Kuih Kak Ani** · **Bundle Ayu** · **+ Set up your own (chat)**. Plus **Reset demo**.
- Desktop: **fake phone on the left** (generic chat bubbles, "Customer simulator (demo)" label, customer picker, text box, image button with a sample slip) and **dashboard on the right**, live.
- **Suggested message chips** for one-click testing: "kak nak 2 kotak seri muka sabtu ambik pagi", "eh tukar jadi 3 ye", "dah transfer rm24" (+ sample slip), "ada kuih lapis lagi tak?". For Bundle Ayu: "nak kemeja size M warna biru", "cancel yang tadi".
- Phones: two tabs, Phone / Dashboard.
- **Do not copy WhatsApp's logo, colours or exact layout.** It is a generic simulator.

## 4. Motion
A new message slides into the inbox, its label chip fades in when the AI finishes, plan numbers count up when they change, and the setup card fills field by field. Respect `prefers-reduced-motion`.

## 5. Acceptance
- Every screen works at 375 px with no sideways scrolling.
- Approving a draft takes 2 taps from home.
- In the demo, a message is labelled and the plan updated within 5 seconds of sending.
- Setup chat to a saved shop in under 5 minutes for a 5-item menu.
- WCAG AA contrast. Status never by colour alone.
