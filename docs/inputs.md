# Inputs: how customer messages reach `processMessage`

Every input becomes a `NormalizedMessage` (`src/lib/schemas.ts`: sender, text or image, sent_at, channel) and goes
through `processMessage` (`src/lib/process.ts`). That one call saves it, asks ILMU, and writes the order or a draft reply.

## WhatsApp paste and chat export

- **Seller:** Inbox → Paste. Copy messages from WhatsApp and paste them. Lines with a `[1/12, 9:01 pm] Name:` header keep
  their sender and time. Lines without one ask "From who?".
- **Flow:** `splitPaste` (`src/lib/paste.ts`) → `toNormalized` (channel `paste`) → `ingest` (`inbox/inbox.ts`) →
  `processMessage`. Each customer's lines run in order. Different customers run side by side.
- **Chat export (.txt):** `parseChatExport` (`src/lib/chatExport.ts`) reads Android and iPhone exports (channel `export`). It keeps
  only messages newer than the last import (`chat_imports.last_message_at`), so importing again adds nothing.

## Telegram bot

- **Seller:** connects the shop's bot once. Customers message the bot as usual.
- **Flow:** Telegram calls `POST /api/telegram/webhook` → `handleTelegramUpdate` (`src/lib/channels/telegram.ts`) turns
  the update into a message (channel `telegram`, sender = chat id, photos as images) → `processMessage`. Drafts the seller
  approves go back through `approveReply` (`src/lib/channels/telegram.ts`), called by the Approve button's server action.

## Google Form CSV

- **Seller:** in the Google Form's responses sheet, choose File → Download → CSV. Then Inbox → Paste → **Upload CSV (Google Form)**.
  Rows already imported are skipped, so the seller can upload the whole sheet again each evening.
- **Columns:** matched by header, in BM or English and ignoring case. Timestamp/Cap masa is the sent time. Name/Nama is the
  sender, or Phone/No. telefon if there is no name. Order/Pesanan and payment columns are used as written. Pickup/Tarikh ambil
  becomes "ambil …". Any other question is added as "Question: answer". Email is dropped. Each row becomes one line, for
  example `Seri muka 2 kotak, COD, ambil 6/12`.
- **Flow:** `POST /api/import/csv` `{csv}` (signed-in seller) → `parseCsv` + `formRowsToMessages` (`src/lib/formCsv.ts`,
  channel `form`) → `unseen` (drops rows already stored with the same sender, text and time) → `ingest` → `processMessage`.
- **Demo:** `POST /api/demo/csv` `{shopId, csv}` does the same for a Try-demo shop. It does not skip rows already imported.
  It returns `{results}` like `/api/demo/paste`. `SAMPLE_FORM_CSV` in `src/lib/demo.ts` has a sample sheet for each seed shop.
