import { NextRequest, NextResponse } from "next/server";
import {
  appendFundAuditLog,
  deleteSubmission,
  getFundBySlug,
  getSubmissionById,
  listFundAuditLogs,
  toPublicSubmission,
  updateSubmission,
  verifyAdminToken,
} from "@/lib/storage";
import type { AiStatus } from "@/types/fund";

const VALID_STATUSES = new Set<AiStatus>([
  "verified",
  "needs_review",
  "manual_verified",
]);

function extractToken(req: NextRequest): string | null {
  return (
    req.nextUrl.searchParams.get("token") ?? req.headers.get("x-admin-token")
  );
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const token = extractToken(req);

    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu tiền này." },
        { status: 404 }
      );
    }

    if (!verifyAdminToken(fund, token)) {
      return NextResponse.json(
        { error: "Không có quyền chỉnh sửa." },
        { status: 403 }
      );
    }

    const existing = await getSubmissionById(fund.id, id);
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy lượt nộp này." },
        { status: 404 }
      );
    }

    const body = (await req.json()) as {
      ai_status?: AiStatus;
      amount_paid?: number;
      payer_name?: string;
      ai_note?: string | null;
      is_undo?: boolean;
    };

    const patch: {
      ai_status?: AiStatus;
      amount_paid?: number;
      payer_name?: string;
      ai_note?: string | null;
    } = {};

    if (body.ai_status !== undefined) {
      if (!VALID_STATUSES.has(body.ai_status)) {
        return NextResponse.json(
          { error: "Trạng thái không hợp lệ." },
          { status: 400 }
        );
      }
      patch.ai_status = body.ai_status;
      if (body.ai_status === "manual_verified" && body.ai_note === undefined) {
        patch.ai_note = "Người thu đã kiểm tra & duyệt";
      }
    }

    if (body.amount_paid !== undefined) {
      const amt = Number(body.amount_paid);
      if (!Number.isFinite(amt) || amt < 0) {
        return NextResponse.json(
          { error: "Số tiền không hợp lệ." },
          { status: 400 }
        );
      }
      patch.amount_paid = Math.round(amt);
    }

    if (body.payer_name !== undefined) {
      const cleaned = body.payer_name.trim().replace(/\s+/g, " ");
      if (!cleaned || cleaned.length > 100) {
        return NextResponse.json(
          { error: "Tên người nộp không hợp lệ." },
          { status: 400 }
        );
      }
      patch.payer_name = cleaned;
    }

    if (body.ai_note !== undefined) {
      patch.ai_note = body.ai_note;
    }

    const updated = await updateSubmission(fund.id, id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy lượt nộp này." },
        { status: 404 }
      );
    }

    if (body.is_undo) {
      await appendFundAuditLog({
        fund_id: fund.id,
        action: "undo_submission",
        target_name: updated.payer_name,
        amount: updated.amount_paid,
        detail: "Hoàn tác chỉnh sửa / duyệt bill",
      });
    } else if (
      patch.amount_paid !== undefined &&
      patch.amount_paid !== existing.amount_paid
    ) {
      await appendFundAuditLog({
        fund_id: fund.id,
        action: "edit_submission",
        target_name: updated.payer_name,
        amount: updated.amount_paid,
        detail: `Sửa số tiền từ ${existing.amount_paid.toLocaleString("vi-VN")}đ sang ${updated.amount_paid.toLocaleString("vi-VN")}đ`,
      });
    } else if (patch.ai_status === "manual_verified") {
      await appendFundAuditLog({
        fund_id: fund.id,
        action: "approve_submission",
        target_name: updated.payer_name,
        amount: updated.amount_paid,
        detail: "Duyệt thủ công ảnh bill",
      });
    }

    const auditLogs = await listFundAuditLogs(fund.id);

    return NextResponse.json({
      submission: {
        ...toPublicSubmission(updated),
        proof_url: updated.proof_image_path
          ? `/api/funds/${slug}/proof/${updated.id}?token=${encodeURIComponent(
              token!
            )}`
          : null,
        proof_expired: !updated.proof_image_path,
      },
      previousSnapshot: {
        amount_paid: existing.amount_paid,
        ai_status: existing.ai_status,
        ai_note: existing.ai_note,
      },
      auditLogs,
    });
  } catch (error) {
    console.error("[PATCH /api/funds/[slug]/submissions/[id]] error:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật lượt nộp." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const { slug, id } = await context.params;
    const token = extractToken(req);

    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu tiền này." },
        { status: 404 }
      );
    }

    if (!verifyAdminToken(fund, token)) {
      return NextResponse.json(
        { error: "Không có quyền xóa." },
        { status: 403 }
      );
    }

    const removed = await deleteSubmission(fund.id, id);
    if (!removed) {
      return NextResponse.json(
        { error: "Không tìm thấy lượt nộp để xóa." },
        { status: 404 }
      );
    }

    await appendFundAuditLog({
      fund_id: fund.id,
      action: "delete_submission",
      target_name: removed.payer_name,
      amount: removed.amount_paid,
      detail: "Xóa lượt nộp bill",
    });

    const auditLogs = await listFundAuditLogs(fund.id);

    return NextResponse.json({
      deleted: true,
      id: removed.id,
      payerName: removed.payer_name,
      auditLogs,
    });
  } catch (error) {
    console.error("[DELETE /api/funds/[slug]/submissions/[id]] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa lượt nộp." },
      { status: 500 }
    );
  }
}
