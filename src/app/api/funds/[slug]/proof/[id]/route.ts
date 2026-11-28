import { NextRequest, NextResponse } from "next/server";
import { isProofExpired } from "@/lib/retention";
import {
  getFundBySlug,
  getSubmissionById,
  purgeExpiredProofsForFund,
  readProofImage,
  verifyAdminToken,
} from "@/lib/storage";

export async function GET(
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
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (!verifyAdminToken(fund, token)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const submission = await getSubmissionById(fund.id, id);
    if (!submission) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (isProofExpired(fund.created_at) || !submission.proof_image_path) {
      await purgeExpiredProofsForFund(fund);
      return NextResponse.json(
        { error: "Ảnh minh chứng đã tự động xóa sau 7 ngày." },
        { status: 410 }
      );
    }

    const file = await readProofImage(submission.proof_image_path);
    if (!file) {
      return NextResponse.json(
        { error: "Proof image not found" },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[GET /api/funds/[slug]/proof/[id]] error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
