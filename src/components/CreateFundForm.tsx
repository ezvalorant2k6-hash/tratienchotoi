"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";
import { compressImageFile } from "@/lib/image-compress";
import { PROOF_RETENTION_DAYS } from "@/lib/retention";
import { formatVND, parseMemberList } from "@/lib/vietnamese";
import type { LocalSavedFund, PublicFund } from "@/types/fund";

const STORAGE_KEY = "tratienchotoi_my_funds";

function loadSavedFunds(): LocalSavedFund[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFundLocally(item: LocalSavedFund) {
  if (typeof window === "undefined") return;
  const existing = loadSavedFunds().filter((f) => f.slug !== item.slug);
  const updated = [item, ...existing].slice(0, 12);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

interface CreatedResult {
  slug: string;
  adminToken: string;
  fund: PublicFund;
}

export function CreateFundForm() {
  const [recentFunds, setRecentFunds] = useState<LocalSavedFund[]>([]);
  const [title, setTitle] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [targetPeopleInput, setTargetPeopleInput] = useState("");
  const [description, setDescription] = useState("");
  const [membersOpen, setMembersOpen] = useState(false);
  const [expectedMembersRaw, setExpectedMembersRaw] = useState("");

  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrPreview, setQrPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedResult | null>(null);
  const [copiedField, setCopiedField] = useState<"public" | "admin" | null>(
    null
  );

  const titleId = useId();
  const amountId = useId();
  const peopleId = useId();
  const descId = useId();
  const qrInputId = useId();
  const membersPanelId = useId();
  const membersTextareaId = useId();

  const titleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRecentFunds(loadSavedFunds());
  }, []);

  useEffect(() => {
    return () => {
      if (qrPreview) URL.revokeObjectURL(qrPreview);
    };
  }, [qrPreview]);

  const numericAmount = Math.max(
    0,
    Number(amountInput.replace(/[^\d]/g, "")) || 0
  );
  const numericPeople = Math.max(
    0,
    Number(targetPeopleInput.replace(/[^\d]/g, "")) || 0
  );
  const totalTarget = numericAmount * numericPeople;
  const parsedMembersCount = parseMemberList(expectedMembersRaw).length;

  const selectQrFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Vui lòng chọn tệp ảnh mã QR (JPG, PNG, WEBP).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Ảnh mã QR không được vượt quá 10MB.");
      return;
    }
    setError(null);
    if (qrPreview) URL.revokeObjectURL(qrPreview);
    setQrFile(file);
    setQrPreview(URL.createObjectURL(file));
  };

  // Support Ctrl+V paste for QR screenshot
  useEffect(() => {
    if (created) return;
    const handlePaste = (e: ClipboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === "input" || activeTag === "textarea") return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            selectQrFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [created, qrPreview]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!title.trim()) {
      setError("Vui lòng nhập tiêu đề đợt thu tiền.");
      titleRef.current?.focus();
      return;
    }
    if (numericAmount < 1000) {
      setError("Số tiền mỗi người cần từ 1.000đ trở lên.");
      return;
    }
    if (numericPeople < 1 || numericPeople > 1000) {
      setError("Tổng số người cần thu phải từ 1 đến 1.000.");
      return;
    }
    if (!qrFile) {
      setError("Vui lòng tải ảnh mã QR ngân hàng hoặc ví điện tử.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const compressedQr = await compressImageFile(qrFile, {
        maxDimension: 960,
        quality: 0.85,
      });

      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("amountPerPerson", String(numericAmount));
      formData.append("targetPeople", String(numericPeople));
      formData.append("description", description.trim());
      formData.append("expectedMembers", expectedMembersRaw);
      formData.append("qrFile", compressedQr);

      const res = await fetch("/api/funds", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Không thể tạo đợt thu. Vui lòng thử lại.");
        return;
      }

      const result = data as CreatedResult;
      saveFundLocally({
        slug: result.slug,
        adminToken: result.adminToken,
        title: result.fund.title,
        amountPerPerson: result.fund.amount_per_person,
        targetPeople: result.fund.target_people,
        createdAt: result.fund.created_at,
      });
      setRecentFunds(loadSavedFunds());
      setCreated(result);
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  const copyLink = async (type: "public" | "admin", url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedField(type);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCreateAnother = () => {
    setCreated(null);
    setTitle("");
    setAmountInput("");
    setTargetPeopleInput("");
    setDescription("");
    setExpectedMembersRaw("");
    if (qrPreview) URL.revokeObjectURL(qrPreview);
    setQrFile(null);
    setQrPreview(null);
    setError(null);
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  if (created) {
    const publicUrl = `${origin}/f/${created.slug}`;
    const adminUrl = `${origin}/f/${created.slug}/admin?token=${created.adminToken}`;

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                Đã tạo link thu tiền
              </span>
              <h2 className="mt-2.5 text-lg font-semibold text-slate-900">
                {created.fund.title}
              </h2>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Mục tiêu: {formatVND(created.fund.amount_per_person)} / người ·{" "}
                {created.fund.target_people} người (tổng{" "}
                {formatVND(
                  created.fund.amount_per_person * created.fund.target_people
                )}
                )
              </p>
            </div>
          </div>

          {(created.fund.qr_recipient_name ||
            created.fund.qr_account_number ||
            created.fund.qr_bank_name) && (
            <div className="mt-4 rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-900">
              <span className="font-semibold text-emerald-800">
                AI đã đọc thông tin QR làm mốc đối chiếu bill:{" "}
              </span>
              {[
                created.fund.qr_recipient_name,
                created.fund.qr_bank_name,
                created.fund.qr_account_number,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          )}

          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  1. Link công khai (gửi vào nhóm để mọi người nộp tiền)
                </span>
                <Link
                  href={`/f/${created.slug}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                >
                  <span>Mở trang</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={publicUrl}
                  aria-label="Link công khai"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => copyLink("public", publicUrl)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98]"
                >
                  {copiedField === "public" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Đã copy</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111111]">
                  <Lock className="h-3.5 w-3.5 text-[#6B7280]" />
                  2. Link quản trị bí mật (chỉ bạn giữ để xem ảnh bill & duyệt)
                </span>
                <Link
                  href={`/f/${created.slug}/admin?token=${created.adminToken}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#111111] hover:underline"
                >
                  <span>Mở quản trị</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={adminUrl}
                  aria-label="Link quản trị bí mật"
                  className="w-full rounded-lg border border-[#D1D5DB] bg-[#FAFAFA] px-3 py-2 font-mono text-xs text-[#374151]"
                />
                <button
                  type="button"
                  onClick={() => copyLink("admin", adminUrl)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#F3F4F6]"
                >
                  {copiedField === "admin" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                      <span>Đã copy</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Link quản trị đã được lưu tự động trên trình duyệt này, nhưng bạn nên copy lưu lại để dùng trên thiết bị khác. Lưu ý: ảnh bill người nộp sẽ tự động xóa sau {PROOF_RETENTION_DAYS} ngày kể từ lúc tạo link (danh sách tên & số tiền vẫn được giữ nguyên).
              </p>
            </div>
          </div>

          <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={handleCreateAnother}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition hover:bg-slate-50 active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" />
              Tạo đợt thu tiền mới
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {recentFunds.length > 0 && (
        <section
          aria-label="Các đợt thu gần đây"
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Đợt thu gần đây của bạn
            </h2>
            <span className="text-[11px] text-slate-400">
              Lưu trên trình duyệt này
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {recentFunds.slice(0, 4).map((item) => (
              <div
                key={item.slug}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 transition hover:border-emerald-200 hover:bg-emerald-50/30"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-slate-900">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {formatVND(item.amountPerPerson)} × {item.targetPeople} người
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Link
                    href={`/f/${item.slug}`}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                  >
                    Công khai
                  </Link>
                  <Link
                    href={`/f/${item.slug}/admin?token=${item.adminToken}`}
                    className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                  >
                    Quản trị
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm space-y-5"
      >
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Tạo link thu tiền mới
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Không cần đăng nhập. Tải ảnh QR, đặt mức thu và gửi link cho cả nhóm xác nhận.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label
            htmlFor={titleId}
            className="block text-sm font-medium text-slate-900"
          >
            Tiêu đề đợt thu <span className="text-red-600">*</span>
          </label>
          <input
            ref={titleRef}
            id={titleId}
            name="title"
            type="text"
            maxLength={140}
            required
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            placeholder="VD: Quỹ lớp tháng 11 / Tiền lẩu tối thứ 6"
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 transition focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={amountId}
              className="block text-sm font-medium text-slate-900"
            >
              Số tiền mỗi người (VND) <span className="text-red-600">*</span>
            </label>
            <input
              id={amountId}
              name="amountPerPerson"
              type="text"
              inputMode="numeric"
              required
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value.replace(/[^\d]/g, ""));
                if (error) setError(null);
              }}
              placeholder="VD: 50000"
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 tabular-nums placeholder:text-slate-400 transition focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            {numericAmount > 0 && (
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                Hiển thị:{" "}
                <span className="font-semibold text-emerald-700">
                  {formatVND(numericAmount)}
                </span>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor={peopleId}
              className="block text-sm font-medium text-slate-900"
            >
              Tổng số người cần thu <span className="text-red-600">*</span>
            </label>
            <input
              id={peopleId}
              name="targetPeople"
              type="text"
              inputMode="numeric"
              required
              value={targetPeopleInput}
              onChange={(e) => {
                setTargetPeopleInput(e.target.value.replace(/[^\d]/g, ""));
                if (error) setError(null);
              }}
              placeholder="VD: 10"
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 tabular-nums placeholder:text-slate-400 transition focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            {totalTarget > 0 && (
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                Tổng quỹ mục tiêu:{" "}
                <span className="font-semibold text-slate-900">
                  {formatVND(totalTarget)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* QR Upload + Live Ticker Preview */}
        <div>
          <label
            htmlFor={qrInputId}
            className="block text-sm font-medium text-slate-900"
          >
            Ảnh mã QR nhận tiền <span className="text-red-600">*</span>
          </label>
          <p className="mt-0.5 text-xs text-slate-500">
            Hệ thống sẽ gắn nhãn số tiền cố định lên khung QR và dùng AI đọc tên/STK trên ảnh để đối chiếu bill tự động.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              selectQrFile(e.dataTransfer.files?.[0] ?? null);
            }}
            className={`mt-2 rounded-xl border-2 border-dashed p-4 transition ${
              isDragging
                ? "border-emerald-500 bg-emerald-50/60"
                : "border-slate-300 bg-slate-50/70 hover:border-emerald-400"
            }`}
          >
            <input
              id={qrInputId}
              name="qrFile"
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => selectQrFile(e.target.files?.[0] ?? null)}
            />

            {qrPreview ? (
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                <div className="relative w-40 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrPreview}
                    alt="Xem trước ảnh mã QR"
                    className="aspect-square w-full object-contain"
                  />
                  {numericAmount > 0 ? (
                    <span className="absolute top-2 right-2 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums shadow-xs">
                      {formatVND(numericAmount)}
                    </span>
                  ) : (
                    <span className="absolute top-2 right-2 rounded-md border border-slate-200 bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 shadow-2xs">
                      Chưa nhập số tiền
                    </span>
                  )}
                </div>
                <div className="space-y-2 text-xs text-slate-600">
                  <div className="font-semibold text-slate-900">
                    Xem trước thẻ QR có gắn nhãn số tiền
                  </div>
                  <p>
                    Người nộp sẽ luôn nhìn thấy mã QR nhỏ gọn{" "}
                    {numericAmount > 0 ? (
                      <>
                        kèm mức tiền{" "}
                        <span className="font-semibold text-emerald-700 tabular-nums">
                          {formatVND(numericAmount)}
                        </span>{" "}
                      </>
                    ) : (
                      "kèm mức tiền bạn thiết lập "
                    )}
                    trong suốt quá trình điền tên và gửi bill.
                  </p>
                  <label
                    htmlFor={qrInputId}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
                  >
                    Đổi ảnh QR khác
                  </label>
                </div>
              </div>
            ) : (
              <label
                htmlFor={qrInputId}
                className="flex cursor-pointer flex-col items-center justify-center gap-2 py-5 text-center"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-slate-900">
                  Tải ảnh mã QR ngân hàng hoặc ví điện tử
                </div>
                <div className="text-xs text-slate-500">
                  Bấm để chọn ảnh, kéo thả hoặc dán trực tiếp (Ctrl+V) · Tối đa 10MB
                </div>
              </label>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor={descId}
            className="block text-sm font-medium text-slate-900"
          >
            Ghi chú cho người chuyển (tùy chọn)
          </label>
          <input
            id={descId}
            name="description"
            type="text"
            maxLength={240}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="VD: Nội dung CK: Tên + Quy lop T11 (hạn cuối Chủ Nhật)"
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 transition focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        {/* Collapsible expected members list */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70">
          <button
            type="button"
            aria-expanded={membersOpen}
            aria-controls={membersPanelId}
            onClick={() => setMembersOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-slate-900"
          >
            <span className="inline-flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" />
              <span>
                Danh sách thành viên cần thu (tùy chọn
                {parsedMembersCount > 0 ? ` — ${parsedMembersCount} người` : ""})
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 text-slate-500 transition-transform ${
                membersOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {membersOpen && (
            <div
              id={membersPanelId}
              className="border-t border-slate-200 px-4 py-3 space-y-2"
            >
              <label
                htmlFor={membersTextareaId}
                className="block text-xs text-slate-600"
              >
                Dán nhanh danh sách tên (mỗi người 1 dòng hoặc cách nhau bởi dấu phẩy). Web sẽ tự liệt kê mục{" "}
                <span className="font-medium text-slate-900">Chưa nộp</span> và tạo nút copy để bạn tiện theo dõi và thông báo nhẹ nhàng.
              </label>
              <textarea
                id={membersTextareaId}
                name="expectedMembers"
                rows={4}
                value={expectedMembersRaw}
                onChange={(e) => setExpectedMembersRaw(e.target.value)}
                placeholder={"Nguyễn Văn An\nTrần Thị Bình\nLê Hoàng Cường"}
                className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-1">
          <p className="text-[11px] leading-relaxed text-slate-500">
            Lưu ý bảo mật & lưu trữ: Ảnh tải lên được tự động nén nhẹ. Ảnh bill của người nộp chỉ hiển thị ở trang quản trị và sẽ tự động xóa sau{" "}
            <span className="font-medium text-slate-900">
              {PROOF_RETENTION_DAYS} ngày
            </span>{" "}
            kể từ lúc tạo link (danh sách tên và số tiền đã nộp vẫn được giữ nguyên).
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang tạo link & phân tích mã QR...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Tạo link thu tiền ngay</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
