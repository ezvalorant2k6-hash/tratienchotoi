import { NextRequest, NextResponse } from "next/server";
import { getEmailFromAuthHeader } from "@/lib/auth";
import {
  addFundAdmin,
  appendFundAuditLog,
  getFundAdminRole,
  getFundBySlug,
  listFundAdmins,
  verifyAdminToken,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Liên kết đợt thu với tài khoản đang đăng nhập (cần link quản trị hợp lệ).
 * Người đầu tiên liên kết trở thành chủ sở hữu, những người sau là quản trị viên.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const token =
      req.nextUrl.searchParams.get("token") ??
      req.headers.get("x-admin-token");

    const email = await getEmailFromAuthHeader(req.headers.get("authorization"));
    if (!email) {
      return NextResponse.json(
        { error: "Bạn chưa đăng nhập." },
        { status: 401 }
      );
    }

    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu này." },
        { status: 404 }
      );
    }

    if (!verifyAdminToken(fund, token)) {
      return NextResponse.json(
        { error: "Link quản trị không hợp lệ." },
        { status: 403 }
      );
    }

    const existingRole = await getFundAdminRole(fund.id, email);
    if (!existingRole) {
      const admins = await listFundAdmins(fund.id);
      const hasOwner = admins.some((a) => a.role === "owner");
      await addFundAdmin(fund.id, email, hasOwner ? "admin" : "owner", email);
      await appendFundAuditLog({
        fund_id: fund.id,
        action: "add_admin",
        target_name: email,
        detail: hasOwner
          ? "Liên kết tài khoản với đợt thu (quản trị viên)"
          : "Liên kết tài khoản làm chủ sở hữu đợt thu",
      });
    }

    const admins = await listFundAdmins(fund.id);
    return NextResponse.json({
      admins,
      myRole: admins.find((a) => a.email === email)?.role ?? "admin",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể liên kết tài khoản.";
    console.error("[POST /api/funds/[slug]/claim] error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
