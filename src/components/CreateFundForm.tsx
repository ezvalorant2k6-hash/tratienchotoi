"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  Lock,
  Plus,
  ScanText,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { compressImageFile } from "@/lib/image-compress";
import {
  formatDateTimeVN,
  formatVND,
  parseMemberList,
} from "@/lib/vietnamese";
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

function removeFundLocally(slug: string) {
  if (typeof window === "undefined") return;
  const updated = loadSavedFunds().filter((f) => f.slug !== slug);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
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
  const [expectedMembersRaw, setExpectedMembersRaw] = useState("");

  const [extractingMembers, setExtractingMembers] = useState(false);
  const [membersExtractError, setMembersExtractError] = useState<string | null>(
    null
  );
  const [membersExtractCount, setMembersExtractCount] = useState<number | null>(
    null
  );

  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrPreview, setQrPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedResult | null>(null);
  const [copiedField, setCopiedField] = useState<"public" | "admin" | null>(
    null
  );
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(
    null
  );
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);
  const [recentError, setRecentError] = useState<string | null>(null);

  const titleId = useId();
  const amountId = useId();
  const peopleId = useId();
  const descId = useId();
  const qrInputId = useId();
  const membersTextareaId = useId();
  const membersPhotoInputId = useId();

  const titleRef = useRef<HTMLInputElement | null>(null);
  const membersPhotoRef = useRef<HTMLInputElement | null>(null);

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

  const handleExtractMembersFromPhoto = async (file: File | null) => {
    if (!file || extractingMembers) return;
    if (!file.type.startsWith("image/")) {
      setMembersExtractError("Vui lòng chọn tệp ảnh danh sách.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMembersExtractError("Ảnh không được vượt quá 10MB.");
      return;
    }

    setExtractingMembers(true);
    setMembersExtractError(null);
    setMembersExtractCount(null);

    try {
      const compressed = await compressImageFile(file, {
        maxDimension: 1600,
        quality: 0.88,
      });

      const body = new FormData();
      body.append("imageFile", compressed);

      const res = await fetch("/api/extract-members", {
        method: "POST",
        body,
      });
      const data = await res.json();

      if (!res.ok) {
        setMembersExtractError(
          data.error || "Không thể đọc danh sách từ ảnh này."
        );
        return;
      }

      const extracted = Array.isArray(data.members)
        ? (data.members as string[])
        : [];
      const merged = parseMemberList(
        [expectedMembersRaw, extracted.join("\n")].filter(Boolean).join("\n")
      );

      setExpectedMembersRaw(merged.join("\n"));
      setMembersExtractCount(extracted.length);

      if (!targetPeopleInput.trim() && merged.length > 0) {
        setTargetPeopleInput(String(merged.length));
      }
    } catch {
      setMembersExtractError("Lỗi kết nối khi đọc ảnh danh sách.");
    } finally {
      setExtractingMembers(false);
      if (membersPhotoRef.current) {
        membersPhotoRef.current.value = "";
      }
    }
  };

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
    setMembersExtractCount(null);
    setMembersExtractError(null);
    if (qrPreview) URL.revokeObjectURL(qrPreview);
    setQrFile(null);
    setQrPreview(null);
    setError(null);
  };

  const handleDeleteRecentFund = async (item: LocalSavedFund) => {
    if (deletingSlug) return;
    setDeletingSlug(item.slug);
    setRecentError(null);
    try {
      const res = await fetch(
        `/api/funds/${item.slug}?token=${encodeURIComponent(item.adminToken)}`,
        { method: "DELETE" }
      );
      if (res.ok || res.status === 404) {
        removeFundLocally(item.slug);
        setRecentFunds((prev) => prev.filter((f) => f.slug !== item.slug));
        setConfirmDeleteSlug(null);
        return;
      }
      const data = await res.json().catch(() => ({}));
      setRecentError(
        data.error || "Không thể xóa đợt thu này. Vui lòng thử lại."
      );
    } catch {
      setRecentError("Lỗi kết nối máy chủ khi xóa đợt thu.");
    } finally {
      setDeletingSlug(null);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  if (created) {
    const publicUrl = `${origin}/f/${created.slug}`;
    const adminUrl = `${origin}/f/${created.slug}/admin?token=${created.adminToken}`;
    const createdAtLabel = formatDateTimeVN(created.fund.created_at);

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-[#1E2D4A] bg-[#0F172A]/95 p-6 shadow-lg shadow-black/25">
          <div className="flex items-start justify-between gap-4 border-b border-[#1E2D4A] pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  Đã tạo link thu tiền
                </span>
                {createdAtLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#1E2D4A] bg-[#0B1221] px-2.5 py-0.5 text-[11px] text-slate-400 tabular-nums">
                    <Calendar className="h-3 w-3 text-sky-400" />
                    Tạo lúc {createdAtLabel}
                  </span>
                )}
              </div>
              <h2 className="mt-2.5 text-lg font-semibold text-slate-100">
                {created.fund.title}
              </h2>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {formatVND(created.fund.amount_per_person)} / người ·{" "}
                {created.fund.target_people} người (tổng{" "}
                {formatVND(
                  created.fund.amount_per_person * created.fund.target_people
                )}
                )
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  1. Link công khai
                </span>
                <Link
                  href={`/f/${created.slug}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:underline"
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
                  className="w-full rounded-lg border border-[#1E2D4A] bg-[#0B1221] px-3 py-2 font-mono text-xs text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => copyLink("public", publicUrl)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-sky-500 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:from-blue-500 hover:to-sky-400 active:scale-[0.98]"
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

            <div className="rounded-xl border border-[#1E2D4A] bg-[#0B1221] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Lock className="h-3.5 w-3.5 text-slate-400" />
                  2. Link quản trị bí mật
                </span>
                <Link
                  href={`/f/${created.slug}/admin?token=${created.adminToken}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:underline"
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
                  className="w-full rounded-lg border border-[#1E2D4A] bg-[#070D19] px-3 py-2 font-mono text-xs text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => copyLink("admin", adminUrl)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#1E2D4A] bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-[#16223A]"
                >
                  {copiedField === "admin" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Đã copy</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Nên copy lưu lại để xem bill và quản lý trên thiết bị khác.
              </p>
            </div>
          </div>

          <div className="mt-5 flex justify-end border-t border-[#1E2D4A] pt-4">
            <button
              type="button"
              onClick={handleCreateAnother}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2D4A] bg-[#0B1221] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-[#16223A] active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" />
              Tạo đợt thu mới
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
          className="rounded-2xl border border-[#1E2D4A] bg-[#0F172A]/95 p-4 shadow-lg shadow-black/25"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Đợt thu gần đây
            </h2>
          </div>
          {recentError && (
            <div
              role="alert"
              className="mb-2.5 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{recentError}</span>
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {recentFunds.slice(0, 4).map((item) => {
              const isConfirming = confirmDeleteSlug === item.slug;
              const isDeleting = deletingSlug === item.slug;

              return (
                <div
                  key={item.slug}
                  className="rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3 py-2.5 transition hover:border-sky-400/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-slate-100">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {formatVND(item.amountPerPerson)} × {item.targetPeople} người
                        {item.createdAt ? ` · ${formatDateTimeVN(item.createdAt)}` : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={`/f/${item.slug}`}
                        className="rounded-md border border-[#1E2D4A] bg-[#0F172A] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#16223A]"
                      >
                        Công khai
                      </Link>
                      <Link
                        href={`/f/${item.slug}/admin?token=${item.adminToken}`}
                        className="rounded-md bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
                      >
                        Quản trị
                      </Link>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => {
                          setRecentError(null);
                          setConfirmDeleteSlug(isConfirming ? null : item.slug);
                        }}
                        title="Xóa đợt thu"
                        aria-label={`Xóa đợt thu ${item.title}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#1E2D4A] bg-[#0F172A] text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2D4A] pt-2 text-[11px]">
                      <span className="text-rose-300">
                        Xóa link, ảnh QR và toàn bộ lượt nộp?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDeleteRecentFund(item)}
                          className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 font-medium text-white hover:bg-rose-500 disabled:opacity-60"
                        >
                          {isDeleting ? "Đang xóa..." : "Xóa vĩnh viễn"}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteSlug(null)}
                          className="rounded border border-[#1E2D4A] px-2 py-0.5 text-slate-300 hover:bg-[#16223A]"
                        >
                          Hủy
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-[#1E2D4A] bg-[#0F172A]/95 p-6 shadow-lg shadow-black/25 space-y-5"
      >
        <div className="border-b border-[#1E2D4A] pb-3.5">
          <h2 className="text-base font-semibold text-slate-100">
            Tạo link thu tiền mới
          </h2>
        </div>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label
            htmlFor={titleId}
            className="block text-sm font-medium text-slate-200"
          >
            Tiêu đề đợt thu <span className="text-rose-400">*</span>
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
            className="mt-1.5 block w-full rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3.5 py-2.5 text-base text-slate-100 placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={amountId}
              className="block text-sm font-medium text-slate-200"
            >
              Số tiền mỗi người (VND) <span className="text-rose-400">*</span>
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
              className="mt-1.5 block w-full rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3.5 py-2.5 text-base text-slate-100 tabular-nums placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
            />
            {numericAmount > 0 && (
              <div className="mt-1 text-xs text-slate-400 tabular-nums">
                Hiển thị:{" "}
                <span className="font-semibold text-sky-300">
                  {formatVND(numericAmount)}
                </span>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor={peopleId}
              className="block text-sm font-medium text-slate-200"
            >
              Tổng số người cần thu <span className="text-rose-400">*</span>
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
              className="mt-1.5 block w-full rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3.5 py-2.5 text-base text-slate-100 tabular-nums placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
            />
            {totalTarget > 0 && (
              <div className="mt-1 text-xs text-slate-400 tabular-nums">
                Tổng quỹ:{" "}
                <span className="font-semibold text-slate-100">
                  {formatVND(totalTarget)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* QR Upload */}
        <div>
          <label
            htmlFor={qrInputId}
            className="block text-sm font-medium text-slate-200"
          >
            Ảnh mã QR nhận tiền <span className="text-rose-400">*</span>
          </label>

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
                ? "border-sky-400 bg-sky-500/10"
                : "border-[#2A3B5E] bg-[#0B1221]/80 hover:border-sky-400/60"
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
              <div className="flex items-center gap-4">
                <div className="relative w-28 shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-white p-1.5 shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrPreview}
                    alt="Xem trước ảnh mã QR"
                    className="aspect-square w-full object-contain"
                  />
                  {numericAmount > 0 && (
                    <span className="absolute top-1.5 right-1.5 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums shadow-xs">
                      {formatVND(numericAmount)}
                    </span>
                  )}
                </div>
                <label
                  htmlFor={qrInputId}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#1E2D4A] bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#16223A]"
                >
                  Đổi ảnh QR khác
                </label>
              </div>
            ) : (
              <label
                htmlFor={qrInputId}
                className="flex cursor-pointer flex-col items-center justify-center gap-2 py-4 text-center"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-sky-400/30 bg-sky-500/10 text-sky-400">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-slate-100">
                  Chọn, kéo thả hoặc dán (Ctrl+V) ảnh mã QR
                </div>
              </label>
            )}
          </div>
        </div>

        {/* Member Roster Section (Manual or AI Image Extraction) */}
        <div className="rounded-xl border border-[#1E2D4A] bg-[#0B1221] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={membersTextareaId}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-200"
            >
              <Users className="h-4 w-4 text-sky-400" />
              <span>
                Danh sách thành viên
                {parsedMembersCount > 0 ? ` (${parsedMembersCount} người)` : ""}
              </span>
            </label>

            <div className="flex items-center gap-2">
              {parsedMembersCount > 0 && numericPeople !== parsedMembersCount && (
                <button
                  type="button"
                  onClick={() =>
                    setTargetPeopleInput(String(parsedMembersCount))
                  }
                  className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/20 tabular-nums"
                >
                  Đặt số người = {parsedMembersCount}
                </button>
              )}

              <input
                ref={membersPhotoRef}
                id={membersPhotoInputId}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) =>
                  handleExtractMembersFromPhoto(e.target.files?.[0] ?? null)
                }
              />
              <label
                htmlFor={membersPhotoInputId}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25 ${
                  extractingMembers ? "pointer-events-none opacity-60" : ""
                }`}
              >
                {extractingMembers ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>AI đang đọc ảnh...</span>
                  </>
                ) : (
                  <>
                    <ScanText className="h-3.5 w-3.5" />
                    <span>Đọc từ ảnh danh sách (AI)</span>
                  </>
                )}
              </label>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Người nộp sẽ chọn đúng tên mình từ danh sách này. Nếu tải ảnh lên, vui lòng gửi ảnh nhìn rõ tên các thành viên để AI đọc chính xác.
          </p>

          {membersExtractError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{membersExtractError}</span>
            </div>
          )}

          {membersExtractCount !== null && !membersExtractError && (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>
                Đã đọc {membersExtractCount} tên từ ảnh — kiểm tra lại bên dưới nếu cần chỉnh sửa.
              </span>
            </div>
          )}

          <textarea
            id={membersTextareaId}
            name="expectedMembers"
            rows={4}
            value={expectedMembersRaw}
            onChange={(e) => setExpectedMembersRaw(e.target.value)}
            placeholder={"Nhập mỗi người 1 dòng hoặc dùng nút đọc từ ảnh ở trên:\nNguyễn Văn An\nTrần Thị Bình\nLê Hoàng Cường"}
            className="block w-full rounded-xl border border-[#1E2D4A] bg-[#070D19] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>

        <div>
          <label
            htmlFor={descId}
            className="block text-sm font-medium text-slate-200"
          >
            Ghi chú chuyển khoản (tùy chọn)
          </label>
          <input
            id={descId}
            name="description"
            type="text"
            maxLength={240}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="VD: Nội dung CK: Tên + Quy lop T11"
            className="mt-1.5 block w-full rounded-xl border border-[#1E2D4A] bg-[#0B1221] px-3.5 py-2.5 text-base text-slate-100 placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-950/50 transition hover:from-blue-500 hover:to-sky-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang tạo link thu tiền...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>Tạo link thu tiền ngay</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
