import { GoogleGenAI } from "@google/genai";
import { parseMemberList } from "@/lib/vietnamese";
import type { BillVerificationResult, QrMetadata } from "@/types/fund";

const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"] as const;
const MISTRAL_MODELS = ["mistral-small-latest", "pixtral-12b-2409"] as const;
const OPENROUTER_MODELS = [
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free",
  "openrouter/free",
] as const;

const PROVIDER_TIMEOUT_MS = 15000;

export function hasAnyVisionProvider(): boolean {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() ||
      process.env.MISTRAL_API_KEY?.trim() ||
      process.env.OPENROUTER_API_KEY?.trim()
  );
}

export function isAiVerificationEnabled(): boolean {
  if (process.env.ENABLE_AI_VERIFICATION === "false") return false;
  return hasAnyVisionProvider();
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

async function callGeminiVision(
  prompt: string,
  base64Data: string,
  mimeType: string,
  schema: Record<string, unknown>
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  for (const model of GEMINI_MODELS) {
    try {
      const response = await ai.interactions.create({
        model,
        input: [
          { type: "text", text: prompt },
          { type: "image", data: base64Data, mime_type: mimeType },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema,
        },
      });
      if (response.output_text) {
        return response.output_text;
      }
    } catch (error) {
      console.warn(`[ai:gemini] ${model} failed:`, error);
    }
  }
  return null;
}

async function callMistralVision(
  prompt: string,
  base64Data: string,
  mimeType: string
): Promise<string | null> {
  const apiKey = process.env.MISTRAL_API_KEY?.trim();
  if (!apiKey) return null;

  const dataUrl = `data:${mimeType};base64,${base64Data}`;
  for (const model of MISTRAL_MODELS) {
    try {
      const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `${prompt}\n\nChỉ trả về duy nhất 1 JSON object hợp lệ, không markdown hay giải thích thêm.`,
                },
                {
                  type: "image_url",
                  image_url: { url: dataUrl },
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });

      if (!res.ok) {
        console.warn(`[ai:mistral] ${model} HTTP ${res.status}`);
        continue;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (content) return content;
    } catch (error) {
      console.warn(`[ai:mistral] ${model} failed:`, error);
    }
  }
  return null;
}

async function callOpenRouterVision(
  prompt: string,
  base64Data: string,
  mimeType: string
): Promise<string | null> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return null;

  const dataUrl = `data:${mimeType};base64,${base64Data}`;
  for (const model of OPENROUTER_MODELS) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": "https://tratienchotoi.vn",
          "X-Title": "tratienchotoi.vn",
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `${prompt}\n\nChỉ trả về duy nhất 1 JSON object hợp lệ, không bọc markdown \`\`\`, không giải thích thêm.`,
                },
                {
                  type: "image_url",
                  image_url: { url: dataUrl },
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });

      if (!res.ok) {
        console.warn(`[ai:openrouter] ${model} HTTP ${res.status}`);
        continue;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (content) return content;
    } catch (error) {
      console.warn(`[ai:openrouter] ${model} failed:`, error);
    }
  }
  return null;
}

/**
 * Thử lần lượt Gemini -> Mistral -> OpenRouter cho đến khi nhận được JSON hợp lệ.
 */
async function runVisionJsonWaterfall<T>(
  prompt: string,
  base64Data: string,
  mimeType: string,
  schema: Record<string, unknown>
): Promise<T | null> {
  const geminiOut = await callGeminiVision(prompt, base64Data, mimeType, schema);
  const geminiParsed = parseJsonSafe<T>(geminiOut);
  if (geminiParsed) return geminiParsed;

  const mistralOut = await callMistralVision(prompt, base64Data, mimeType);
  const mistralParsed = parseJsonSafe<T>(mistralOut);
  if (mistralParsed) return mistralParsed;

  const openRouterOut = await callOpenRouterVision(prompt, base64Data, mimeType);
  const openRouterParsed = parseJsonSafe<T>(openRouterOut);
  if (openRouterParsed) return openRouterParsed;

  return null;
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

  if (!isAiVerificationEnabled()) return empty;

  try {
    const parsed = await runVisionJsonWaterfall<Partial<QrMetadata>>(
      [
        "Đây là ảnh mã QR chuyển khoản ngân hàng hoặc ví điện tử Việt Nam (VietQR, Momo, ZaloPay, v.v.).",
        "Hãy đọc thông tin hiển thị quanh mã QR (nếu có) và trả về JSON chính xác với đúng các key sau:",
        '- "recipientName": Tên chủ tài khoản người nhận (string hoặc null nếu không thấy)',
        '- "accountNumber": Số tài khoản hoặc số điện thoại nhận (string hoặc null)',
        '- "bankName": Tên ngân hàng hoặc ví (VD: Vietcombank, MB, Techcombank, Momo, hoặc null)',
        '- "embeddedAmount": Số tiền ghi sẵn trên ảnh QR dạng số nguyên VND (VD: 50000), hoặc null nếu không có.',
      ].join("\n"),
      base64Data,
      mimeType,
      {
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
      }
    );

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
    console.error("[ai.extractQrMetadata] error:", error);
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

  const recipientHints = [
    input.recipientName ? `Tên người nhận kỳ vọng: ${input.recipientName}` : null,
    input.accountNumber ? `Số tài khoản kỳ vọng: ${input.accountNumber}` : null,
    input.bankName ? `Ngân hàng kỳ vọng: ${input.bankName}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  try {
    interface RawAiResult {
      isPaymentReceipt: boolean;
      extractedAmount: number | null;
      extractedRecipient: string | null;
      matchesRecipient: boolean;
      matchesAmount: boolean;
      note: string;
    }

    const parsed = await runVisionJsonWaterfall<RawAiResult>(
      [
        "Bạn là AI kiểm duyệt ảnh minh chứng chuyển khoản ngân hàng/ví điện tử Việt Nam cho hệ thống thu quỹ nhóm.",
        `Người nộp khai tên: "${input.payerName}".`,
        `Số tiền cần nộp mỗi người: ${input.expectedAmount} VND.`,
        recipientHints
          ? `Thông tin người nhận từ mã QR gốc: ${recipientHints}.`
          : "Không có thông tin tên/STK trích xuất từ mã QR gốc.",
        "",
        "Hãy phân tích ảnh này và trả về JSON theo đúng các key sau:",
        '1. "isPaymentReceipt" (boolean): true nếu đây là ảnh chụp màn hình biên lai/giao dịch chuyển khoản thành công (hoặc đang xử lý), false nếu là ảnh không liên quan, meme, hoặc ảnh lỗi thất bại.',
        '2. "extractedAmount" (integer|null): số tiền chuyển khoản đọc được (số nguyên VND, VD 50000). Nếu không đọc được thì null.',
        '3. "extractedRecipient" (string|null): tên hoặc số tài khoản người nhận đọc được trên bill (hoặc null nếu bị che/không có).',
        '4. "matchesRecipient" (boolean): true nếu không có thông tin QR gốc để so, HOẶC tên/STK người nhận trên bill khớp hợp lý (cho phép app ngân hàng che một phần dấu * hoặc viết không dấu). false nếu rõ ràng chuyển nhầm sang người/STK khác.',
        '5. "matchesAmount" (boolean): true nếu extractedAmount >= expectedAmount (cho phép nộp dư), false nếu thiếu tiền hoặc không đọc được số tiền.',
        '6. "note" (string): 1 câu tiếng Việt cực ngắn gọn (dưới 120 ký tự) giải thích kết quả. VD: "Khớp số tiền và người nhận", "Thiếu 10.000đ so với mức thu", "Ảnh mờ, không đọc rõ số tiền".',
      ].join("\n"),
      input.proofBase64,
      input.proofMimeType,
      {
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
      }
    );

    if (!parsed) {
      return {
        isPaymentReceipt: true,
        extractedAmount: input.expectedAmount,
        extractedRecipient: null,
        matchesRecipient: false,
        matchesAmount: true,
        status: "needs_review",
        note: "Tất cả AI đang bận — cần người thu kiểm tra thủ công",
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
    console.error("[ai.verifyPaymentProof] error:", error);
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

export async function extractMembersFromImage(
  base64Data: string,
  mimeType: string
): Promise<{
  members: string[];
  contacts: Array<{ name: string; email: string | null }>;
  error?: string;
}> {
  if (!hasAnyVisionProvider()) {
    return {
      members: [],
      contacts: [],
      error: "Chưa cấu hình API key AI để đọc ảnh danh sách.",
    };
  }

  try {
    const parsed = await runVisionJsonWaterfall<{
      members?: unknown;
      contacts?: Array<{ name?: unknown; email?: unknown }>;
    }>(
      [
        "Đây là ảnh chụp danh sách thành viên (bảng Excel/Google Sheets, danh sách lớp, tin nhắn nhóm Zalo, hoặc giấy viết/in tay).",
        'Hãy trích xuất TẤT CẢ họ và tên thành viên (kèm email/gmail nếu có ở cùng hàng hoặc bên cạnh tên) và trả về JSON theo dạng: { "contacts": [{ "name": "Tên 1", "email": "a@gmail.com" }], "members": ["Tên 1"] }.',
        "Quy tắc bắt buộc:",
        "- Giữ nguyên dấu tiếng Việt chính xác của TÊN NGƯỜI đầy đủ.",
        "- Nếu không có email của người đó, đặt email là null.",
        "- Bỏ qua số thứ tự (1., 02...), tiêu đề cột (STT, Họ và tên, Gmail, Ghi chú...), số điện thoại, ngày tháng, ký hiệu đánh dấu.",
        "- Không bịa thêm tên hoặc email không có trong ảnh. Nếu ảnh quá mờ không đọc được tên nào, trả về mảng rỗng [].",
      ].join("\n"),
      base64Data,
      mimeType,
      {
        type: "object",
        properties: {
          members: {
            type: "array",
            items: { type: "string" },
          },
          contacts: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                email: { type: ["string", "null"] },
              },
              required: ["name"],
            },
          },
        },
        required: ["contacts"],
      }
    );

    const contacts: Array<{ name: string; email: string | null }> = [];
    const seen = new Set<string>();

    if (Array.isArray(parsed?.contacts)) {
      for (const item of parsed.contacts) {
        if (!item || typeof item.name !== "string") continue;
        const cleanName = item.name.trim().replace(/\s+/g, " ");
        if (!cleanName) continue;
        const rawEmail =
          typeof item.email === "string"
            ? item.email.trim().toLowerCase()
            : "";
        const emailMatch = rawEmail.match(
          /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
        );
        const key = cleanName.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        contacts.push({
          name: cleanName,
          email: emailMatch ? emailMatch[0] : null,
        });
      }
    }

    const fallbackRaw = Array.isArray(parsed?.members)
      ? parsed.members.filter((m): m is string => typeof m === "string")
      : [];
    const cleanedNames = parseMemberList(
      (contacts.length > 0
        ? contacts.map((c) => c.name)
        : fallbackRaw
      ).join("\n")
    );

    if (cleanedNames.length === 0) {
      return {
        members: [],
        contacts: [],
        error:
          "Không đọc được tên thành viên nào từ ảnh. Hãy thử ảnh rõ nét và cắt gọn phần danh sách hơn.",
      };
    }

    const normalizedContacts = cleanedNames.map((name) => {
      const matched = contacts.find(
        (c) => c.name.toLowerCase() === name.toLowerCase()
      );
      return { name, email: matched?.email ?? null };
    });

    return { members: cleanedNames, contacts: normalizedContacts };
  } catch (error) {
    console.error("[ai.extractMembersFromImage] error:", error);
    return {
      members: [],
      contacts: [],
      error: "AI đang bận hoặc gặp lỗi khi đọc ảnh. Vui lòng thử lại sau giây lát.",
    };
  }
}
