import { NextRequest, NextResponse } from "next/server";
import {
  appendFundAuditLog,
  getFundBySlug,
  listFundAuditLogs,
  updateFundQuickAmountSlots,
  verifyAdminToken,
} from "@/lib/storage";

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const token =
      req.nextUrl.searchParams.get("token") ??
      req.headers.get("x-admin-token");

    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu này." },
        { status: 404 }
      );
    }

    if (!verifyAdminToken(fund, token)) {
      return NextResponse.json(
        { error: "Không có quyền cập nhật mốc tiền." },
        { status: 403 }
      );
    }

    const body = (await req.json()) as { slots?: number[] };
    const rawSlots = Array.isArray(body.slots) ? body.slots : [];
    const saved = await updateFundQuickAmountSlots(fund.id, rawSlots);

    await appendFundAuditLog({
      fund_id: fund.id,
      action: "update_slots",
      detail:
        saved.length > 0
          ? `Lưu ${saved.length} mốc tiền nhanh`
          : "Xóa toàn bộ mốc tiền nhanh",
    });

    const auditLogs = await listFundAuditLogs(fund.id);
    return NextResponse.json({
      quick_amount_slots: saved,
      auditLogs,
    });
  } catch (error) {
    console.error("[PUT /api/funds/[slug]/slots] error:", error);
    return NextResponse.json(
      { error: "Không thể lưu mốc tiền lúc này." },
      { status: 500 }
    );
  }
}
