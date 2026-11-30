import { NextRequest, NextResponse } from "next/server";
import {
  adjustCapitalMemberDebt,
  appendFundAuditLog,
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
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
        { error: "Không có quyền cập nhật công nợ." },
        { status: 403 }
      );
    }

    if (fund.mode !== "capital") {
      return NextResponse.json(
        { error: "Chế độ này không hỗ trợ cộng công nợ." },
        { status: 400 }
      );
    }

    const body = (await req.json()) as {
      deltaAmount?: number;
      note?: string;
    };

    const deltaRaw = Number(body.deltaAmount);
    if (!Number.isFinite(deltaRaw) || Math.round(deltaRaw) === 0) {
      return NextResponse.json(
        { error: "Số tiền điều chỉnh phải khác 0." },
        { status: 400 }
      );
    }

    const deltaAmount = Math.round(deltaRaw);
    if (Math.abs(deltaAmount) > 1_000_000_000) {
      return NextResponse.json(
        { error: "Số tiền vượt quá giới hạn cho phép." },
        { status: 400 }
      );
    }

    const result = await adjustCapitalMemberDebt(
      fund.id,
      memberId,
      deltaAmount,
      body.note
    );
    if (!result) {
      return NextResponse.json(
        { error: "Không tìm thấy người này." },
        { status: 404 }
      );
    }

    await appendFundAuditLog({
      fund_id: fund.id,
      action: "adjust_debt",
      target_name: result.member.name,
      amount: result.log.delta_amount,
      detail: result.log.note ?? (result.log.delta_amount > 0 ? "Ghi nợ mới" : "Giảm nợ"),
    });

    const [members, submissions, debtLogs, auditLogs] = await Promise.all([
      listCapitalMembers(fund.id),
      listSubmissionsByFundId(fund.id),
      listCapitalDebtLogs(fund.id),
      listFundAuditLogs(fund.id),
    ]);

    return NextResponse.json({
      member: result.member,
      log: result.log,
      capitalMembers: computeCapitalMemberSummaries(members, submissions),
      debtLogs,
      auditLogs,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Không thể cập nhật số nợ lúc này.";
    console.error("[POST /api/funds/[slug]/members/[memberId]/debt] error:", error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
