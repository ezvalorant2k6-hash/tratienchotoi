import { NextRequest, NextResponse } from "next/server";
import { getEmailFromAuthHeader } from "@/lib/auth";
import { listFundsForEmail } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Danh sách đợt thu mà tài khoản đang đăng nhập được quyền quản trị. */
export async function GET(req: NextRequest) {
  try {
    const email = await getEmailFromAuthHeader(req.headers.get("authorization"));
    if (!email) {
      return NextResponse.json(
        { error: "Bạn chưa đăng nhập." },
        { status: 401 }
      );
    }

    const funds = await listFundsForEmail(email);
    return NextResponse.json({
      email,
      funds: funds.map((f) => ({
        slug: f.slug,
        title: f.title,
        mode: f.mode,
        created_at: f.created_at,
        role: f.role,
        adminToken: f.admin_token,
      })),
    });
  } catch (error) {
    console.error("[GET /api/me/funds] error:", error);
    return NextResponse.json(
      { error: "Không thể tải danh sách đợt thu của bạn." },
      { status: 500 }
    );
  }
}
