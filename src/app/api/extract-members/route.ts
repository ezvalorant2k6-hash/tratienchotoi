import { NextRequest, NextResponse } from "next/server";
import { extractMembersFromImage } from "@/lib/gemini";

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
    const imageFile = formData.get("imageFile");

    if (!(imageFile instanceof File) || imageFile.size === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ảnh danh sách thành viên." },
        { status: 400 }
      );
    }

    if (imageFile.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Ảnh không được vượt quá 10MB." },
        { status: 400 }
      );
    }

    const mimeType = imageFile.type || "image/jpeg";
    if (!ALLOWED_MIME.has(mimeType.toLowerCase())) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await imageFile.arrayBuffer());
    const base64 = buffer.toString("base64");

    const result = await extractMembersFromImage(base64, mimeType);
    if (result.error) {
      const status = result.error.includes("GEMINI_API_KEY") ? 503 : 422;
      return NextResponse.json({ error: result.error }, { status });
    }

    return NextResponse.json({ members: result.members });
  } catch (error) {
    console.error("[POST /api/extract-members] error:", error);
    return NextResponse.json(
      { error: "Không thể xử lý ảnh danh sách lúc này." },
      { status: 500 }
    );
  }
}
