// Every label the seller sees, in BM (default) and English. Customer messages are never translated.

export type Lang = "ms" | "en";

const dict = {
  // tabs
  "tab.tonight": { ms: "Malam ini", en: "Tonight" },
  "tab.inbox": { ms: "Peti masuk", en: "Inbox" },
  "tab.orders": { ms: "Tempahan", en: "Orders" },
  "tab.shop": { ms: "Kedai", en: "Shop" },
  "tab.main": { ms: "Utama", en: "Main" },

  // actions
  "action.approve": { ms: "Lulus", en: "Approve" },
  "action.edit": { ms: "Ubah", en: "Edit" },
  "action.discard": { ms: "Buang", en: "Discard" },
  "action.save": { ms: "Simpan", en: "Save" },
  "action.cancel": { ms: "Batal", en: "Cancel" },
  "action.undo": { ms: "Undo", en: "Undo" },
  "action.apply": { ms: "Guna", en: "Apply" },
  "action.retry": { ms: "Cuba lagi", en: "Try again" },
  "action.share": { ms: "Kongsi senarai", en: "Share list" },
  "action.paste": { ms: "Tampal mesej", en: "Paste messages" },
  "action.saving": { ms: "Sedang simpan", en: "Saving" },
  "action.loading": { ms: "Sedang muat", en: "Loading" },

  // order status
  "order.open": { ms: "Aktif", en: "Open" },
  "order.over_capacity": { ms: "Lebih had", en: "Over capacity" },
  "order.done": { ms: "Dah ambil", en: "Collected" },
  "order.cancelled": { ms: "Dibatal", en: "Cancelled" },

  // pay status
  "pay.unpaid": { ms: "Belum bayar", en: "Unpaid" },
  "pay.paid": { ms: "Dah bayar", en: "Paid" },
  "pay.check": { ms: "Semak", en: "Check" },

  // message status
  "message.new": { ms: "Baru", en: "New" },
  "message.processed": { ms: "Diproses", en: "Processed" },
  "message.needs_review": { ms: "Perlu semak", en: "Needs a look" },
  "message.ai_paused": { ms: "AI berhenti", en: "AI paused" },
  "message.queued": { ms: "Dalam giliran", en: "Queued" },
  "message.draft": { ms: "Tunggu anda", en: "Waiting on you" },
  "message.sent": { ms: "Dihantar", en: "Sent" },
  "message.discarded": { ms: "Dibuang", en: "Discarded" },
  "message.failed": { ms: "Gagal", en: "Failed" },

  // message labels
  "label.order": { ms: "Tempahan", en: "Order" },
  "label.change": { ms: "Ubah", en: "Change" },
  "label.cancel": { ms: "Batal", en: "Cancel" },
  "label.payment": { ms: "Bayaran", en: "Payment" },
  "label.question": { ms: "Soalan", en: "Question" },
  "label.complaint": { ms: "Aduan", en: "Complaint" },
  "label.other": { ms: "Lain", en: "Other" },

  // shared words
  "word.total": { ms: "Jumlah", en: "Total" },
  "word.profit": { ms: "Untung", en: "Profit" },
  "word.revenue": { ms: "Jualan", en: "Revenue" },
  "word.cost": { ms: "Kos", en: "Cost" },
  "word.from": { ms: "dari", en: "from" },
  "word.to": { ms: "kepada", en: "to" },
  "word.language": { ms: "Bahasa", en: "Language" },
  "word.simulator": { ms: "Simulator (demo)", en: "Simulator (demo)" },
  "word.price_from_shop": { ms: "Harga dari tetapan Kedai", en: "Price from Shop settings" },

  // summary + plan
  "summary.orders": { ms: "Tempahan", en: "Orders" },
  "summary.money_in": { ms: "Wang masuk", en: "Money in" },
  "summary.owed": { ms: "Belum bayar", en: "Owed" },
  "summary.unanswered": { ms: "Soalan belum jawab", en: "Unanswered questions" },
  "plan.make": { ms: "Masak", en: "Make" },

  // loading, empty, error
  "state.inbox_empty": { ms: "Belum ada mesej", en: "No messages yet" },
  "state.inbox_empty_hint": { ms: "Tampal mesej pelanggan untuk mula.", en: "Paste customer messages to start." },
  "state.orders_error": { ms: "Tak dapat muat tempahan", en: "Couldn't load orders" },
  "state.orders_error_hint": { ms: "Semak internet, kemudian cuba lagi.", en: "Check your internet, then try again." },

  // /kit page (U0 design kit)
  "kit.title": { ms: "Kit UI", en: "UI kit" },
  "kit.sample": { ms: "Data contoh, bukan data sebenar.", en: "Sample data, not real data." },
  "kit.draft": { ms: "Draf balasan", en: "Draft reply" },
  "kit.draft_note": { ms: "Tiada apa dihantar tanpa tekan anda.", en: "Nothing is sent without your tap." },
  "kit.buttons": { ms: "Butang", en: "Buttons" },
  "kit.status": { ms: "Status", en: "Status" },
  "kit.status_note": { ms: "Setiap status ada ikon dan perkataan.", en: "Every status has an icon and a word." },
  "kit.labels": { ms: "Label mesej", en: "Message labels" },
  "kit.change": { ms: "Sebelum dan selepas", en: "Before and after" },
  "kit.orders": { ms: "Kad tempahan", en: "Order cards" },
  "kit.summary": { ms: "Ringkasan dan untung", en: "Summary and profit" },
  "kit.states": { ms: "Sedang muat, kosong, ralat", en: "Loading, empty, error" },
  "kit.full": { ms: "Sabtu dah penuh untuk seri muka (60/60)", en: "Saturday is full for seri muka (60/60)" },
  "kit.pickup_sat_am": { ms: "Ambil Sabtu, pagi", en: "Pickup Saturday, morning" },
  "kit.pickup_sat_pm": { ms: "Ambil Sabtu, petang", en: "Pickup Saturday, afternoon" },
} as const satisfies Record<string, Record<Lang, string>>;

export type StringKey = keyof typeof dict;

export function t(lang: Lang, key: StringKey): string {
  return dict[key][lang];
}

export const stringKeys = Object.keys(dict) as StringKey[];
