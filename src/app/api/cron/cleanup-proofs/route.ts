import { NextRequest, NextResponse } from "next/server";
import { purgeAllExpiredProofs } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const result = await purgeAllExpiredProofs();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[GET /api/cron/cleanup-proofs] error:", error);
    return NextResponse.json(
      { ok: false, error: "Cleanup failed" },
      { status: 500 }
    );
  }
}
