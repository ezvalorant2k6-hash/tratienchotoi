import { NextRequest, NextResponse } from "next/server";
import { extractMembersFromImage } from "@/lib/gemini";
import { normalizeName } from "@/lib/vietnamese";

const MAX_IMAGES = 5;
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

    const multiFiles = formData
      .getAll("imageFiles")
      .filter((item): item is File => item instanceof File && item.size > 0);
    const singleFile = formData.get("imageFile");

    const files: File[] =
      multiFiles.length > 0
        ? multiFiles
        : singleFile instanceof File && singleFile.size > 0
          ? [singleFile]
          : [];

    if (files.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 ảnh danh sách." },
        { status: 400 }
      );
    }

    if (files.length > MAX_IMAGES) {
      return NextResponse.json(
        { error: `Chỉ được tải tối đa ${MAX_IMAGES} ảnh mỗi lần.` },
        { status: 400 }
      );
    }

    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `Ảnh "${file.name}" vượt quá 10MB.` },
          { status: 400 }
        );
      }
      const mimeType = file.type || "image/jpeg";
      if (!ALLOWED_MIME.has(mimeType.toLowerCase())) {
        return NextResponse.json(
          { error: "Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF." },
          { status: 400 }
        );
      }
    }

    const contactMap = new Map<string, { name: string; email: string | null }>();
    const errors: string[] = [];

    for (const file of files) {
      const mimeType = file.type || "image/jpeg";
      const buffer = Buffer.from(await file.arrayBuffer());
      const base64 = buffer.toString("base64");
      const result = await extractMembersFromImage(base64, mimeType);

      if (result.error) {
        errors.push(result.error);
        continue;
      }

      const items =
        result.contacts.length > 0
          ? result.contacts
          : result.members.map((name) => ({ name, email: null }));

      for (const item of items) {
        const clean = item.name.trim().replace(/\s+/g, " ");
        const key = normalizeName(clean);
        if (!clean || !key) continue;
        const existing = contactMap.get(key);
        if (!existing) {
          contactMap.set(key, { name: clean, email: item.email });
        } else if (!existing.email && item.email) {
          existing.email = item.email;
        }
      }
    }

    const contacts = Array.from(contactMap.values());
    const members = contacts.map((c) => c.name);

    if (members.length === 0 && errors.length > 0) {
      const firstError = errors[0];
      const status = firstError.includes("API key AI") ? 503 : 422;
      return NextResponse.json({ error: firstError }, { status });
    }

    return NextResponse.json({
      members,
      contacts,
      processedCount: files.length,
      warnings: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    console.error("[POST /api/extract-members] error:", error);
    return NextResponse.json(
      { error: "Không thể xử lý ảnh danh sách lúc này." },
      { status: 500 }
    );
  }
}
