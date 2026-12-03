// pnpm eval:mine — prints the last 20 seller-relabelled messages as draft eval cases (scripts/eval.ts shape), to copy
// into docs/spec/drill-scenarios.md by hand. Prints only, writes nothing. Demo shops only: real seller messages stay out of the repo.
import postgres from "postgres";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Add it to .env.local, then run `pnpm eval:mine` again.");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { prepare: false });
// demo copies (clone_demo_shop) get new ids, so map by type to the eval's seed shops K / B
const rows = await sql<{ business_type: string; text: string; ai: string | null; seller: string }[]>`
  select s.business_type, m.text, m.ai_json->'ai'->>'label' as ai, m.label as seller
  from messages m join shops s on s.id = m.shop_id and s.is_demo
  join lateral (select max(a.created_at) as last_at from activity_log a
                where a.entity_id = m.id and a.kind = 'label_changed' and a.actor = 'seller') r on r.last_at is not null
  where m.direction = 'in' and m.text is not null and m.label_by = 'seller'
  order by r.last_at desc limit 20`;
await sql.end();

if (rows.length === 0) console.log("// no relabelled demo-shop messages yet");
rows.forEach((r, i) => {
  const shop = r.business_type === "sell_from_stock" ? "B" : "K";
  const id = `R${String(i + 1).padStart(2, "0")}`;
  console.log(`  { id: "${id}", shop: ${shop}, cat: "correctness", text: ${JSON.stringify(r.text)}, expect: [label("${r.seller}")] }, // AI said ${r.ai ?? "?"}`);
});
