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
  "state.inbox_error": { ms: "Tak dapat muat mesej", en: "Couldn't load messages" },
  "state.orders_error": { ms: "Tak dapat muat tempahan", en: "Couldn't load orders" },

  // inbox: paste box
  "paste.label": { ms: "Tampal mesej WhatsApp", en: "Paste WhatsApp messages" },
  "paste.hint": { ms: "Salin chat dari WhatsApp, kemudian tampal di sini.", en: "Copy the chat from WhatsApp, then paste it here." },
  "paste.found": { ms: "mesej dijumpai", en: "messages found" },
  "paste.from_who": { ms: "Daripada siapa?", en: "From who?" },
  "paste.from_who_hint": { ms: "Ada mesej tanpa nama. Pilih pelanggan atau taip nama baru.", en: "Some messages have no name. Pick a customer or type a new name." },
  "paste.new_customer": { ms: "Pelanggan baru:", en: "New customer:" },
  "paste.reading": { ms: "Sedang baca", en: "Reading" },
  "paste.added": { ms: "mesej masuk", en: "messages in" },
  "paste.not_read": { ms: "belum dibaca AI. Ia kekal di sini untuk dicuba lagi.", en: "not read by the AI yet. They stay here for a retry." },
  "paste.paused": { ms: "disimpan, tetapi AI berhenti sekejap. Ia menunggu di Perlu semak.", en: "saved, but the AI paused. They wait in Needs a look." },
  "paste.no_credit": { ms: "disimpan, tetapi kredit AI sudah habis. Ia menunggu di Perlu semak.", en: "saved, but AI credit is used up. They wait in Needs a look." },
  "credit.hint": { ms: "Mesej baru menunggu di Perlu semak sehingga kredit ditambah.", en: "New messages wait in Needs a look until credit is topped up." },
  "paste.empty": { ms: "Tiada mesej untuk ditampal.", en: "Nothing to paste." },
  "paste.needs_sender": { ms: "Pilih daripada siapa dulu.", en: "Pick who it's from first." },
  "paste.error": { ms: "Tak dapat simpan. Cuba lagi.", en: "Couldn't save. Try again." },

  // inbox: messages
  "inbox.label_by_you": { ms: "Label anda", en: "Your label" },
  "inbox.no_label": { ms: "Belum dibaca", en: "Not read yet" },
  "inbox.change_label": { ms: "Tukar label", en: "Change label" },
  "inbox.image": { ms: "Gambar", en: "Image" },
  "inbox.messages": { ms: "mesej", en: "messages" },
  "inbox.last_24h": { ms: "24 jam lepas:", en: "Last 24 hours:" },
  "inbox.messages_from": { ms: "mesej daripada", en: "messages from" },
  "inbox.customers": { ms: "pelanggan", en: "customers" },
  "inbox.filters": { ms: "Tapis pelanggan", en: "Filter customers" },
  "inbox.show_all": { ms: "Tunjuk semua", en: "Show all" },
  "inbox.no_match": { ms: "Tiada pelanggan untuk tapisan ini.", en: "No customers for this filter." },
  "inbox.open_thread": { ms: "Buka mesej", en: "Open messages" },
  "inbox.pickup": { ms: "Ambil", en: "Pickup" },
  "inbox.no_pickup": { ms: "Tarikh ambil belum ada", en: "No pickup date yet" },
  "inbox.open_orders": { ms: "Tempahan aktif", en: "Open orders" },
  "inbox.no_orders": { ms: "Tiada tempahan aktif.", en: "No open orders." },
  "filter.orders": { ms: "Ada tempahan", en: "With orders" },
  "filter.look": { ms: "Perlu semak", en: "Need a look" },
  "filter.questions": { ms: "Belum jawab", en: "Unanswered" },
  "filter.payments": { ms: "Bayar, 24 jam", en: "Paid, 24 h" },
  "channel.paste": { ms: "Tampal", en: "Pasted" },
  "channel.screenshot": { ms: "Tangkapan skrin", en: "Screenshot" },
  "channel.export": { ms: "Eksport chat", en: "Chat export" },
  "channel.simulator": { ms: "Simulator (demo)", en: "Simulator (demo)" },
  "channel.telegram": { ms: "Telegram", en: "Telegram" },
  "state.orders_error_hint": { ms: "Semak internet, kemudian cuba lagi.", en: "Check your internet, then try again." },

  // tonight (P07)
  "tonight.error": { ms: "Tak dapat muat Malam ini", en: "Couldn't load Tonight" },
  "tonight.approve": { ms: "Tunggu kelulusan", en: "To approve" },
  "tonight.approve_empty": { ms: "Tiada draf balasan menunggu.", en: "No draft replies waiting." },
  "tonight.approve_hint": { ms: "Lulus menyalin balasan dan buka WhatsApp. Tiada apa dihantar sendiri.", en: "Approve copies the reply and opens WhatsApp. Nothing is sent on its own." },
  "reply.edit_label": { ms: "Ubah balasan", en: "Edit the reply" },
  "reply.done_edit": { ms: "Siap ubah", en: "Done editing" },
  "reply.copied": { ms: "Disalin. Tampal dalam WhatsApp dan hantar.", en: "Copied. Paste it in WhatsApp and send." },
  "reply.no_phone": { ms: "Tiada nombor telefon: balasan disalin sahaja.", en: "No phone number: the reply is only copied." },
  "reply.simulated": { ms: "Balasan muncul di telefon demo.", en: "The reply shows on the demo phone." },
  "reply.discarded": { ms: "Draf dibuang.", en: "Draft discarded." },
  "reply.gone": { ms: "Draf ini dah diurus. Muat semula.", en: "This draft was already handled. Reload." },
  "reply.empty": { ms: "Balasan kosong. Tulis sesuatu dulu.", en: "The reply is empty. Write something first." },
  "tonight.replying_to": { ms: "Balas:", en: "Replying to:" },
  "tonight.look": { ms: "Perlu semak", en: "Needs a look" },
  "tonight.look_empty": { ms: "Semua mesej dah beres.", en: "Every message is sorted." },
  "tonight.asked": { ms: "AI baca:", en: "AI read:" },
  "tonight.which_order": { ms: "Untuk tempahan yang mana?", en: "Which order is this for?" },
  "tonight.this_order": { ms: "Yang ini", en: "This one" },
  "tonight.plan_for": { ms: "Pelan untuk", en: "Plan for" },
  "plan.today": { ms: "Hari ini", en: "Today" },
  "plan.tomorrow": { ms: "Esok", en: "Tomorrow" },
  "plan.which_day": { ms: "Pelan untuk hari", en: "Plan for day" },
  "plan.buy": { ms: "Beli", en: "Buy" },
  "plan.stock": { ms: "Stok", en: "Stock" },
  "plan.restock": { ms: "Tambah stok", en: "Restock" },
  "plan.reserved": { ms: "ditempah", en: "reserved" },
  "plan.left": { ms: "baki", en: "left" },
  "plan.empty": { ms: "Tiada tempahan untuk diambil pada hari itu.", en: "No pickups on that day." },
  "plan.buy_empty": { ms: "Bahan dalam pantri dah cukup.", en: "The pantry has enough." },
  "plan.no_pickup": { ms: "tempahan tiada tarikh ambil dan tak dikira.", en: "orders have no pickup date and are left out." },
  "reason.ambiguous_order": { ms: "Ada lebih dari satu tempahan. Pilih yang betul.", en: "More than one order fits. Pick the right one." },
  "reason.no_open_order": { ms: "Tiada tempahan aktif untuk diubah.", en: "No open order to change." },
  "reason.unknown_item": { ms: "Barang ini tiada dalam menu.", en: "This item isn't on the menu." },
  "reason.not_enough_stock": { ms: "Stok tak cukup.", en: "Not enough stock." },
  "reason.low_confidence": { ms: "AI kurang pasti.", en: "The AI wasn't sure." },
  "reason.no_items": { ms: "Tiada barang dalam tempahan.", en: "No items in the order." },
  "reason.no_pickup": { ms: "Tarikh ambil belum ada.", en: "No pickup date yet." },
  "reason.complaint": { ms: "Aduan pelanggan.", en: "A customer complaint." },
  "reason.ungrounded_draft": { ms: "Draf sebut harga atau tarikh yang tiada dalam menu. Semak dulu.", en: "The draft quoted a price or date that isn't on your menu. Check it first." },
  "reason.target_closed": { ms: "Tempahan ini sudah ditutup. Pilih tempahan lain.", en: "That order was closed. Pick another one." },
  "reason.ai_paused": { ms: "AI berhenti sekejap. Ia akan cuba lagi.", en: "The AI paused. It will try again." },
  "reason.no_credit": { ms: "Kredit AI sudah habis. Mesej masih disimpan.", en: "AI credit used up. Messages are still saved." },
  "reason.rate_limit": { ms: "AI sibuk sekarang. Cuba lagi sekejap.", en: "The AI is busy right now. Try again in a moment." },
  "reason.timeout": { ms: "AI ambil masa terlalu lama. Cuba lagi.", en: "The AI took too long. Try again." },
  "reason.unknown": { ms: "AI tak dapat urus mesej ini.", en: "The AI couldn't handle this message." },

  // orders (P07)
  "orders.live": { ms: "Akan diambil", en: "Coming up" },
  "orders.closed": { ms: "Baru selesai", en: "Recently closed" },
  "orders.changed": { ms: "Diubah", en: "Changed" },
  "orders.mark_done": { ms: "Dah ambil", en: "Collected" },
  "orders.cancel": { ms: "Batal", en: "Cancel" },
  "orders.cancel_confirm": { ms: "Ya, batal", en: "Yes, cancel" },
  "fix.needs_look": { ms: "Masih perlu semak. Buka mesej untuk lihat sebabnya.", en: "Still needs a look. Open the messages to see why." },
  "fix.refused": { ms: "Tempahan ini dah berubah. Muat semula.", en: "This order has changed. Reload." },
  "fix.failed": { ms: "Tak jadi. Cuba lagi.", en: "That didn't work. Try again." },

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
