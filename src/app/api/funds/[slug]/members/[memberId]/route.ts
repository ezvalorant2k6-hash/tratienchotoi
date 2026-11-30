import { NextRequest, NextResponse } from "next/server";
import {
  deleteCapitalMember,
  getFundBySlug,
  verifyAdminToken,
} from "@/lib/storage";

export async function DELETE(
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
        { error: "Không có quyền xóa CTV." },
        { status: 403 }
      );
    }

    const deleted = await deleteCapitalMember(fund.id, memberId);
    if (!deleted) {
      return NextResponse.json(
        { error: "Không tìm thấy CTV này." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[DELETE /api/funds/[slug]/members/[memberId]] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa CTV lúc này." },
      { status: 500 }
    );
  }
}
