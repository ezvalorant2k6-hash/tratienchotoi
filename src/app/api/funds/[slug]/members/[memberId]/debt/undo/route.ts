import { NextRequest, NextResponse } from "next/server";
import {
  appendFundAuditLog,
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  undoCapitalDebtLog,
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
        { error: "Không có quyền hoàn tác công nợ." },
        { status: 403 }
      );
    }

    const body = (await req.json()) as { logId?: string };
    const logId = String(body.logId ?? "").trim();
    if (!logId) {
      return NextResponse.json(
        { error: "Thiếu mã đợt nợ cần hoàn tác." },
        { status: 400 }
      );
    }

    const result = await undoCapitalDebtLog(fund.id, memberId, logId);
    if (!result) {
      return NextResponse.json(
        { error: "Đợt nợ này đã được hoàn tác trước đó hoặc không tồn tại." },
        { status: 404 }
      );
    }

    await appendFundAuditLog({
      fund_id: fund.id,
      action: "undo_debt",
      target_name: result.member.name,
      amount: -result.undoneLog.delta_amount,
      detail: result.undoneLog.note
        ? `Hoàn tác: ${result.undoneLog.note}`
        : "Hoàn tác điều chỉnh công nợ",
    });

    const [members, submissions, debtLogs, auditLogs] = await Promise.all([
      listCapitalMembers(fund.id),
      listSubmissionsByFundId(fund.id),
      listCapitalDebtLogs(fund.id),
      listFundAuditLogs(fund.id),
    ]);

    return NextResponse.json({
      member: result.member,
      undoneLog: result.undoneLog,
      capitalMembers: computeCapitalMemberSummaries(members, submissions),
      debtLogs,
      auditLogs,
    });
  } catch (error) {
    console.error(
      "[POST /api/funds/[slug]/members/[memberId]/debt/undo] error:",
      error
    );
    return NextResponse.json(
      { error: "Không thể hoàn tác công nợ lúc này." },
      { status: 500 }
    );
  }
}
