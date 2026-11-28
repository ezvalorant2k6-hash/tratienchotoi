import { NextRequest, NextResponse } from "next/server";
import { verifyPaymentProof } from "@/lib/gemini";
import {
  createSubmission,
  getFundBySlug,
  toPublicSubmission,
} from "@/lib/storage";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export async function POST(
  req: NextRequest,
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

    const formData = await req.formData();
    const payerName = String(formData.get("payerName") ?? "")
      .trim()
      .replace(/\s+/g, " ");
    const proofFile = formData.get("proofFile");

    if (!payerName || payerName.length > 100) {
      return NextResponse.json(
        { error: "Vui lòng nhập họ tên hợp lệ (tối đa 100 ký tự)." },
        { status: 400 }
      );
    }

    if (!(proofFile instanceof File) || proofFile.size === 0) {
      return NextResponse.json(
        { error: "Vui lòng tải lên ảnh minh chứng chuyển khoản." },
        { status: 400 }
      );
    }

    if (proofFile.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Ảnh minh chứng không được vượt quá 10MB." },
        { status: 400 }
      );
    }

    const mimeType = proofFile.type || "image/jpeg";
    if (!ALLOWED_MIME.has(mimeType.toLowerCase())) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF." },
        { status: 400 }
      );
    }

    const proofBuffer = Buffer.from(await proofFile.arrayBuffer());
    const proofBase64 = proofBuffer.toString("base64");

    const verification = await verifyPaymentProof({
      proofBase64,
      proofMimeType: mimeType,
      expectedAmount: fund.amount_per_person,
      recipientName: fund.qr_recipient_name,
      accountNumber: fund.qr_account_number,
      bankName: fund.qr_bank_name,
      payerName,
    });

    const createdMs = new Date(fund.created_at).getTime();
    const submittedAfterSeconds = Math.max(
      0,
      Math.floor((Date.now() - (Number.isFinite(createdMs) ? createdMs : Date.now())) / 1000)
    );

    const amountPaid =
      verification.extractedAmount && verification.extractedAmount > 0
        ? verification.extractedAmount
        : fund.amount_per_person;

    const submission = await createSubmission({
      fund_id: fund.id,
      fundSlug: fund.slug,
      payer_name: payerName,
      amount_paid: amountPaid,
      proofBuffer,
      proofMimeType: mimeType,
      ai_status: verification.status,
      ai_note: verification.note?.trim() ? verification.note.trim() : null,
      ai_extracted_amount: verification.extractedAmount,
      ai_extracted_recipient: verification.extractedRecipient,
      submitted_after_seconds: submittedAfterSeconds,
    });

    return NextResponse.json(
      {
        submission: toPublicSubmission(submission),
        verification,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/funds/[slug]/submissions] error:", error);
    return NextResponse.json(
      { error: "Không thể gửi minh chứng lúc này. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
