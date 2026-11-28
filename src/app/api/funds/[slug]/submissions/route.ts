import { after, NextRequest, NextResponse } from "next/server";
import { isAiVerificationEnabled, verifyPaymentProof } from "@/lib/gemini";
import {
  createSubmission,
  getFundBySlug,
  getSubmissionById,
  toPublicSubmission,
  updateSubmission,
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

    const createdMs = new Date(fund.created_at).getTime();
    const submittedAfterSeconds = Math.max(
      0,
      Math.floor(
        (Date.now() - (Number.isFinite(createdMs) ? createdMs : Date.now())) /
          1000
      )
    );

    const aiEnabled = isAiVerificationEnabled();

    const submission = await createSubmission({
      fund_id: fund.id,
      fundSlug: fund.slug,
      payer_name: payerName,
      amount_paid: fund.amount_per_person,
      proofBuffer,
      proofMimeType: mimeType,
      ai_status: aiEnabled ? "pending" : "verified",
      ai_note: null,
      ai_extracted_amount: null,
      ai_extracted_recipient: null,
      submitted_after_seconds: submittedAfterSeconds,
    });

    if (aiEnabled) {
      after(async () => {
        try {
          const [latestFund, latestSubmission] = await Promise.all([
            getFundBySlug(slug),
            getSubmissionById(fund.id, submission.id),
          ]);
          if (
            !latestFund ||
            !latestSubmission ||
            latestSubmission.ai_status === "manual_verified"
          ) {
            return;
          }

          const verification = await verifyPaymentProof({
            proofBase64,
            proofMimeType: mimeType,
            expectedAmount: latestFund.amount_per_person,
            recipientName: latestFund.qr_recipient_name,
            accountNumber: latestFund.qr_account_number,
            bankName: latestFund.qr_bank_name,
            payerName,
          });

          const currentCheck = await getSubmissionById(fund.id, submission.id);
          if (!currentCheck || currentCheck.ai_status === "manual_verified") {
            return;
          }

          const amountPaid =
            verification.extractedAmount && verification.extractedAmount > 0
              ? verification.extractedAmount
              : latestFund.amount_per_person;

          await updateSubmission(fund.id, submission.id, {
            ai_status: verification.status,
            ai_note: verification.note?.trim()
              ? verification.note.trim()
              : null,
            amount_paid: amountPaid,
            ai_extracted_amount: verification.extractedAmount,
            ai_extracted_recipient: verification.extractedRecipient,
          });
        } catch (err) {
          console.error(
            "[after POST /api/funds/[slug]/submissions] verify error:",
            err
          );
          await updateSubmission(fund.id, submission.id, {
            ai_status: "needs_review",
            ai_note: "Không thể đối chiếu tự động — cần người thu kiểm tra",
          }).catch(() => undefined);
        }
      });
    }

    return NextResponse.json(
      {
        submission: toPublicSubmission(submission),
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
