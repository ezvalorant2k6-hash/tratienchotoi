import { NextRequest, NextResponse } from "next/server";
import {
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  purgeExpiredProofsForFund,
  toPublicFund,
  toPublicSubmission,
  verifyAdminToken,
} from "@/lib/storage";
import { sortByVietnameseLastName } from "@/lib/vietnamese";
import type { AdminSubmission } from "@/types/fund";

export async function GET(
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
        { error: "Không tìm thấy đợt thu tiền này." },
        { status: 404 }
      );
    }

    if (!verifyAdminToken(fund, token)) {
      return NextResponse.json(
        { error: "Link quản trị không hợp lệ hoặc thiếu mã bảo mật." },
        { status: 403 }
      );
    }

    await purgeExpiredProofsForFund(fund);

    const [submissions, rawMembers, debtLogs, auditLogs] = await Promise.all([
      listSubmissionsByFundId(fund.id),
      fund.mode === "capital" ? listCapitalMembers(fund.id) : Promise.resolve([]),
      fund.mode === "capital" ? listCapitalDebtLogs(fund.id) : Promise.resolve([]),
      listFundAuditLogs(fund.id),
    ]);
    const sorted = sortByVietnameseLastName(submissions, (s) => s.payer_name);

    const adminSubmissions: AdminSubmission[] = sorted.map((sub) => ({
      ...toPublicSubmission(sub),
      proof_url: sub.proof_image_path
        ? `/api/funds/${slug}/proof/${sub.id}?token=${encodeURIComponent(
            token!
          )}`
        : null,
      proof_expired: !sub.proof_image_path,
    }));

    const capitalMembers =
      fund.mode === "capital"
        ? computeCapitalMemberSummaries(rawMembers, submissions)
        : undefined;

    return NextResponse.json({
      fund: toPublicFund(fund),
      submissions: adminSubmissions,
      auditLogs,
      ...(capitalMembers !== undefined ? { capitalMembers, debtLogs } : {}),
    });
  } catch (error) {
    console.error("[GET /api/funds/[slug]/admin] error:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu quản trị." },
      { status: 500 }
    );
  }
}
