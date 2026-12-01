import { NextRequest, NextResponse } from "next/server";
import {
  appendFundAuditLog,
  computeCapitalMemberSummaries,
  deleteCapitalMember,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  updateCapitalMemberEmail,
  verifyAdminToken,
} from "@/lib/storage";

export async function PATCH(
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
        { error: "Không có quyền sửa thông tin." },
        { status: 403 }
      );
    }

    const body = (await req.json()) as { email?: string | null };
    const rawEmail = typeof body.email === "string" ? body.email.trim() : "";
    if (
      rawEmail &&
      !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(rawEmail)
    ) {
      return NextResponse.json(
        { error: "Địa chỉ Gmail/email không đúng định dạng." },
        { status: 400 }
      );
    }

    const updated = await updateCapitalMemberEmail(
      fund.id,
      memberId,
      rawEmail || null
    );
    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy người này." },
        { status: 404 }
      );
    }

    await appendFundAuditLog({
      fund_id: fund.id,
      action: "update_member_email",
      target_name: updated.name,
      detail: updated.email
        ? `Cập nhật Gmail: ${updated.email}`
        : "Xóa Gmail liên hệ",
    });

    const [members, submissions, auditLogs] = await Promise.all([
      listCapitalMembers(fund.id),
      listSubmissionsByFundId(fund.id),
      listFundAuditLogs(fund.id),
    ]);

    return NextResponse.json({
      member: updated,
      capitalMembers: computeCapitalMemberSummaries(members, submissions),
      auditLogs,
    });
  } catch (error) {
    console.error("[PATCH /api/funds/[slug]/members/[memberId]] error:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật Gmail lúc này." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string; memberId: string }> }
) {
  try {
    const { slug, memberId } = await context.params;
    const token =
      req.nextUrl.searchParams.get("token") ??
      req.headers.get("x-admin-token");
    const isUndo = req.nextUrl.searchParams.get("undo") === "1";

    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu này." },
        { status: 404 }
      );
    }

    if (!verifyAdminToken(fund, token)) {
      return NextResponse.json(
        { error: "Không có quyền xóa người này." },
        { status: 403 }
      );
    }

    const removed = await deleteCapitalMember(fund.id, memberId);
    if (!removed) {
      return NextResponse.json(
        { error: "Không tìm thấy người này." },
        { status: 404 }
      );
    }

    await appendFundAuditLog({
      fund_id: fund.id,
      action: "delete_member",
      target_name: removed.name,
      amount: removed.total_debt > 0 ? removed.total_debt : null,
      detail: isUndo ? "Hoàn tác thao tác thêm người" : "Xóa khỏi danh sách thu hồi vốn",
    });

    const [members, submissions, debtLogs, auditLogs] = await Promise.all([
      listCapitalMembers(fund.id),
      listSubmissionsByFundId(fund.id),
      listCapitalDebtLogs(fund.id),
      listFundAuditLogs(fund.id),
    ]);

    return NextResponse.json({
      deleted: true,
      memberId: removed.id,
      memberName: removed.name,
      capitalMembers: computeCapitalMemberSummaries(members, submissions),
      debtLogs,
      auditLogs,
    });
  } catch (error) {
    console.error("[DELETE /api/funds/[slug]/members/[memberId]] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa người này lúc này." },
      { status: 500 }
    );
  }
}
