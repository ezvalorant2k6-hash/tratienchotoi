import { after, NextRequest, NextResponse } from "next/server";
import { isAiVerificationEnabled, verifyPaymentProof } from "@/lib/gemini";
import {
  computeCapitalMemberSummaries,
  createSubmission,
  getCapitalMemberById,
  getFundBySlug,
  getSubmissionById,
  listCapitalDebtLogs,
  listSubmissionsByFundId,
  toPublicSubmission,
  updateSubmission,
} from "@/lib/storage";
import { normalizeName, splitSubmissionPayers } from "@/lib/vietnamese";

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
    const payerNamesRaw = String(formData.get("payerNames") ?? "").trim();
    const memberIdRaw = String(formData.get("memberId") ?? "").trim();
    const amountPaidRaw = Number(formData.get("amountPaid"));
    const payerNoteRaw = String(formData.get("payerNote") ?? "")
      .trim()
      .slice(0, 200);
    const debtLogIdsRaw = String(formData.get("debtLogIds") ?? "").trim();
    const proofFile = formData.get("proofFile");

    let canonicalMemberId: string | null = null;
    let canonicalPayerName = payerName;
    let expectedAmount = fund.amount_per_person;
    let selectedDebtLogIds: string[] = [];
    let finalPayerNote: string | null = payerNoteRaw || null;

    if (fund.mode === "capital") {
      if (!memberIdRaw) {
        return NextResponse.json(
          { error: "Vui lòng chọn đúng tên của bạn trong danh sách." },
          { status: 400 }
        );
      }

      const member = await getCapitalMemberById(fund.id, memberIdRaw);
      if (!member) {
        return NextResponse.json(
          { error: "Không tìm thấy tên này trong danh sách." },
          { status: 400 }
        );
      }

      const [memberDebtLogs, existingSubs] = await Promise.all([
        listCapitalDebtLogs(fund.id, member.id),
        listSubmissionsByFundId(fund.id),
      ]);
      const summary = computeCapitalMemberSummaries([member], existingSubs)[0];
      if (!summary || summary.remaining_debt <= 0) {
        return NextResponse.json(
          { error: "Bạn đã hoàn thành toàn bộ công nợ hiện tại." },
          { status: 400 }
        );
      }

      let requestedIds: string[] = [];
      if (debtLogIdsRaw) {
        try {
          const parsed = JSON.parse(debtLogIdsRaw);
          if (Array.isArray(parsed)) {
            requestedIds = parsed.filter(
              (id): id is string => typeof id === "string" && id.trim().length > 0
            );
          }
        } catch {
          return NextResponse.json(
            { error: "Danh sách đợt thanh toán không hợp lệ." },
            { status: 400 }
          );
        }
      }

      if (requestedIds.length > 0) {
        const idSet = new Set(requestedIds);
        const selectedBatches = memberDebtLogs.filter(
          (l) =>
            idSet.has(l.id) &&
            !l.deleted_at &&
            l.delta_amount > 0 &&
            !l.paid_submission_id
        );
        if (selectedBatches.length === 0) {
          return NextResponse.json(
            { error: "Các đợt nợ vừa chọn đã được thanh toán hoặc không hợp lệ." },
            { status: 400 }
          );
        }

        const selectedSum = selectedBatches.reduce(
          (acc, l) => acc + l.delta_amount,
          0
        );
        selectedDebtLogIds = selectedBatches.map((b) => b.id);
        expectedAmount = Math.max(
          1000,
          Math.min(summary.remaining_debt, selectedSum)
        );

        const batchLabels = selectedBatches
          .map((b) => b.note?.trim())
          .filter((n): n is string => Boolean(n));
        if (batchLabels.length > 0) {
          const prefix = `[${batchLabels.join(", ")}]`;
          finalPayerNote = payerNoteRaw
            ? `${prefix} ${payerNoteRaw}`.slice(0, 220)
            : prefix.slice(0, 220);
        }
      } else {
        const fallbackAmt =
          Number.isFinite(amountPaidRaw) && amountPaidRaw >= 1000
            ? Math.min(summary.remaining_debt, Math.round(amountPaidRaw))
            : summary.remaining_debt;
        if (fallbackAmt < 1000) {
          return NextResponse.json(
            { error: "Số tiền thanh toán không hợp lệ." },
            { status: 400 }
          );
        }
        expectedAmount = fallbackAmt;
      }

      canonicalMemberId = member.id;
      canonicalPayerName = member.name;
    } else {
      let selectedNames: string[] = [];
      if (payerNamesRaw) {
        try {
          const parsed = JSON.parse(payerNamesRaw);
          if (!Array.isArray(parsed)) {
            return NextResponse.json(
              { error: "Danh sách người nộp không hợp lệ." },
              { status: 400 }
            );
          }
          const seen = new Set<string>();
          for (const item of parsed) {
            if (typeof item !== "string") continue;
            const cleaned = item.trim().replace(/\s+/g, " ");
            const key = normalizeName(cleaned);
            if (!cleaned || !key || seen.has(key)) continue;
            seen.add(key);
            selectedNames.push(cleaned);
          }
        } catch {
          return NextResponse.json(
            { error: "Danh sách người nộp không hợp lệ." },
            { status: 400 }
          );
        }
      } else {
        selectedNames = splitSubmissionPayers(payerName);
      }

      if (selectedNames.length === 0) {
        return NextResponse.json(
          { error: "Vui lòng chọn hoặc nhập ít nhất 1 họ tên hợp lệ." },
          { status: 400 }
        );
      }

      if (selectedNames.length > 30) {
        return NextResponse.json(
          { error: "Tối đa 30 người trong một lần nộp gộp." },
          { status: 400 }
        );
      }

      if (
        selectedNames.some((n) => n.length > 100) ||
        selectedNames.join(", ").length > 1000
      ) {
        return NextResponse.json(
          { error: "Tên người nộp quá dài (tối đa 100 ký tự mỗi người)." },
          { status: 400 }
        );
      }

      if (fund.expected_members.length > 0) {
        const existingSubs = await listSubmissionsByFundId(fund.id);
        const expectedSet = new Set(
          fund.expected_members.map((m) => normalizeName(m))
        );
        const paidSet = new Set(
          existingSubs.flatMap((s) =>
            splitSubmissionPayers(s.payer_name).map((n) => normalizeName(n))
          )
        );
        const alreadyPaid = selectedNames.filter((name) => {
          const norm = normalizeName(name);
          return expectedSet.has(norm) && paidSet.has(norm);
        });
        if (alreadyPaid.length > 0) {
          return NextResponse.json(
            { error: `${alreadyPaid.join(", ")} đã nộp trước đó rồi.` },
            { status: 400 }
          );
        }
      }

      canonicalPayerName = selectedNames.join(", ");
      expectedAmount = fund.amount_per_person * selectedNames.length;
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
      member_id: canonicalMemberId,
      payer_name: canonicalPayerName,
      amount_paid: expectedAmount,
      payer_note: finalPayerNote,
      debt_log_ids: selectedDebtLogIds,
      proofBuffer,
      proofMimeType: mimeType,
      ai_status: aiEnabled ? "pending" : "verified",
      ai_note: null,
      ai_extracted_amount: null,
      ai_extracted_recipient: null,
      submitted_after_seconds: submittedAfterSeconds,
    });

    if (aiEnabled) {
      const keepExactSelectedAmount =
        fund.mode === "capital" && selectedDebtLogIds.length > 0;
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
            expectedAmount,
            recipientName: latestFund.qr_recipient_name,
            accountNumber: latestFund.qr_account_number,
            bankName: latestFund.qr_bank_name,
            payerName: canonicalPayerName,
          });

          const currentCheck = await getSubmissionById(fund.id, submission.id);
          if (!currentCheck || currentCheck.ai_status === "manual_verified") {
            return;
          }

          const amountPaid = keepExactSelectedAmount
            ? expectedAmount
            : verification.extractedAmount && verification.extractedAmount > 0
              ? verification.extractedAmount
              : expectedAmount;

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
