"use server";
// Inbox server actions. The client's split preview is only a preview: the paste is re-split and validated here.
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { serverDb } from "@/lib/serverDb";
import type { Label } from "@/lib/schemas";
import { ingest, relabel, toNormalized } from "./inbox";
import { currentShopId } from "./shop";

export type PasteResult =
  | { ok: true; added: number; failed: number; paused: number; noCredit: number }
  | { ok: false; error: "empty" | "needs_sender" | "save_failed" };

export async function pasteMessages(text: string, fromWho?: string): Promise<PasteResult> {
  const n = toNormalized(String(text ?? ""), fromWho ? String(fromWho) : undefined, new Date());
  if (!n.ok) return n;
  try {
    const { ok, failed, paused, noCredit } = await ingest(serverDb(), await currentShopId(), n.messages);
    revalidatePath("/inbox");
    return { ok: true, added: ok, failed, paused, noCredit };
  } catch (e) {
    unstable_rethrow(e); // signed out: let the redirect to /login through
    console.error("inbox: paste failed", e);
    return { ok: false, error: "save_failed" };
  }
}

export async function relabelMessage(messageId: string, label: Label): Promise<boolean> {
  try {
    const done = await relabel(serverDb(), await currentShopId(), String(messageId), label);
    if (done) revalidatePath("/inbox");
    return done;
  } catch (e) {
    unstable_rethrow(e); // signed out: let the redirect to /login through
    console.error("inbox: relabel failed", e);
    return false;
  }
}
