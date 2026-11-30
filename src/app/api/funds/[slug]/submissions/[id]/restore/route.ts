import { NextRequest, NextResponse } from "next/server";
import {
  appendFundAuditLog,
  getFundBySlug,
  listFundAuditLogs,
  restoreSubmission,
  toPublicSubmission,
  verifyAdminToken,
} from "@/lib/storage";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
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
        { error: "Không có quyền khôi phục." },
        { status: 403 }
      );
    }

    const restored = await restoreSubmission(fund.id, id);
    if (!restored) {
      return NextResponse.json(
        { error: "Không tìm thấy lượt nộp cần khôi phục." },
        { status: 404 }
      );
    }

    await appendFundAuditLog({
      fund_id: fund.id,
      action: "restore_submission",
      target_name: restored.payer_name,
      amount: restored.amount_paid,
      detail: "Hoàn tác thao tác xóa lượt nộp",
    });

    const auditLogs = await listFundAuditLogs(fund.id);

    return NextResponse.json({
      restored: true,
      submission: {
        ...toPublicSubmission(restored),
        proof_url: restored.proof_image_path
          ? `/api/funds/${slug}/proof/${restored.id}?token=${encodeURIComponent(
              token!
            )}`
          : null,
        proof_expired: !restored.proof_image_path,
      },
      auditLogs,
    });
  } catch (error) {
    console.error(
      "[POST /api/funds/[slug]/submissions/[id]/restore] error:",
      error
    );
    return NextResponse.json(
      { error: "Không thể khôi phục lượt nộp." },
      { status: 500 }
    );
  }
}
