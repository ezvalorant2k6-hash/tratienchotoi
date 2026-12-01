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
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { compressImageFile } from "@/lib/image-compress";
import { authFetch } from "@/lib/supabase-browser";
import {
  formatDateTimeVN,
  formatVND,
  parseMemberContactsList,
} from "@/lib/vietnamese";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GoogleSheetConfigurator } from "@/components/GoogleSheetConfigurator";
import { MultiPhotoRosterInput } from "@/components/MultiPhotoRosterInput";
import type {
  FundMode,
  LocalSavedFund,
  MemberContactInput,
  PublicFund,
  SheetColumnConfig,
} from "@/types/fund";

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
  const [mode, setMode] = useState<FundMode>("fixed");
  const [title, setTitle] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [targetPeopleInput, setTargetPeopleInput] = useState("");
  const [description, setDescription] = useState("");
  const [expectedMembersRaw, setExpectedMembersRaw] = useState("");
  const [capitalSourceTab, setCapitalSourceTab] = useState<"sheet" | "manual">(
    "sheet"
  );
  const [sheetUrl, setSheetUrl] = useState("");
  const [sheetConfig, setSheetConfig] = useState<SheetColumnConfig | null>(null);
  const [sheetRowCount, setSheetRowCount] = useState(0);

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
  const parsedContacts = parseMemberContactsList(expectedMembersRaw);
  const parsedMembersCount = parsedContacts.length;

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

  const handleMembersExtracted = (
    extracted: string[],
    contacts?: MemberContactInput[]
  ) => {
    const incomingLines =
      contacts && contacts.length > 0
        ? contacts.map((c) => (c.email ? `${c.name} - ${c.email}` : c.name))
        : extracted;

    const mergedContacts = parseMemberContactsList(
      [expectedMembersRaw, incomingLines.join("\n")].filter(Boolean).join("\n")
    );
    const formattedLines = mergedContacts.map((c) =>
      c.email ? `${c.name} - ${c.email}` : c.name
    );
    setExpectedMembersRaw(formattedLines.join("\n"));

    if (
      mode === "fixed" &&
      !targetPeopleInput.trim() &&
      mergedContacts.length > 0
    ) {
      setTargetPeopleInput(String(mergedContacts.length));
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
    if (mode === "fixed") {
      if (numericAmount < 1000) {
        setError("Số tiền mỗi người cần từ 1.000đ trở lên.");
        return;
      }
      if (numericPeople < 1 || numericPeople > 1000) {
        setError("Tổng số người cần thu phải từ 1 đến 1.000.");
        return;
      }
    } else if (capitalSourceTab === "sheet" && sheetUrl.trim() && !sheetConfig) {
      setError('Vui lòng bấm "Kiểm tra Sheet" trước khi tạo link.');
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
      formData.append("mode", mode);
      formData.append("title", title.trim());
      formData.append(
        "amountPerPerson",
        String(mode === "fixed" ? numericAmount : 0)
      );
      formData.append(
        "targetPeople",
        String(mode === "fixed" ? numericPeople : parsedMembersCount)
      );
      formData.append("description", description.trim());
      if (mode === "capital" && capitalSourceTab === "sheet" && sheetConfig) {
        formData.append("sheetUrl", sheetUrl.trim());
        formData.append("sheetConfig", JSON.stringify(sheetConfig));
      } else {
        formData.append("expectedMembers", expectedMembersRaw);
        formData.append("memberContacts", JSON.stringify(parsedContacts));
      }
      formData.append("qrFile", compressedQr);

      const res = await authFetch("/api/funds", {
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
        mode: result.fund.mode,
        amountPerPerson: result.fund.amount_per_person,
        targetPeople: result.fund.target_people,
        createdAt: result.fund.created_at,
      });
      setRecentFunds(loadSavedFunds());
      setCreated(result);
      toast.success("Đã tạo link thu tiền thành công!");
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
      toast.success(
        type === "public" ? "Đã copy link công khai" : "Đã copy link quản trị"
      );
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      toast.error("Không thể copy tự động.");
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
        <div className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-6 shadow-lg shadow-black/25">
          <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  Đã tạo link thu tiền
                </span>
                {createdAtLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-[#091020] px-2.5 py-0.5 text-[11px] text-slate-400 tabular-nums">
                    <Calendar className="h-3 w-3 text-sky-400" />
                    Tạo lúc {createdAtLabel}
                  </span>
                )}
              </div>
              <h2 className="mt-2.5 text-lg font-semibold text-slate-100">
                {created.fund.title}
              </h2>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {created.fund.mode === "capital"
                  ? `Thu hồi vốn · ${created.fund.target_people} người`
                  : `${formatVND(created.fund.amount_per_person)} / người · ${
                      created.fund.target_people
                    } người (tổng ${formatVND(
                      created.fund.amount_per_person * created.fund.target_people
                    )})`}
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
                  className="w-full rounded-lg border border-slate-800 bg-[#091020] px-3 py-2 font-mono text-xs text-slate-100"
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

            <div className="rounded-xl border border-slate-800 bg-[#091020] p-4">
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
                  className="w-full rounded-lg border border-slate-800 bg-[#060B16] px-3 py-2 font-mono text-xs text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => copyLink("admin", adminUrl)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-[#16223A]"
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
            </div>
          </div>

          <div className="mt-5 flex justify-end border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={handleCreateAnother}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#091020] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-[#16223A] active:scale-[0.98]"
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
          className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 shadow-lg shadow-black/25"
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
                  className="rounded-xl border border-slate-800 bg-[#091020] px-3 py-2.5 transition hover:border-sky-400/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-slate-100">
                          {item.title}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            item.mode === "capital"
                              ? "border border-emerald-400/25 bg-emerald-500/15 text-emerald-300"
                              : "border border-sky-400/25 bg-sky-500/15 text-sky-300"
                          }`}
                        >
                          {item.mode === "capital" ? "Thu hồi vốn" : "Cố định"}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {item.mode === "capital"
                          ? `${item.targetPeople} người`
                          : `${formatVND(item.amountPerPerson)} × ${
                              item.targetPeople
                            } người`}
                        {item.createdAt
                          ? ` · ${formatDateTimeVN(item.createdAt)}`
                          : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={`/f/${item.slug}`}
                        className="rounded-md border border-slate-800 bg-[#0F172A] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#16223A]"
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
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-[#0F172A] text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[11px]">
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
                          className="rounded border border-slate-800 px-2 py-0.5 text-slate-300 hover:bg-[#16223A]"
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
        className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-5 shadow-xl shadow-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] space-y-6 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3.5">
          <h2 className="text-base font-semibold text-slate-50">
            Tạo link thu tiền mới
          </h2>
          <span className="text-[11px] text-slate-400">
            {mode === "capital"
              ? "Cộng nợ nhiều đợt · Trả linh hoạt"
              : "Chia đều cố định mỗi người"}
          </span>
        </div>

        {/* Bước 1: Thông tin cơ bản */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/20 text-[11px] font-bold text-sky-300">
              1
            </span>
            <span>Thông tin cơ bản</span>
          </div>

          <Tabs
            value={mode}
            onValueChange={(val) => {
              setMode(val === "capital" ? "capital" : "fixed");
              setError(null);
            }}
          >
            <TabsList className="bg-[#091020] border-slate-800">
              <TabsTrigger value="fixed" className="min-h-[42px]">
                <Users className="h-4 w-4" />
                <span>Thu quỹ cố định</span>
              </TabsTrigger>
              <TabsTrigger value="capital" className="min-h-[42px]">
                <Wallet className="h-4 w-4" />
                <span>Thu hồi vốn</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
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
            placeholder={
              mode === "capital"
                ? "VD: Thu hồi vốn Tháng 11 / Công nợ lô hàng"
                : "VD: Quỹ lớp tháng 11 / Tiền lẩu tối thứ 6"
            }
            className="mt-1.5 block w-full rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-base text-slate-100 placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>

        {mode === "fixed" && (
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
                className="mt-1.5 block w-full rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-base text-slate-100 tabular-nums placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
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
                className="mt-1.5 block w-full rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-base text-slate-100 tabular-nums placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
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
        )}

        {/* Bước 2: Ảnh mã QR nhận tiền */}
        <div className="space-y-2 border-t border-slate-800/80 pt-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/20 text-[11px] font-bold text-sky-300">
              2
            </span>
            <span>Ảnh mã QR nhận tiền</span>
            <span className="text-rose-400">*</span>
          </div>
          <label htmlFor={qrInputId} className="sr-only">
            Ảnh mã QR nhận tiền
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
                : "border-[#2A3B5E] bg-[#091020]/80 hover:border-sky-400/60"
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
                  {mode === "fixed" && numericAmount > 0 && (
                    <span className="absolute top-1.5 right-1.5 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums shadow-xs">
                      {formatVND(numericAmount)}
                    </span>
                  )}
                </div>
                <label
                  htmlFor={qrInputId}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#16223A]"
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

        {/* Bước 3: Danh sách tên & Ghi chú */}
        <div className="space-y-3 border-t border-slate-800/80 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/20 text-[11px] font-bold text-sky-300">
                3
              </span>
              <span>Danh sách tên &amp; Ghi chú</span>
            </div>

            {mode === "capital" && (
              <div className="inline-flex rounded-xl border border-slate-800 bg-[#091020] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCapitalSourceTab("sheet")}
                  className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                    capitalSourceTab === "sheet"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Google Sheet (Tự động)
                </button>
                <button
                  type="button"
                  onClick={() => setCapitalSourceTab("manual")}
                  className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                    capitalSourceTab === "manual"
                      ? "bg-sky-500/20 text-sky-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Nhập tay / Ảnh AI
                </button>
              </div>
            )}
          </div>

        {mode === "capital" && capitalSourceTab === "sheet" ? (
          <GoogleSheetConfigurator
            initialUrl={sheetUrl}
            initialConfig={sheetConfig}
            onChange={({ sheetUrl: nextUrl, sheetConfig: nextCfg, totalValidRows }) => {
              setSheetUrl(nextUrl);
              setSheetConfig(nextCfg);
              setSheetRowCount(totalValidRows);
              if (error) setError(null);
            }}
          />
        ) : (
        <div className="rounded-xl border border-slate-800 bg-[#091020] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={membersTextareaId}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-200"
            >
              <Users className="h-4 w-4 text-sky-400" />
              <span>
                {mode === "capital"
                  ? "Danh sách người cần thu"
                  : "Danh sách thành viên"}
                {parsedMembersCount > 0 ? ` (${parsedMembersCount} người)` : ""}
              </span>
            </label>

            {mode === "fixed" &&
              parsedMembersCount > 0 &&
              numericPeople !== parsedMembersCount && (
                <button
                  type="button"
                  onClick={() =>
                    setTargetPeopleInput(String(parsedMembersCount))
                  }
                  className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/20 tabular-nums cursor-pointer"
                >
                  Đặt số người = {parsedMembersCount}
                </button>
              )}
          </div>

          <MultiPhotoRosterInput
            maxImages={5}
            onMembersExtracted={handleMembersExtracted}
          />

          <textarea
            id={membersTextareaId}
            name="expectedMembers"
            rows={4}
            value={expectedMembersRaw}
            onChange={(e) => setExpectedMembersRaw(e.target.value)}
            placeholder={
              mode === "capital"
                ? "Nhập tên (kèm Gmail nếu có), mỗi dòng 1 người:\nNguyễn Văn An - an@gmail.com\nTrần Thị Bình"
                : "Nhập mỗi người 1 dòng hoặc dùng AI lọc ảnh ở trên:\nNguyễn Văn An\nTrần Thị Bình"
            }
            className="block w-full rounded-xl border border-slate-800 bg-[#060B16] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>
        )}
        {mode === "capital" && capitalSourceTab === "sheet" && sheetRowCount > 0 && (
          <p className="text-[11px] text-emerald-300">
            Sẵn sàng nạp {sheetRowCount} dòng vận đơn ngay khi bấm tạo link.
          </p>
        )}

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
            className="mt-1.5 block w-full rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-base text-slate-100 placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>
        </div>

        <Button
          type="submit"
          disabled={submitting}
          size="lg"
          className="w-full"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang tạo link...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>
                {mode === "capital"
                  ? "Tạo link thu hồi vốn"
                  : "Tạo link thu tiền ngay"}
              </span>
            </>
          )}
        </Button>
      </form>
    </div>
  );
}
