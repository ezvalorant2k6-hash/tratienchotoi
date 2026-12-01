import { NextRequest, NextResponse } from "next/server";
import { syncAllDueGoogleSheets } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const authHeader = req.headers.get("authorization");
    const querySecret = req.nextUrl.searchParams.get("secret");
    if (authHeader !== `Bearer ${secret}` && querySecret !== secret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const result = await syncAllDueGoogleSheets(0);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[GET /api/cron/sync-sheets] error:", error);
    return NextResponse.json(
      { ok: false, error: "Sheet sync failed" },
      { status: 500 }
    );
  }
}
