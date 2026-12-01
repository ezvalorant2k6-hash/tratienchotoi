"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { compressImageFile } from "@/lib/image-compress";
import { Button } from "@/components/ui/button";
import type { MemberContactInput } from "@/types/fund";

interface StagedImage {
  id: string;
  file: File;
  previewUrl: string;
}

interface MultiPhotoRosterInputProps {
  maxImages?: number;
  onMembersExtracted: (
    members: string[],
    contacts?: MemberContactInput[]
  ) => void;
  buttonLabel?: string;
}

export function MultiPhotoRosterInput({
  maxImages = 5,
  onMembersExtracted,
  buttonLabel = "Thêm ảnh danh sách (AI)",
}: MultiPhotoRosterInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const [extracting, setExtracting] = useState(false);

  // Dọn URL blob khi unmount để tránh rò rỉ bộ nhớ trình duyệt
  const previewUrlsRef = useRef<string[]>([]);
  useEffect(() => {
    previewUrlsRef.current = stagedImages.map((img) => img.previewUrl);
  }, [stagedImages]);

  useEffect(() => {
    return () => {
      for (const url of previewUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const handleSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length === 0) return;

    const remainingSlots = maxImages - stagedImages.length;
    if (remainingSlots <= 0) {
      toast.error(`Tối đa ${maxImages} ảnh mỗi lần lọc.`);
      return;
    }

    const accepted = picked.slice(0, remainingSlots);
    if (picked.length > remainingSlots) {
      toast.warning(`Chỉ lấy ${remainingSlots} ảnh đầu (giới hạn ${maxImages} ảnh).`);
    }

    const nextItems: StagedImage[] = accepted.map((file) => ({
      id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setStagedImages((prev) => [...prev, ...nextItems]);
  };

  const handleRemoveImage = (id: string) => {
    setStagedImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleConfirmExtract = async () => {
    if (stagedImages.length === 0 || extracting) return;
    setExtracting(true);
    try {
      const formData = new FormData();
      for (const item of stagedImages) {
        const compressed = await compressImageFile(item.file, {
          maxDimension: 1400,
          quality: 0.85,
        });
        formData.append("imageFiles", compressed);
      }

      const res = await fetch("/api/extract-members", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        members?: string[];
        contacts?: MemberContactInput[];
        error?: string;
        warnings?: string[];
      };

      if (!res.ok) {
        throw new Error(data.error || "Không đọc được danh sách từ ảnh.");
      }

      const extracted = Array.isArray(data.members) ? data.members : [];
      const extractedContacts = Array.isArray(data.contacts)
        ? data.contacts
        : extracted.map((name) => ({ name, email: null }));
      if (extracted.length === 0) {
        toast.warning("Không tìm thấy tên nào rõ ràng trong ảnh.");
        return;
      }

      onMembersExtracted(extracted, extractedContacts);
      toast.success(`Đã lọc ${extracted.length} tên từ ${stagedImages.length} ảnh.`);
      if (data.warnings?.length) {
        toast.warning(`Một số ảnh đọc chưa rõ (${data.warnings.length} ảnh).`);
      }

      // Xóa ảnh tạm sau khi đã trích xuất xong
      for (const item of stagedImages) {
        URL.revokeObjectURL(item.previewUrl);
      }
      setStagedImages([]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi khi lọc danh sách bằng AI."
      );
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          onChange={handleSelectFiles}
          className="sr-only"
          disabled={extracting || stagedImages.length >= maxImages}
        />

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={extracting || stagedImages.length >= maxImages}
          onClick={() => inputRef.current?.click()}
          className="border-sky-400/35 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 hover:text-sky-200"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          <span>
            {buttonLabel} ({stagedImages.length}/{maxImages})
          </span>
        </Button>

        {stagedImages.length > 0 && (
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={extracting}
            onClick={handleConfirmExtract}
          >
            {extracting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Đang lọc {stagedImages.length} ảnh...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Xác nhận AI đọc ({stagedImages.length} ảnh)</span>
              </>
            )}
          </Button>
        )}
      </div>

      {stagedImages.length > 0 && (
        <div className="space-y-2 rounded-xl border border-slate-800 bg-[#091020] p-2.5">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {stagedImages.map((img, idx) => (
              <div
                key={img.id}
                className="group relative aspect-square overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.previewUrl}
                  alt={`Ảnh danh sách ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                {!extracting && (
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(img.id)}
                    aria-label="Xóa ảnh này"
                    className="absolute top-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/85 text-slate-200 transition hover:bg-rose-500 hover:text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">
            Cần ảnh rõ chữ tên từng người để AI đọc chuẩn xác.
          </p>
        </div>
      )}
    </div>
  );
}
