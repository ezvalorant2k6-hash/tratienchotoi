import { GoogleGenAI } from "@google/genai";
import type { BillVerificationResult, QrMetadata } from "@/types/fund";

const MODEL_NAME = "gemini-4-hydrogen";

export function isAiVerificationEnabled(): boolean {
  return process.env.ENABLE_AI_VERIFICATION === "true";
}

function getGeminiClient(): GoogleGenAI | null {
  if (!isAiVerificationEnabled()) return null;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
}

function parseJsonSafe<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as T;
    } catch {
      return null;
    }
  }
}

export async function extractQrMetadata(
  base64Data: string,
  mimeType: string
): Promise<QrMetadata> {
  const empty: QrMetadata = {
    recipientName: null,
    accountNumber: null,
    bankName: null,
    embeddedAmount: null,
  };

  const ai = getGeminiClient();
  if (!ai) return empty;

  try {
    const response = await ai.interactions.create({
      model: MODEL_NAME,
      input: [
        {
          type: "text",
          text: [
            "Đây là ảnh mã QR chuyển khoản ngân hàng hoặc ví điện tử Việt Nam (VietQR, Momo, ZaloPay, v.v.).",
            "Hãy đọc thông tin hiển thị quanh mã QR (nếu có) và trả về JSON chính xác:",
            "- recipientName: Tên chủ tài khoản người nhận (in hoa/thường theo ảnh, hoặc null nếu không thấy)",
            "- accountNumber: Số tài khoản hoặc số điện thoại nhận (hoặc null)",
            "- bankName: Tên ngân hàng hoặc ví (VD: Vietcombank, MB, Techcombank, Momo, hoặc null)",
            "- embeddedAmount: Số tiền ghi sẵn trên ảnh QR dạng số nguyên VND (VD: 50000), hoặc null nếu không có.",
          ].join("\n"),
        },
        {
          type: "image",
          data: base64Data,
          mime_type: mimeType,
        },
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            recipientName: { type: ["string", "null"] },
            accountNumber: { type: ["string", "null"] },
            bankName: { type: ["string", "null"] },
            embeddedAmount: { type: ["integer", "null"] },
          },
          required: [
            "recipientName",
            "accountNumber",
            "bankName",
            "embeddedAmount",
          ],
        },
      },
    });

    const parsed = parseJsonSafe<Partial<QrMetadata>>(response.output_text);
    if (!parsed) return empty;

    return {
      recipientName:
        typeof parsed.recipientName === "string" && parsed.recipientName.trim()
          ? parsed.recipientName.trim()
          : null,
      accountNumber:
        typeof parsed.accountNumber === "string" && parsed.accountNumber.trim()
          ? parsed.accountNumber.trim()
          : null,
      bankName:
        typeof parsed.bankName === "string" && parsed.bankName.trim()
          ? parsed.bankName.trim()
          : null,
      embeddedAmount:
        typeof parsed.embeddedAmount === "number" &&
        Number.isFinite(parsed.embeddedAmount) &&
        parsed.embeddedAmount > 0
          ? Math.round(parsed.embeddedAmount)
          : null,
    };
  } catch (error) {
    console.error("[gemini.extractQrMetadata] error:", error);
    return empty;
  }
}

export interface VerifyPaymentProofInput {
  proofBase64: string;
  proofMimeType: string;
  expectedAmount: number;
  recipientName: string | null;
  accountNumber: string | null;
  bankName: string | null;
  payerName: string;
}

export async function verifyPaymentProof(
  input: VerifyPaymentProofInput
): Promise<BillVerificationResult> {
  // Khi tạm tắt AI, bỏ qua bước phân tích ảnh để phản hồi tức thì cho người nộp.
  if (!isAiVerificationEnabled()) {
    return {
      isPaymentReceipt: true,
      extractedAmount: input.expectedAmount,
      extractedRecipient: null,
      matchesRecipient: true,
      matchesAmount: true,
      status: "verified",
      note: "",
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      isPaymentReceipt: true,
      extractedAmount: input.expectedAmount,
      extractedRecipient: null,
      matchesRecipient: false,
      matchesAmount: true,
      status: "needs_review",
      note: "Chưa cấu hình AI — cần người thu kiểm tra thủ công",
    };
  }

  const recipientHints = [
    input.recipientName ? `Tên người nhận kỳ vọng: ${input.recipientName}` : null,
    input.accountNumber ? `Số tài khoản kỳ vọng: ${input.accountNumber}` : null,
    input.bankName ? `Ngân hàng kỳ vọng: ${input.bankName}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  try {
    const response = await ai.interactions.create({
      model: MODEL_NAME,
      input: [
        {
          type: "text",
          text: [
            "Bạn là AI kiểm duyệt ảnh minh chứng chuyển khoản ngân hàng/ví điện tử Việt Nam cho hệ thống thu quỹ nhóm.",
            `Người nộp khai tên: "${input.payerName}".`,
            `Số tiền cần nộp mỗi người: ${input.expectedAmount} VND.`,
            recipientHints
              ? `Thông tin người nhận từ mã QR gốc: ${recipientHints}.`
              : "Không có thông tin tên/STK trích xuất từ mã QR gốc.",
            "",
            "Hãy phân tích ảnh này và trả về JSON theo đúng schema:",
            "1. isPaymentReceipt: true nếu đây là ảnh chụp màn hình biên lai/giao dịch chuyển khoản thành công (hoặc đang xử lý), false nếu là ảnh không liên quan, meme, hoặc ảnh lỗi thất bại.",
            "2. extractedAmount: số tiền chuyển khoản đọc được (số nguyên VND, VD 50000). Nếu không đọc được thì null.",
            "3. extractedRecipient: tên hoặc số tài khoản người nhận đọc được trên bill (hoặc null nếu bị che/không có).",
            "4. matchesRecipient: true nếu không có thông tin QR gốc để so, HOẶC tên/STK người nhận trên bill khớp hợp lý (cho phép app ngân hàng che một phần dấu * hoặc viết không dấu). false nếu rõ ràng chuyển nhầm sang người/STK khác.",
            "5. matchesAmount: true nếu extractedAmount >= expectedAmount (cho phép nộp dư), false nếu thiếu tiền hoặc không đọc được số tiền.",
            "6. note: 1 câu tiếng Việt cực ngắn gọn (dưới 120 ký tự) giải thích kết quả. VD: 'Khớp số tiền và người nhận', 'Thiếu 10.000đ so với mức thu', 'Ảnh mờ, không đọc rõ số tiền', 'Không phải biên lai chuyển khoản'.",
          ].join("\n"),
        },
        {
          type: "image",
          data: input.proofBase64,
          mime_type: input.proofMimeType,
        },
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            isPaymentReceipt: { type: "boolean" },
            extractedAmount: { type: ["integer", "null"] },
            extractedRecipient: { type: ["string", "null"] },
            matchesRecipient: { type: "boolean" },
            matchesAmount: { type: "boolean" },
            note: { type: "string" },
          },
          required: [
            "isPaymentReceipt",
            "extractedAmount",
            "extractedRecipient",
            "matchesRecipient",
            "matchesAmount",
            "note",
          ],
        },
      },
    });

    interface RawAiResult {
      isPaymentReceipt: boolean;
      extractedAmount: number | null;
      extractedRecipient: string | null;
      matchesRecipient: boolean;
      matchesAmount: boolean;
      note: string;
    }

    const parsed = parseJsonSafe<RawAiResult>(response.output_text);
    if (!parsed) {
      return {
        isPaymentReceipt: true,
        extractedAmount: input.expectedAmount,
        extractedRecipient: null,
        matchesRecipient: false,
        matchesAmount: true,
        status: "needs_review",
        note: "AI không đọc được phản hồi — cần người thu kiểm tra",
      };
    }

    const extractedAmount =
      typeof parsed.extractedAmount === "number" &&
      Number.isFinite(parsed.extractedAmount) &&
      parsed.extractedAmount > 0
        ? Math.round(parsed.extractedAmount)
        : null;

    const matchesAmount =
      Boolean(parsed.matchesAmount) &&
      extractedAmount !== null &&
      extractedAmount >= input.expectedAmount;

    const hasRecipientRef = Boolean(
      input.recipientName || input.accountNumber
    );
    const matchesRecipient = hasRecipientRef
      ? Boolean(parsed.matchesRecipient)
      : true;

    const isVerified =
      Boolean(parsed.isPaymentReceipt) && matchesAmount && matchesRecipient;

    return {
      isPaymentReceipt: Boolean(parsed.isPaymentReceipt),
      extractedAmount,
      extractedRecipient:
        typeof parsed.extractedRecipient === "string" &&
        parsed.extractedRecipient.trim()
          ? parsed.extractedRecipient.trim()
          : null,
      matchesRecipient,
      matchesAmount,
      status: isVerified ? "verified" : "needs_review",
      note:
        typeof parsed.note === "string" && parsed.note.trim()
          ? parsed.note.trim()
          : isVerified
            ? "Khớp số tiền và thông tin chuyển khoản"
            : "Cần người thu kiểm tra lại ảnh minh chứng",
    };
  } catch (error) {
    console.error("[gemini.verifyPaymentProof] error:", error);
    return {
      isPaymentReceipt: true,
      extractedAmount: input.expectedAmount,
      extractedRecipient: null,
      matchesRecipient: false,
      matchesAmount: true,
      status: "needs_review",
      note: "Lỗi kết nối AI — cần người thu kiểm tra thủ công",
    };
  }
}
