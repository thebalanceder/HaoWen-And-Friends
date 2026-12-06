// POST /api/setup/chat — one setup-by-chat turn (text and/or price-list photo). Writes nothing to DB.
import { NextResponse } from "next/server";
import { z } from "zod";
import { AiPaused } from "@/lib/ilmu";
import { emptyDraft, runSetupTurn, SetupDraft, SetupStep, TranscriptEntry } from "@/lib/setup";

const Body = z.object({
  message: z.string().max(4000).default(""),
  image: z
    .string()
    .max(7_000_000)
    .refine((v) => v.startsWith("data:image/") || v.startsWith("https://"), "image must be a data:image/ or https:// URL")
    .optional(),
  draft: SetupDraft.optional(),
  transcript: z.array(TranscriptEntry).max(40).default([]),
  asked: z.array(SetupStep).max(6).default([]),
});

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid setup message" }, { status: 400 });
  }
  const { message, image, draft, transcript, asked } = parsed.data;
  if (!message.trim() && !image) {
    return NextResponse.json({ error: "Send a message or a price-list photo" }, { status: 400 });
  }

  try {
    const out = await runSetupTurn({
      message: message.trim(),
      image,
      draft: draft ?? emptyDraft("ms"),
      transcript,
      asked,
    });
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof AiPaused) {
      if (e.reason === "no_credit") {
        return NextResponse.json(
          {
            code: "no_credit",
            reason: "no_credit",
            error: "AI credit used up. You can still edit your shop card directly and tap Save.",
          },
          { status: 402 },
        );
      }
      return NextResponse.json(
        {
          code: "ai_paused",
          reason: e.reason,
          error: "AI is temporarily paused. You can still edit your shop card directly and tap Save.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: "Could not process setup message" }, { status: 500 });
  }
}
