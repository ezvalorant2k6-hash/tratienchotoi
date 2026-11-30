import { after, NextRequest, NextResponse } from "next/server";
import { extractQrMetadata, isAiVerificationEnabled } from "@/lib/gemini";
import {
  createFund,
  toPublicFund,
  updateFundQrMetadata,
} from "@/lib/storage";
import { parseMemberList } from "@/lib/vietnamese";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();

    const title = String(formData.get("title") ?? "").trim();
    const descriptionRaw = String(formData.get("description") ?? "").trim();
    const modeRaw = String(formData.get("mode") ?? "fixed").trim();
    const mode = modeRaw === "capital" ? "capital" : "fixed";
    const amountRaw = Number(formData.get("amountPerPerson"));
    const targetPeopleRaw = Number(formData.get("targetPeople"));
    const expectedMembersRaw = String(formData.get("expectedMembers") ?? "");
    const qrFile = formData.get("qrFile");

    if (!title || title.length > 140) {
      return NextResponse.json(
        { error: "Vui lòng nhập tiêu đề đợt thu (tối đa 140 ký tự)." },
        { status: 400 }
      );
    }

    const expectedMembers = parseMemberList(expectedMembersRaw);

    if (mode === "fixed") {
      if (!Number.isFinite(amountRaw) || amountRaw < 1000) {
        return NextResponse.json(
          { error: "Số tiền mỗi người phải từ 1.000đ trở lên." },
          { status: 400 }
        );
      }

      if (
        !Number.isFinite(targetPeopleRaw) ||
        targetPeopleRaw < 1 ||
        targetPeopleRaw > 1000
      ) {
        return NextResponse.json(
          { error: "Số người cần thu phải từ 1 đến 1.000." },
          { status: 400 }
        );
      }
    }

    if (!(qrFile instanceof File) || qrFile.size === 0) {
      return NextResponse.json(
        { error: "Vui lòng tải lên ảnh mã QR ngân hàng/ví." },
        { status: 400 }
      );
    }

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

    const arrayBuffer = await qrFile.arrayBuffer();
    const qrBuffer = Buffer.from(arrayBuffer);
    const qrBase64 = qrBuffer.toString("base64");

    const fund = await createFund({
      title,
      description: descriptionRaw || null,
      mode,
      amount_per_person: mode === "capital" ? 0 : Math.round(amountRaw),
      target_people:
        mode === "capital" ? expectedMembers.length : Math.round(targetPeopleRaw),
      expected_members: expectedMembers,
      qrBuffer,
      qrMimeType: mimeType,
      qr_recipient_name: null,
      qr_account_number: null,
      qr_bank_name: null,
    });

    if (isAiVerificationEnabled()) {
      after(async () => {
        try {
          const qrMeta = await extractQrMetadata(qrBase64, mimeType);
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
          console.error("[after POST /api/funds] extractQrMetadata error:", err);
        }
      });
    }

    return NextResponse.json(
      {
        slug: fund.slug,
        adminToken: fund.admin_token,
        fund: toPublicFund(fund),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/funds] error:", error);
    return NextResponse.json(
      { error: "Không thể tạo đợt thu lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
