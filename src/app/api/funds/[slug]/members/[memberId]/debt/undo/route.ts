import { NextRequest, NextResponse } from "next/server";
import {
  appendFundAuditLogsBatch,
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  undoCapitalDebtLog,
  undoCapitalDebtLogsBulk,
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

    const body = (await req.json()) as { logId?: string; logIds?: string[] };
    const logIds = Array.isArray(body.logIds)
      ? body.logIds.map((id) => String(id).trim()).filter(Boolean)
      : body.logId
        ? [String(body.logId).trim()].filter(Boolean)
        : [];

    if (logIds.length === 0) {
      return NextResponse.json(
        { error: "Thiếu mã đợt nợ cần hoàn tác." },
        { status: 400 }
      );
    }

    let memberName: string;
    let undoneLogsList;
    let memberObj;

    if (logIds.length === 1) {
      const result = await undoCapitalDebtLog(fund.id, memberId, logIds[0]);
      if (!result) {
        return NextResponse.json(
          { error: "Đợt nợ này đã được hoàn tác trước đó hoặc không tồn tại." },
          { status: 404 }
        );
      }
      memberObj = result.member;
      memberName = result.member.name;
      undoneLogsList = [result.undoneLog];
    } else {
      const result = await undoCapitalDebtLogsBulk(fund.id, memberId, logIds);
      if (!result) {
        return NextResponse.json(
          { error: "Không tìm thấy các đợt nợ cần hoàn tác." },
          { status: 404 }
        );
      }
      memberObj = result.member;
      memberName = result.member.name;
      undoneLogsList = result.undoneLogs;
    }

    await appendFundAuditLogsBatch(
      undoneLogsList.map((undoneLog) => ({
        fund_id: fund.id,
        action: "undo_debt",
        target_name: memberName,
        amount: -undoneLog.delta_amount,
        detail: undoneLog.note
          ? `Hoàn tác: ${undoneLog.note}`
          : "Hoàn tác điều chỉnh công nợ",
      }))
    );

    const [members, submissions, debtLogs, auditLogs] = await Promise.all([
      listCapitalMembers(fund.id),
      listSubmissionsByFundId(fund.id),
      listCapitalDebtLogs(fund.id),
      listFundAuditLogs(fund.id),
    ]);

    return NextResponse.json({
      member: memberObj,
      undoneLog: undoneLogsList[0],
      undoneCount: undoneLogsList.length,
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
