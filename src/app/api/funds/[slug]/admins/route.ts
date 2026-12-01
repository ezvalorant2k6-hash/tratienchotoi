import { NextRequest, NextResponse } from "next/server";
import { getEmailFromAuthHeader, isValidEmail } from "@/lib/auth";
import {
  addFundAdmin,
  appendFundAuditLog,
  getFundAdminRole,
  getFundBySlug,
  listFundAdmins,
  removeFundAdmin,
  rotateFundAdminToken,
  verifyAdminToken,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

function readToken(req: NextRequest): string | null {
  return (
    req.nextUrl.searchParams.get("token") ?? req.headers.get("x-admin-token")
  );
}

/** Xem danh sách quản trị viên + vai trò của tài khoản đang đăng nhập (nếu có). */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu này." },
        { status: 404 }
      );
    }
    if (!verifyAdminToken(fund, readToken(req))) {
      return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
    }

    const email = await getEmailFromAuthHeader(req.headers.get("authorization"));
    const admins = await listFundAdmins(fund.id);
    const myRole = email ? await getFundAdminRole(fund.id, email) : null;
    return NextResponse.json({ admins, myEmail: email, myRole });
  } catch (error) {
    console.error("[GET /api/funds/[slug]/admins] error:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách quản trị viên." },
      { status: 500 }
    );
  }
}

/** Chủ sở hữu mời thêm một Gmail làm đồng quản trị. */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu này." },
        { status: 404 }
      );
    }
    if (!verifyAdminToken(fund, readToken(req))) {
      return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
    }

    const actor = await getEmailFromAuthHeader(req.headers.get("authorization"));
    const actorRole = actor ? await getFundAdminRole(fund.id, actor) : null;
    if (!actor || actorRole !== "owner") {
      return NextResponse.json(
        { error: "Chỉ chủ sở hữu (đã đăng nhập) mới được mời quản trị viên." },
        { status: 403 }
      );
    }

    const body = (await req.json()) as { email?: string };
    const targetEmail = String(body.email ?? "").trim().toLowerCase();
    if (!isValidEmail(targetEmail)) {
      return NextResponse.json(
        { error: "Địa chỉ Gmail không đúng định dạng." },
        { status: 400 }
      );
    }

    await addFundAdmin(fund.id, targetEmail, "admin", actor);
    await appendFundAuditLog({
      fund_id: fund.id,
      action: "add_admin",
      target_name: targetEmail,
      detail: "Mời đồng quản trị",
    });

    const admins = await listFundAdmins(fund.id);
    return NextResponse.json({ admins });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể mời quản trị viên.";
    console.error("[POST /api/funds/[slug]/admins] error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * Chủ sở hữu gỡ quyền một quản trị viên. Để người bị gỡ không còn dùng được link cũ,
 * mã bí mật của link quản trị được đổi mới và trả về cho chủ sở hữu.
 */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu này." },
        { status: 404 }
      );
    }
    if (!verifyAdminToken(fund, readToken(req))) {
      return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
    }

    const actor = await getEmailFromAuthHeader(req.headers.get("authorization"));
    const actorRole = actor ? await getFundAdminRole(fund.id, actor) : null;
    if (!actor || actorRole !== "owner") {
      return NextResponse.json(
        { error: "Chỉ chủ sở hữu (đã đăng nhập) mới được gỡ quản trị viên." },
        { status: 403 }
      );
    }

    const targetEmail = String(req.nextUrl.searchParams.get("email") ?? "")
      .trim()
      .toLowerCase();
    if (!targetEmail || targetEmail === actor) {
      return NextResponse.json(
        { error: "Không thể gỡ chính chủ sở hữu." },
        { status: 400 }
      );
    }

    const removed = await removeFundAdmin(fund.id, targetEmail);
    if (!removed) {
      return NextResponse.json(
        { error: "Không thể gỡ quản trị viên này." },
        { status: 400 }
      );
    }

    const newToken = await rotateFundAdminToken(fund.id);
    await appendFundAuditLog({
      fund_id: fund.id,
      action: "remove_admin",
      target_name: targetEmail,
      detail: "Gỡ quyền quản trị và đổi mã link quản trị",
    });

    const admins = await listFundAdmins(fund.id);
    return NextResponse.json({ admins, newAdminToken: newToken });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể gỡ quản trị viên.";
    console.error("[DELETE /api/funds/[slug]/admins] error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
