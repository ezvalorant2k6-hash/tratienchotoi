import { NextRequest, NextResponse } from "next/server";
import {
  getFundBySlug,
  listSubmissionsByFundId,
  toPublicFund,
  toPublicSubmission,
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

    return NextResponse.json({
      fund: toPublicFund(fund),
      submissions: publicSubmissions,
    });
  } catch (error) {
    console.error("[GET /api/funds/[slug]] error:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu đợt thu." },
      { status: 500 }
    );
  }
}
