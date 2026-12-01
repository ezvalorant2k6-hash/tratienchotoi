import { after, NextRequest, NextResponse } from "next/server";
import { extractQrMetadata, isAiVerificationEnabled } from "@/lib/gemini";
import {
  appendFundAuditLog,
  computeCapitalMemberSummaries,
  deleteFund,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  syncFundFromGoogleSheet,
  toPublicCapitalMember,
  toPublicFund,
  toPublicSubmission,
  updateFundQrMetadata,
  updateFundSettings,
  verifyAdminToken,
} from "@/lib/storage";
import { sortByVietnameseLastName } from "@/lib/vietnamese";

const SIX_HOURS_MS = 6 * 3600 * 1000;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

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

    if (fund.mode === "capital" && fund.sheet_url && fund.sheet_config) {
      const lastMs = fund.sheet_last_synced_at
        ? Date.parse(fund.sheet_last_synced_at)
        : 0;
      if (!lastMs || Date.now() - lastMs >= SIX_HOURS_MS) {
        after(async () => {
          await syncFundFromGoogleSheet(fund.id).catch(() => undefined);
        });
      }
    }

    const [submissions, rawMembers, debtLogs] = await Promise.all([
      listSubmissionsByFundId(fund.id),
      fund.mode === "capital" ? listCapitalMembers(fund.id) : Promise.resolve([]),
      fund.mode === "capital" ? listCapitalDebtLogs(fund.id) : Promise.resolve([]),
    ]);

    const publicSubmissions = sortByVietnameseLastName(
      submissions.map(toPublicSubmission),
      (s) => s.payer_name
    );

    const capitalMembers =
      fund.mode === "capital"
        ? computeCapitalMemberSummaries(rawMembers, submissions).map((summary) =>
            toPublicCapitalMember(
              summary,
              debtLogs.filter((l) => l.member_id === summary.id)
            )
          )
        : undefined;

    return NextResponse.json({
      fund: toPublicFund(fund),
      submissions: publicSubmissions,
      ...(capitalMembers !== undefined ? { capitalMembers } : {}),
    });
  } catch (error) {
    console.error("[GET /api/funds/[slug]] error:", error);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu đợt thu." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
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
        { error: "Không có quyền chỉnh sửa đợt thu." },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const titleRaw = formData.get("title");
    const descRaw = formData.get("description");
    const qrFile = formData.get("qrFile");

    const patch: {
      title?: string;
      description?: string | null;
      qrBuffer?: Buffer;
      qrMimeType?: string;
    } = {};

    if (typeof titleRaw === "string") {
      const cleanedTitle = titleRaw.trim();
      if (!cleanedTitle || cleanedTitle.length > 140) {
        return NextResponse.json(
          { error: "Tiêu đề phải từ 1 đến 140 ký tự." },
          { status: 400 }
        );
      }
      patch.title = cleanedTitle;
    }

    if (typeof descRaw === "string") {
      patch.description = descRaw.trim() || null;
    }

    let qrBase64: string | null = null;
    let qrMimeType: string | null = null;

    if (qrFile instanceof File && qrFile.size > 0) {
      if (qrFile.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: "Ảnh mã QR không được vượt quá 10MB." },
          { status: 400 }
        );
      }
      const mimeType = qrFile.type || "image/png";
      if (!ALLOWED_MIME.has(mimeType.toLowerCase())) {
        return NextResponse.json(
          { error: "Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF." },
          { status: 400 }
        );
      }
      const qrBuffer = Buffer.from(await qrFile.arrayBuffer());
      qrBase64 = qrBuffer.toString("base64");
      qrMimeType = mimeType;
      patch.qrBuffer = qrBuffer;
      patch.qrMimeType = mimeType;
    }

    const updated = await updateFundSettings(fund.id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Không thể cập nhật đợt thu." },
        { status: 500 }
      );
    }

    const detailParts: string[] = [];
    if (patch.title && patch.title !== fund.title) {
      detailParts.push(`Đổi tiêu đề thành "${patch.title}"`);
    }
    if (patch.qrBuffer) {
      detailParts.push("Đổi ảnh mã QR mới");
    }
    if (patch.description !== undefined && patch.description !== fund.description) {
      detailParts.push("Cập nhật ghi chú CK");
    }

    if (detailParts.length > 0) {
      await appendFundAuditLog({
        fund_id: fund.id,
        action: "update_fund",
        detail: detailParts.join(" · "),
      });
    }

    if (qrBase64 && qrMimeType && isAiVerificationEnabled()) {
      const capturedBase64 = qrBase64;
      const capturedMime = qrMimeType;
      after(async () => {
        try {
          const qrMeta = await extractQrMetadata(capturedBase64, capturedMime);
          if (
            qrMeta.recipientName ||
            qrMeta.accountNumber ||
            qrMeta.bankName
          ) {
            await updateFundQrMetadata(fund.id, {
              qr_recipient_name: qrMeta.recipientName,
              qr_account_number: qrMeta.accountNumber,
              qr_bank_name: qrMeta.bankName,
            });
          }
        } catch (err) {
          console.error("[after PATCH /api/funds/[slug]] qr extract:", err);
        }
      });
    }

    const auditLogs = await listFundAuditLogs(fund.id);
    return NextResponse.json({
      fund: toPublicFund(updated),
      auditLogs,
    });
  } catch (error) {
    console.error("[PATCH /api/funds/[slug]] error:", error);
    return NextResponse.json(
      { error: "Không thể cập nhật thông tin đợt thu." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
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
        { error: "Không có quyền xóa đợt thu này." },
        { status: 403 }
      );
    }

    const deleted = await deleteFund(fund);
    if (!deleted) {
      return NextResponse.json(
        { error: "Không thể xóa đợt thu lúc này." },
        { status: 500 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[DELETE /api/funds/[slug]] error:", error);
    return NextResponse.json(
      { error: "Không thể xóa đợt thu lúc này." },
      { status: 500 }
    );
  }
}
