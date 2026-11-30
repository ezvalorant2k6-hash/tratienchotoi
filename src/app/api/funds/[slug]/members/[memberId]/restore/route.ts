import { NextRequest, NextResponse } from "next/server";
import {
  appendFundAuditLog,
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  restoreCapitalMember,
  verifyAdminToken,
} from "@/lib/storage";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string; memberId: string }> }
) {
  try {
    const { slug, memberId } = await context.params;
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
        { error: "Không có quyền khôi phục." },
        { status: 403 }
      );
    }

    const restored = await restoreCapitalMember(fund.id, memberId);
    if (!restored) {
      return NextResponse.json(
        { error: "Không tìm thấy người cần khôi phục." },
        { status: 404 }
      );
    }

    await appendFundAuditLog({
      fund_id: fund.id,
      action: "restore_member",
      target_name: restored.name,
      amount: restored.total_debt > 0 ? restored.total_debt : null,
      detail: "Hoàn tác thao tác xóa người",
    });

    const [members, submissions, debtLogs, auditLogs] = await Promise.all([
      listCapitalMembers(fund.id),
      listSubmissionsByFundId(fund.id),
      listCapitalDebtLogs(fund.id),
      listFundAuditLogs(fund.id),
    ]);

    return NextResponse.json({
      restored: true,
      member: restored,
      capitalMembers: computeCapitalMemberSummaries(members, submissions),
      debtLogs,
      auditLogs,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể khôi phục lúc này.";
    console.error(
      "[POST /api/funds/[slug]/members/[memberId]/restore] error:",
      error
    );
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
