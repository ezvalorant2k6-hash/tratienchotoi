import { after, NextRequest, NextResponse } from "next/server";
import { extractQrMetadata, isAiVerificationEnabled } from "@/lib/gemini";
import { getEmailFromAuthHeader } from "@/lib/auth";
import {
  addFundAdmin,
  createFund,
  syncFundFromGoogleSheet,
  toPublicFund,
  updateFundQrMetadata,
} from "@/lib/storage";
import { parseMemberContactsList, parseMemberList } from "@/lib/vietnamese";
import type { MemberContactInput, SheetColumnConfig } from "@/types/fund";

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
    const memberContactsRaw = String(formData.get("memberContacts") ?? "");
    const sheetUrlRaw = String(formData.get("sheetUrl") ?? "").trim();
    const sheetConfigRaw = String(formData.get("sheetConfig") ?? "").trim();
    const qrFile = formData.get("qrFile");

    if (!title || title.length > 140) {
      return NextResponse.json(
        { error: "Vui lòng nhập tiêu đề đợt thu (tối đa 140 ký tự)." },
        { status: 400 }
      );
    }

    let memberContacts: MemberContactInput[] = [];
    if (memberContactsRaw) {
      try {
        const parsed = JSON.parse(memberContactsRaw);
        if (Array.isArray(parsed)) {
          memberContacts = parsed.filter(
            (c): c is MemberContactInput =>
              Boolean(c && typeof c.name === "string" && c.name.trim())
          );
        }
      } catch {
        // Fallback to text parsing below
      }
    }
    if (memberContacts.length === 0 && expectedMembersRaw.trim()) {
      memberContacts = parseMemberContactsList(expectedMembersRaw);
    }

    const expectedMembers =
      memberContacts.length > 0
        ? memberContacts.map((c) => c.name)
        : parseMemberList(expectedMembersRaw);

    let sheetConfig: SheetColumnConfig | null = null;
    if (mode === "capital" && sheetUrlRaw && sheetConfigRaw) {
      try {
        sheetConfig = JSON.parse(sheetConfigRaw) as SheetColumnConfig;
      } catch {
        return NextResponse.json(
          { error: "Cấu hình cột Google Sheet không hợp lệ." },
          { status: 400 }
        );
      }
    }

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

    let fund = await createFund({
      title,
      description: descriptionRaw || null,
      mode,
      amount_per_person: mode === "capital" ? 0 : Math.round(amountRaw),
      target_people:
        mode === "capital" ? expectedMembers.length : Math.round(targetPeopleRaw),
      expected_members: expectedMembers,
      memberContacts,
      sheet_url: mode === "capital" && sheetUrlRaw ? sheetUrlRaw : null,
      sheet_config: mode === "capital" && sheetConfig ? sheetConfig : null,
      qrBuffer,
      qrMimeType: mimeType,
      qr_recipient_name: null,
      qr_account_number: null,
      qr_bank_name: null,
    });

    if (mode === "capital" && fund.sheet_url && fund.sheet_config) {
      try {
        await syncFundFromGoogleSheet(fund.id, { isInitialSync: true });
        const { getFundById } = await import("@/lib/storage");
        const refreshed = await getFundById(fund.id);
        if (refreshed) fund = refreshed;
      } catch (err) {
        return NextResponse.json(
          {
            error:
              err instanceof Error
                ? err.message
                : "Không thể đồng bộ Google Sheet vừa dán.",
          },
          { status: 422 }
        );
      }
    }

    // Đăng nhập là tùy chọn: nếu người tạo đã đăng nhập, gắn họ làm chủ sở hữu đợt thu
    const creatorEmail = await getEmailFromAuthHeader(
      req.headers.get("authorization")
    );
    if (creatorEmail) {
      try {
        await addFundAdmin(fund.id, creatorEmail, "owner", creatorEmail);
      } catch (err) {
        console.error("[POST /api/funds] add owner error:", err);
      }
    }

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
