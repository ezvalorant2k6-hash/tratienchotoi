import { NextRequest, NextResponse } from "next/server";
import {
  computeCapitalMemberSummaries,
  deleteFund,
  getFundBySlug,
  listCapitalMembers,
  listSubmissionsByFundId,
  toPublicCapitalMember,
  toPublicFund,
  toPublicSubmission,
  verifyAdminToken,
} from "@/lib/storage";
import { sortByVietnameseLastName } from "@/lib/vietnamese";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu tiền này." },
        { status: 404 }
      );
    }

    const submissions = await listSubmissionsByFundId(fund.id);
    const publicSubmissions = sortByVietnameseLastName(
      submissions.map(toPublicSubmission),
      (s) => s.payer_name
    );

    const capitalMembers =
      fund.mode === "capital"
        ? computeCapitalMemberSummaries(
            await listCapitalMembers(fund.id),
            submissions
          ).map(toPublicCapitalMember)
        : undefined;

    return NextResponse.json({
      fund: toPublicFund(fund),
      submissions: publicSubmissions,
      ...(capitalMembers !== undefined ? { capitalMembers } : {}),
    });
  } catch (error) {
    console.error("[GET /api/funds/[slug]] error:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu đợt thu." },
      { status: 500 }
    );
  }
}

export async function DELETE(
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
        { error: "Không có quyền xóa đợt thu này." },
        { status: 403 }
      );
    }

    const deleted = await deleteFund(fund);
    if (!deleted) {
      return NextResponse.json(
        { error: "Không thể xóa đợt thu lúc này." },
        { status: 500 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[DELETE /api/funds/[slug]] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa đợt thu lúc này." },
      { status: 500 }
    );
  }
}
