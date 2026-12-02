// Until P13 login lands, the seller app reads and writes the seed shop. P13 swaps this for the session's shop.
export const DEV_SHOP_ID = "a0000000-0000-4000-8000-000000000001"; // Kuih Kak Ani (supabase/seed.sql)

/** DEV_SHOP_ID (e.g. in .env.development.local) points a local run at a throwaway clone instead of the seed shop. */
export async function currentShopId(): Promise<string> {
  return process.env.DEV_SHOP_ID || DEV_SHOP_ID;
}
