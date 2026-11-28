"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Info,
  Lock,
  Pencil,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import {
  formatProofRetentionRemaining,
  isProofExpired,
  PROOF_RETENTION_DAYS,
} from "@/lib/retention";
import {
  computeUnpaidMembers,
  formatElapsedSinceCreation,
  formatVND,
  sortByVietnameseLastName,
} from "@/lib/vietnamese";
import type { AdminSubmission, PublicFund } from "@/types/fund";
import { StatusBadge } from "./FundSummaryTable";
import { ModalDialog } from "./ModalDialog";

interface AdminFundClientProps {
  initialFund: PublicFund;
  initialSubmissions: AdminSubmission[];
  adminToken: string;
}

export function AdminFundClient({
  initialFund,
  initialSubmissions,
  adminToken,
}: AdminFundClientProps) {
  const [fund, setFund] = useState<PublicFund>(initialFund);
  const [submissions, setSubmissions] =
    useState<AdminSubmission[]>(initialSubmissions);
  const [copiedKey, setCopiedKey] = useState<
    "public" | "admin" | "unpaid" | null
  >(null);
  const [refreshing, setRefreshing] = useState(false);

  const [previewSubmission, setPreviewSubmission] =
    useState<AdminSubmission | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingAmount, setEditingAmount] = useState<string>("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const tableHeadingId = useId();

  const sortedSubmissions = useMemo(
    () => sortByVietnameseLastName(submissions, (s) => s.payer_name),
    [submissions]
  );

  const unpaidMembers = useMemo(
    () => computeUnpaidMembers(fund.expected_members, sortedSubmissions),
    [fund.expected_members, sortedSubmissions]
  );

  const totalCollected = useMemo(
    () => sortedSubmissions.reduce((sum, s) => sum + s.amount_paid, 0),
    [sortedSubmissions]
  );
  const needsReviewCount = useMemo(
    () =>
      sortedSubmissions.filter((s) => s.ai_status === "needs_review").length,
    [sortedSubmissions]
  );

  const targetTotal = fund.amount_per_person * fund.target_people;
  const progressPercent =
    targetTotal > 0
      ? Math.min(100, Math.round((totalCollected / targetTotal) * 100))
      : 0;

  const copyText = async (
    key: "public" | "admin" | "unpaid",
    value: string
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch(
        `/api/funds/${fund.slug}/admin?token=${encodeURIComponent(adminToken)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setFund(data.fund);
        setSubmissions(data.submissions);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleManualApprove = async (sub: AdminSubmission) => {
    setBusyId(sub.id);
    try {
      const res = await fetch(
        `/api/funds/${fund.slug}/submissions/${sub.id}?token=${encodeURIComponent(
          adminToken
        )}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ai_status: "manual_verified" }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        setSubmissions((prev) =>
          prev.map((item) => (item.id === sub.id ? data.submission : item))
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveAmount = async (sub: AdminSubmission) => {
    const parsed = Number(editingAmount.replace(/[^\d]/g, ""));
    if (!Number.isFinite(parsed) || parsed < 0) return;

    setBusyId(sub.id);
    try {
      const res = await fetch(
        `/api/funds/${fund.slug}/submissions/${sub.id}?token=${encodeURIComponent(
          adminToken
        )}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount_paid: Math.round(parsed),
            ai_status: "manual_verified",
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        setSubmissions((prev) =>
          prev.map((item) => (item.id === sub.id ? data.submission : item))
        );
        setEditingId(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (subId: string) => {
    setBusyId(subId);
    try {
      const res = await fetch(
        `/api/funds/${fund.slug}/submissions/${subId}?token=${encodeURIComponent(
          adminToken
        )}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setSubmissions((prev) => prev.filter((item) => item.id !== subId));
        setConfirmDeleteId(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const publicUrl = `${origin}/f/${fund.slug}`;
  const adminUrl = `${origin}/f/${fund.slug}/admin?token=${adminToken}`;

  return (
    <div className="min-h-screen bg-[#F8FAFC] bg-dot-pattern">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-900"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white shadow-xs">
                ₫
              </span>
              <span>tratienchotoi.vn</span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
              <Lock className="h-3 w-3 text-emerald-600" />
              Quản trị người thu
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/f/${fund.slug}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <span>Trang công khai</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              <span>Làm mới</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        {/* Top Summary + Share Links */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                {fund.title}
              </h1>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Mức thu: {formatVND(fund.amount_per_person)} / người · Mục tiêu{" "}
                {fund.target_people} người ({formatVND(targetTotal)})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyText("public", publicUrl)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98]"
              >
                {copiedKey === "public" ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Đã copy link nhóm</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy link gửi nhóm</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => copyText("admin", adminUrl)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                {copiedKey === "admin" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Đã copy link quản trị</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-slate-500" />
                    <span>Copy link quản trị</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-3">
              <div className="text-[11px] font-medium text-emerald-800">Đã thu được</div>
              <div className="mt-1 text-lg font-bold text-emerald-900 tabular-nums">
                {formatVND(totalCollected)}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-700 tabular-nums">
                {progressPercent}% mục tiêu ({formatVND(targetTotal)})
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <div className="text-[11px] text-[#6B7280]">Số người đã nộp</div>
              <div className="mt-1 text-lg font-semibold text-[#111111] tabular-nums">
                {sortedSubmissions.length} / {fund.target_people}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6B7280]">
                Tự xếp A–Z theo tên cuối
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <div className="text-[11px] text-[#6B7280]">Cần kiểm tra tay</div>
              <div
                className={`mt-1 text-lg font-semibold tabular-nums ${
                  needsReviewCount > 0 ? "text-[#D97706]" : "text-[#16A34A]"
                }`}
              >
                {needsReviewCount} lượt nộp
              </div>
              <div className="mt-0.5 text-[11px] text-[#6B7280]">
                {needsReviewCount > 0
                  ? "Bấm vào ảnh bill để đối chiếu"
                  : "Tất cả bill đều hợp lệ"}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2.5 text-xs text-[#4B5563]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7280]" />
            <span>
              {isProofExpired(fund.created_at) ? (
                <>
                  Ảnh minh chứng của đợt thu này đã{" "}
                  <span className="font-medium text-[#111111]">
                    tự động xóa sau {PROOF_RETENTION_DAYS} ngày
                  </span>{" "}
                  kể từ lúc tạo link để tiết kiệm dung lượng. Danh sách tên và số tiền đã nộp vẫn được giữ nguyên.
                </>
              ) : (
                <>
                  Lưu ý lưu trữ: Hệ thống tự động xóa ảnh minh chứng sau{" "}
                  <span className="font-medium text-[#111111]">
                    {PROOF_RETENTION_DAYS} ngày
                  </span>{" "}
                  kể từ lúc tạo link (hiện{" "}
                  <span className="font-medium text-[#111111]">
                    {formatProofRetentionRemaining(fund.created_at)}
                  </span>
                  ). Danh sách tên và số tiền đã nộp vẫn được giữ nguyên.
                </>
              )}
            </span>
          </div>
        </section>

        {/* Admin Submissions Table */}
        <section className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-3">
            <h2
              id={tableHeadingId}
              className="text-sm font-semibold text-[#111111]"
            >
              Chi tiết bill & duyệt thủ công ({sortedSubmissions.length})
            </h2>
            <span className="text-[11px] text-[#6B7280]">
              Ảnh minh chứng chỉ hiển thị trong trang quản trị này
            </span>
          </div>

          {sortedSubmissions.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-[#6B7280]">
              Chưa có ai nộp tiền. Hãy copy link gửi nhóm ở trên để bắt đầu thu.
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={tableHeadingId}
              className="overflow-x-auto"
            >
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#FAFAFA] text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
                    <th scope="col" className="w-10 px-4 py-2.5 tabular-nums">
                      #
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Họ tên
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      Số tiền
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      AI kiểm duyệt
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Ảnh bill
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      Thời gian
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {sortedSubmissions.map((sub, idx) => {
                    const isEditing = editingId === sub.id;
                    const isBusy = busyId === sub.id;

                    return (
                      <tr key={sub.id} className="hover:bg-[#FAFAFA]">
                        <td className="px-4 py-3 text-xs text-[#6B7280] tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#111111]">
                          {sub.payer_name}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={editingAmount}
                                onChange={(e) =>
                                  setEditingAmount(
                                    e.target.value.replace(/[^\d]/g, "")
                                  )
                                }
                                aria-label="Sửa số tiền"
                                className="w-24 rounded border border-[#111111] px-2 py-1 text-right text-xs font-medium tabular-nums"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSaveAmount(sub)}
                                className="rounded bg-[#111111] px-2 py-1 text-[11px] font-medium text-white"
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded border border-[#E5E7EB] px-2 py-1 text-[11px] text-[#6B7280]"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <span className="font-medium text-[#111111]">
                              {formatVND(sub.amount_paid)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <StatusBadge status={sub.ai_status} />
                            {sub.ai_note && (
                              <div className="max-w-xs text-[11px] text-[#6B7280]">
                                {sub.ai_note}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {sub.proof_url ? (
                            <button
                              type="button"
                              onClick={() => setPreviewSubmission(sub)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-medium text-[#111111] hover:bg-[#F3F4F6]"
                            >
                              <Eye className="h-3.5 w-3.5 text-[#6B7280]" />
                              <span>Xem bill</span>
                            </button>
                          ) : (
                            <span className="text-xs text-[#9CA3AF]">
                              Đã xóa (quá {PROOF_RETENTION_DAYS} ngày)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-[#6B7280] tabular-nums whitespace-nowrap">
                          {formatElapsedSinceCreation(
                            sub.submitted_after_seconds
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {sub.ai_status === "needs_review" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleManualApprove(sub)}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Duyệt
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditingId(sub.id);
                                setEditingAmount(String(sub.amount_paid));
                              }}
                              title="Sửa số tiền"
                              aria-label={`Sửa số tiền của ${sub.payer_name}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111111]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>

                            {confirmDeleteId === sub.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDelete(sub.id)}
                                  className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-700"
                                >
                                  Xác nhận xóa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-md border border-[#E5E7EB] px-2 py-1 text-[11px] text-[#6B7280]"
                                >
                                  Thôi
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(sub.id)}
                                title="Xóa lượt nộp"
                                aria-label={`Xóa lượt nộp của ${sub.payer_name}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#6B7280] hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {fund.expected_members.length > 0 && (
          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F3F4F6]">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#6B7280]" />
                <h3 className="text-sm font-semibold text-[#111111]">
                  Chưa nộp ({unpaidMembers.length})
                </h3>
              </div>
              {unpaidMembers.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      "unpaid",
                      `Danh sách chưa nộp (${unpaidMembers.length} người — ${formatVND(
                        fund.amount_per_person
                      )}/người):\n${unpaidMembers
                        .map((n, i) => `${i + 1}. ${n}`)
                        .join("\n")}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111111] hover:bg-[#F3F4F6]"
                >
                  {copiedKey === "unpaid" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                      <span>Đã copy danh sách</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy danh sách chưa nộp</span>
                    </>
                  )}
                </button>
              )}
            </div>
            {unpaidMembers.length === 0 ? (
              <p className="pt-3 text-xs font-medium text-[#16A34A]">
                Đã thu đủ danh sách thành viên.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {unpaidMembers.map((name) => (
                  <span
                    key={name}
                    className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs text-[#374151]"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      <ModalDialog
        open={Boolean(previewSubmission)}
        onClose={() => setPreviewSubmission(null)}
        title={
          previewSubmission
            ? `Ảnh bill — ${previewSubmission.payer_name}`
            : "Ảnh minh chứng"
        }
        maxWidthClass="max-w-lg"
      >
        {previewSubmission && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-2">
              {previewSubmission.proof_url ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewSubmission.proof_url}
                    alt={`Minh chứng chuyển khoản của ${previewSubmission.payer_name}`}
                    className="mx-auto max-h-[65vh] w-full object-contain"
                  />
                </>
              ) : (
                <div className="py-10 text-center text-xs text-[#6B7280]">
                  Ảnh minh chứng đã tự động xóa sau {PROOF_RETENTION_DAYS} ngày.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-1">
                <div className="font-medium text-[#111111] tabular-nums">
                  Số tiền ghi nhận: {formatVND(previewSubmission.amount_paid)}
                </div>
                {previewSubmission.ai_extracted_recipient && (
                  <div className="text-[#6B7280]">
                    Người nhận AI đọc được:{" "}
                    <span className="font-medium text-[#111111]">
                      {previewSubmission.ai_extracted_recipient}
                    </span>
                  </div>
                )}
                {previewSubmission.ai_note && (
                  <div className="text-[#6B7280]">
                    AI đánh giá: {previewSubmission.ai_note}
                  </div>
                )}
              </div>

              {previewSubmission.ai_status === "needs_review" && (
                <button
                  type="button"
                  onClick={async () => {
                    await handleManualApprove(previewSubmission);
                    setPreviewSubmission(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-3 py-2 text-xs font-medium text-white hover:bg-[#262626]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Duyệt lượt nộp này
                </button>
              )}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
