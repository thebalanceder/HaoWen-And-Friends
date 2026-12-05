import { expect, test, type Page } from "@playwright/test";

// P22 freeze gate: Try demo → paste sample chats → Tonight fills → approve a draft.
// Real ILMU calls on the live site, so each run costs a little credit.

const SALES = /^(Jualan|Sales)$/;
const TO_MAKE = /^(Untuk dibuat|To make)$/;

const rm = (s: string) => Number(s.replace(/[^\d.]/g, ""));

async function stat(page: Page, label: RegExp) {
  return rm(await page.getByText(label).locator("xpath=following-sibling::p[1]").innerText());
}

// Below lg the demo shows one side at a time behind a Customer/Seller toggle; on desktop both are always shown.
async function show(page: Page, side: RegExp) {
  const toggle = page.getByRole("group", { name: /pandangan|view/i }).getByRole("button", { name: side });
  if (await toggle.isVisible()) await toggle.click();
}

test("try demo → paste → Tonight fills → approve a draft", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/");
  await page.getByRole("link", { name: /cuba demo|try demo/i }).first().click();
  await expect(page).toHaveURL(/\/demo/);

  const seller = page.getByRole("region", { name: /penjual|seller/i });
  await show(page, /penjual|seller/i);

  // Seed loaded: Tonight shows figures.
  await expect(seller.getByText(SALES)).toBeVisible({ timeout: 30_000 });
  const salesBefore = await stat(page, SALES);
  const makeBefore = await stat(page, TO_MAKE);

  // Paste the sample chats; Tonight fills once the AI has read the orders.
  await seller.getByRole("button", { name: /tampal contoh chat|paste sample chat/i }).click();
  await expect.poll(() => stat(page, SALES), { timeout: 90_000 }).toBeGreaterThan(salesBefore);
  expect(await stat(page, TO_MAKE)).toBeGreaterThan(makeBefore);

  // Drafts come from a customer message on the demo phone.
  await show(page, /pelanggan|customer/i);
  await page.locator("#phone-input").fill("Kak nak 2 kotak kuih lapis untuk esok petang ye");
  await page.getByRole("button", { name: /^(hantar|send)$/i }).click();

  // Approve the draft reply.
  await show(page, /penjual|seller/i);
  const approve = seller.getByRole("button", { name: /lulus & hantar|approve & send/i }).first();
  await expect(approve).toBeVisible({ timeout: 90_000 });
  await approve.click();
  await expect(seller.getByRole("status").filter({ hasText: /dilulus|approved/i }).first()).toBeVisible();

  expect(errors).toEqual([]);
});
