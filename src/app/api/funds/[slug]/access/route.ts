import { NextRequest, NextResponse } from "next/server";
import { getEmailFromAuthHeader } from "@/lib/auth";
import { getFundAdminRole, getFundBySlug } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Người đã đăng nhập và được mời làm quản trị viên có thể lấy lại mã link quản trị
 * mà không cần giữ link bí mật.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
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

    const role = await getFundAdminRole(fund.id, email);
    if (!role) {
      return NextResponse.json(
        {
          error: `Tài khoản ${email} chưa được cấp quyền quản trị đợt thu này.`,
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ adminToken: fund.admin_token, role, email });
  } catch (error) {
    console.error("[POST /api/funds/[slug]/access] error:", error);
    return NextResponse.json(
      { error: "Không thể xác minh quyền truy cập." },
      { status: 500 }
    );
  }
}
