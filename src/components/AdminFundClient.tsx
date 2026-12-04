"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  History,
  ImagePlus,
  Info,
  Loader2,
  Lock,
  Pencil,
  ReceiptText,
  RefreshCw,
  Settings,
  Trash2,
  Users,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { compressImageFile } from "@/lib/image-compress";
import { authFetch } from "@/lib/supabase-browser";
import {
  formatProofRetentionRemaining,
  isProofExpired,
  PROOF_RETENTION_DAYS,
} from "@/lib/retention";
import {
  computeUnpaidMembers,
  countPaidPeople,
  formatDateTimeVN,
  formatElapsedSinceCreation,
  formatVND,
  sortByVietnameseLastName,
  splitSubmissionPayers,
} from "@/lib/vietnamese";
import type {
  AdminSubmission,
  AiStatus,
  CapitalDebtLog,
  CapitalMemberSummary,
  FundAuditLog,
  PublicFund,
} from "@/types/fund";
import { NumberTicker } from "@/components/magic/NumberTicker";
import { AdminAuditLogModal } from "./AdminAuditLogModal";
import { AdminCapitalPanel } from "./AdminCapitalPanel";
import { StatusBadge } from "./FundSummaryTable";
import { ModalDialog } from "./ModalDialog";
import { AdminAccessModal } from "./AdminAccessModal";
import { AuthButton } from "./AuthButton";
import { ThemeToggle } from "./ThemeToggle";

interface AdminFundClientProps {
  initialFund: PublicFund;
  initialSubmissions: AdminSubmission[];
  initialCapitalMembers?: CapitalMemberSummary[];
  initialDebtLogs?: CapitalDebtLog[];
  initialAuditLogs?: FundAuditLog[];
  adminToken: string;
}

export function AdminFundClient({
  initialFund,
  initialSubmissions,
  initialCapitalMembers = [],
  initialDebtLogs = [],
  initialAuditLogs = [],
  adminToken,
}: AdminFundClientProps) {
  const [fund, setFund] = useState<PublicFund>(initialFund);
  const [submissions, setSubmissions] =
    useState<AdminSubmission[]>(initialSubmissions);
  const [capitalMembers, setCapitalMembers] = useState<CapitalMemberSummary[]>(
    initialCapitalMembers
  );
  const [debtLogs, setDebtLogs] = useState<CapitalDebtLog[]>(initialDebtLogs);
  const [auditLogs, setAuditLogs] = useState<FundAuditLog[]>(initialAuditLogs);
  const [auditLogOpen, setAuditLogOpen] = useState(false);
  const [adminsOpen, setAdminsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTitle, setSettingsTitle] = useState(initialFund.title);
  const [settingsDesc, setSettingsDesc] = useState(initialFund.description ?? "");
  const [settingsQrFile, setSettingsQrFile] = useState<File | null>(null);
  const [settingsQrPreview, setSettingsQrPreview] = useState<string | null>(
    null
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const isCapitalMode = fund.mode === "capital";
  const [activeTab, setActiveTab] = useState<"capital" | "submissions">(
    "capital"
  );
  const sheetActionsRef = useRef<{
    syncNow: () => void;
    openConfig: () => void;
  } | null>(null);
  const [sheetSyncing, setSheetSyncing] = useState(false);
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
  const [deleteFundOpen, setDeleteFundOpen] = useState(false);
  const [deletingFund, setDeletingFund] = useState(false);
  const [deleteFundError, setDeleteFundError] = useState<string | null>(null);

  const router = useRouter();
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
  const paidPeopleCount = useMemo(
    () => countPaidPeople(sortedSubmissions),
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

  const hasPendingVerification = useMemo(
    () => sortedSubmissions.some((s) => s.ai_status === "pending"),
    [sortedSubmissions]
  );

  // Tự động cập nhật bảng quản trị khi có lượt nộp đang được đối chiếu ngầm
  useEffect(() => {
    if (!hasPendingVerification) return;

    let attempts = 0;
    const maxAttempts = 12;
    const interval = setInterval(async () => {
      attempts += 1;
      try {
        const res = await authFetch(
          `/api/funds/${fund.slug}/admin?token=${encodeURIComponent(
            adminToken
          )}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          setFund(data.fund);
          setSubmissions(data.submissions);
          if (Array.isArray(data.capitalMembers)) {
            setCapitalMembers(data.capitalMembers);
          }
          if (Array.isArray(data.debtLogs)) {
            setDebtLogs(data.debtLogs);
          }
          if (Array.isArray(data.auditLogs)) {
            setAuditLogs(data.auditLogs);
          }
        }
      } catch {
        // Ignore transient poll errors
      }
      if (attempts >= maxAttempts) {
        clearInterval(interval);
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [hasPendingVerification, fund.slug, adminToken]);

  const copyText = async (
    key: "public" | "admin" | "unpaid",
    value: string
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success("Đã copy vào bộ nhớ tạm");
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast.error("Không thể copy tự động.");
    }
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await authFetch(
        `/api/funds/${fund.slug}/admin?token=${encodeURIComponent(adminToken)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setFund(data.fund);
        setSubmissions(data.submissions);
        if (Array.isArray(data.capitalMembers)) {
          setCapitalMembers(data.capitalMembers);
        }
        if (Array.isArray(data.debtLogs)) {
          setDebtLogs(data.debtLogs);
        }
        if (Array.isArray(data.auditLogs)) {
          setAuditLogs(data.auditLogs);
        }
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleUndoSubmissionPatch = async (
    subId: string,
    snapshot: { amount_paid: number; ai_status: AiStatus; ai_note: string | null }
  ) => {
    try {
      const res = await authFetch(
        `/api/funds/${fund.slug}/submissions/${subId}?token=${encodeURIComponent(
          adminToken
        )}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...snapshot, is_undo: true }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        setSubmissions((prev) =>
          prev.map((item) => (item.id === subId ? data.submission : item))
        );
        if (Array.isArray(data.auditLogs)) {
          setAuditLogs(data.auditLogs);
        }
        if (isCapitalMode) await handleRefresh();
        toast.success("Đã hoàn tác thao tác trước đó");
      }
    } catch {
      toast.error("Không thể hoàn tác lúc này.");
    }
  };

  const handleRestoreSubmission = async (subId: string, payerName: string) => {
    try {
      const res = await authFetch(
        `/api/funds/${fund.slug}/submissions/${subId}/restore?token=${encodeURIComponent(
          adminToken
        )}`,
        { method: "POST" }
      );
      if (res.ok) {
        const data = await res.json();
        setSubmissions((prev) =>
          sortByVietnameseLastName(
            [...prev, data.submission as AdminSubmission],
            (s) => s.payer_name
          )
        );
        if (Array.isArray(data.auditLogs)) {
          setAuditLogs(data.auditLogs);
        }
        if (isCapitalMode) await handleRefresh();
        toast.success(`Đã khôi phục bill của ${payerName}`);
      }
    } catch {
      toast.error("Không thể khôi phục lượt nộp.");
    }
  };

  const handleManualApprove = async (sub: AdminSubmission) => {
    setBusyId(sub.id);
    try {
      const res = await authFetch(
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
        if (Array.isArray(data.auditLogs)) {
          setAuditLogs(data.auditLogs);
        }
        if (isCapitalMode) await handleRefresh();
        toast.success(`Đã duyệt bill của ${sub.payer_name}`, {
          duration: 5000,
          action: data.previousSnapshot
            ? {
                label: "Hoàn tác",
                onClick: () => {
                  void handleUndoSubmissionPatch(sub.id, data.previousSnapshot);
                },
              }
            : undefined,
        });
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
      const res = await authFetch(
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
        if (Array.isArray(data.auditLogs)) {
          setAuditLogs(data.auditLogs);
        }
        if (isCapitalMode) await handleRefresh();
        toast.success("Đã cập nhật số tiền thực nhận", {
          duration: 5000,
          action: data.previousSnapshot
            ? {
                label: "Hoàn tác",
                onClick: () => {
                  void handleUndoSubmissionPatch(sub.id, data.previousSnapshot);
                },
              }
            : undefined,
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (subId: string) => {
    setBusyId(subId);
    try {
      const res = await authFetch(
        `/api/funds/${fund.slug}/submissions/${subId}?token=${encodeURIComponent(
          adminToken
        )}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        const data = await res.json();
        const payerName = (data.payerName as string) || "người nộp";
        setSubmissions((prev) => prev.filter((item) => item.id !== subId));
        setConfirmDeleteId(null);
        if (Array.isArray(data.auditLogs)) {
          setAuditLogs(data.auditLogs);
        }
        if (isCapitalMode) await handleRefresh();
        toast.success(`Đã xóa bill của ${payerName}`, {
          duration: 5000,
          action: {
            label: "Hoàn tác",
            onClick: () => {
              void handleRestoreSubmission(subId, payerName);
            },
          },
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const openSettingsModal = () => {
    setSettingsTitle(fund.title);
    setSettingsDesc(fund.description ?? "");
    if (settingsQrPreview) URL.revokeObjectURL(settingsQrPreview);
    setSettingsQrFile(null);
    setSettingsQrPreview(null);
    setSettingsOpen(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    if (!settingsTitle.trim()) {
      toast.error("Tiêu đề không được để trống.");
      return;
    }

    setSavingSettings(true);
    try {
      const body = new FormData();
      body.append("title", settingsTitle.trim());
      body.append("description", settingsDesc.trim());
      if (settingsQrFile) {
        const compressedQr = await compressImageFile(settingsQrFile, {
          maxDimension: 960,
          quality: 0.85,
        });
        body.append("qrFile", compressedQr);
      }

      const res = await authFetch(
        `/api/funds/${fund.slug}?token=${encodeURIComponent(adminToken)}`,
        {
          method: "PATCH",
          body,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể cập nhật cài đặt.");
      }

      setFund(data.fund);
      if (Array.isArray(data.auditLogs)) {
        setAuditLogs(data.auditLogs);
      }
      if (settingsQrPreview) URL.revokeObjectURL(settingsQrPreview);
      setSettingsQrFile(null);
      setSettingsQrPreview(null);
      setSettingsOpen(false);
      toast.success("Đã cập nhật thông tin đợt thu");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Lỗi khi cập nhật đợt thu."
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteFund = async () => {
    if (deletingFund) return;
    setDeletingFund(true);
    setDeleteFundError(null);
    try {
      const res = await authFetch(
        `/api/funds/${fund.slug}?token=${encodeURIComponent(adminToken)}`,
        { method: "DELETE" }
      );
      if (!res.ok && res.status !== 404) {
        const data = await res.json().catch(() => ({}));
        setDeleteFundError(
          data.error || "Không thể xóa đợt thu lúc này. Vui lòng thử lại."
        );
        return;
      }

      try {
        const raw = window.localStorage.getItem("tratienchotoi_my_funds");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const next = parsed.filter(
              (f: { slug?: string }) => f?.slug !== fund.slug
            );
            window.localStorage.setItem(
              "tratienchotoi_my_funds",
              JSON.stringify(next)
            );
          }
        }
      } catch {
        // Ignore storage errors
      }

      setDeleteFundOpen(false);
      router.push("/");
    } catch {
      setDeleteFundError("Lỗi kết nối máy chủ khi xóa đợt thu.");
    } finally {
      setDeletingFund(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const publicUrl = `${origin}/f/${fund.slug}`;
  const adminUrl = `${origin}/f/${fund.slug}/admin?token=${adminToken}`;

  const capitalTotals = useMemo(() => {
    let totalDebt = 0;
    let totalPaid = 0;
    let totalRemaining = 0;
    for (const m of capitalMembers) {
      totalDebt += m.total_debt;
      totalPaid += m.paid_amount;
      totalRemaining += m.remaining_debt;
    }
    return { totalDebt, totalPaid, totalRemaining };
  }, [capitalMembers]);

  const createdAtLabel = useMemo(
    () => formatDateTimeVN(fund.created_at),
    [fund.created_at]
  );

  return (
    <div className="min-h-dvh bg-[#060B16] bg-dot-pattern">
      <header className="border-b border-slate-800/80 bg-[#091020]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-100"
            >
              <Image
                src="/mascot-cat.png"
                alt="tratienchotoi.vn"
                width={28}
                height={28}
                className="h-7 w-7 rounded-lg border border-sky-400/30 object-cover shadow-xs"
              />
              <span>tratienchotoi.vn</span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
              <Lock className="h-3 w-3 text-sky-400" />
              Quản trị
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAuditLogOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F172A] px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-sky-400/40 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
            >
              <History className="h-3.5 w-3.5 text-sky-400" />
              <span>Nhật ký</span>
              {auditLogs.length > 0 && (
                <span className="rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 tabular-nums">
                  {auditLogs.length}
                </span>
              )}
            </button>
            <Link
              href={`/f/${fund.slug}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F172A] px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              <span>Trang công khai</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              title="Làm mới"
              aria-label="Làm mới"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F172A] px-3 py-2 text-xs font-medium text-slate-300 transition-colors duration-200 hover:bg-[#131D33] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
            <ThemeToggle />
            <AuthButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:py-6">
        <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
          {/* Cột trái Sticky: Tổng quan, KPI, Link & Google Sheet */}
          <aside className="space-y-4 lg:sticky lg:top-6">
            <section className="space-y-4 rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-4 sm:p-5 shadow-xl shadow-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <div className="space-y-1.5">
                <h1 className="text-lg font-semibold tracking-tight text-slate-50">
                  {fund.title}
                </h1>
                <p className="text-xs text-slate-400 tabular-nums">
                  {isCapitalMode
                    ? `Chế độ Thu hồi vốn · ${capitalMembers.length} người`
                    : `Mức thu: ${formatVND(fund.amount_per_person)} / người · Mục tiêu ${fund.target_people} người (${formatVND(targetTotal)})`}
                </p>
                {createdAtLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-[#091020] px-2.5 py-0.5 text-[11px] text-slate-400 tabular-nums">
                    <Calendar className="h-3 w-3 text-sky-400" />
                    Tạo lúc {createdAtLabel}
                  </span>
                )}
              </div>

              {isCapitalMode ? (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5">
                    <div className="text-[11px] font-medium text-amber-300">
                      Còn phải thu
                    </div>
                    <div className="mt-1 text-2xl font-bold tracking-tight text-slate-50 tabular-nums">
                      <NumberTicker
                        value={capitalTotals.totalRemaining}
                        formatValue={formatVND}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-slate-800 bg-[#091020] p-3">
                      <div className="text-[11px] text-slate-400">
                        Đã thu hồi
                      </div>
                      <div className="mt-1 text-base font-bold tracking-tight text-emerald-300 tabular-nums">
                        <NumberTicker
                          value={capitalTotals.totalPaid}
                          formatValue={formatVND}
                        />
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#091020] p-3">
                      <div className="text-[11px] text-slate-400">
                        Tổng vốn giao
                      </div>
                      <div className="mt-1 text-base font-bold tracking-tight text-slate-100 tabular-nums">
                        <NumberTicker
                          value={capitalTotals.totalDebt}
                          formatValue={formatVND}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3.5">
                    <div className="text-[11px] font-medium text-sky-300">
                      Đã thu được
                    </div>
                    <div className="mt-1 text-2xl font-bold tracking-tight text-slate-50 tabular-nums">
                      <NumberTicker
                        value={totalCollected}
                        formatValue={formatVND}
                      />
                    </div>
                    <div className="mt-0.5 text-[11px] text-sky-300/80 tabular-nums">
                      {progressPercent}% mục tiêu ({formatVND(targetTotal)})
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-slate-800 bg-[#091020] p-3">
                      <div className="text-[11px] text-slate-400">Đã nộp</div>
                      <div className="mt-1 text-base font-bold tracking-tight text-slate-100 tabular-nums">
                        {paidPeopleCount} / {fund.target_people}
                      </div>
                      {paidPeopleCount !== sortedSubmissions.length && (
                        <div className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                          {sortedSubmissions.length} lượt gửi bill
                        </div>
                      )}
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#091020] p-3">
                      <div className="text-[11px] text-slate-400">
                        Cần kiểm tra
                      </div>
                      <div
                        className={`mt-1 text-base font-bold tracking-tight tabular-nums ${
                          needsReviewCount > 0
                            ? "text-amber-300"
                            : "text-emerald-300"
                        }`}
                      >
                        {needsReviewCount} lượt
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => copyText("public", publicUrl)}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-colors duration-200 hover:from-blue-500 hover:to-sky-400 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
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
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-slate-600 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
                >
                  {copiedKey === "admin" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Đã copy link quản trị</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                      <span>Copy link quản trị</span>
                    </>
                  )}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdminsOpen(true)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#091020] px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-emerald-400/40 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
                  >
                    <UsersRound className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Quản trị viên</span>
                  </button>
                  <button
                    type="button"
                    onClick={openSettingsModal}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-[#091020] px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-slate-600 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5 text-sky-400" />
                    <span>Cài đặt</span>
                  </button>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-[#091020] px-3 py-2 text-[11px] leading-relaxed text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span>
                  {isProofExpired(fund.created_at) ? (
                    <>
                      Ảnh bill đã tự xóa sau {PROOF_RETENTION_DAYS} ngày (tên
                      &amp; số tiền vẫn giữ nguyên).
                    </>
                  ) : (
                    <>
                      Ảnh bill tự xóa sau {PROOF_RETENTION_DAYS} ngày ·{" "}
                      <span className="font-medium text-slate-200">
                        {formatProofRetentionRemaining(fund.created_at)}
                      </span>
                    </>
                  )}
                </span>
              </div>

              <div className="border-t border-slate-800/80 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteFundError(null);
                    setDeleteFundOpen(true);
                  }}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 transition-colors duration-200 hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa đợt thu</span>
                </button>
              </div>
            </section>

            {isCapitalMode && (
              <section className="space-y-3 rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-4 shadow-xl shadow-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                    <span>Google Sheet</span>
                  </div>
                  {fund.sheet_url && (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      Tự động 6h
                    </span>
                  )}
                </div>

                {fund.sheet_url ? (
                  <>
                    {fund.sheet_last_synced_at && (
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        Đồng bộ gần nhất:{" "}
                        <span className="text-slate-200">
                          {formatDateTimeVN(fund.sheet_last_synced_at)}
                        </span>
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={sheetSyncing}
                        onClick={() => sheetActionsRef.current?.syncNow()}
                        className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition-colors duration-200 hover:bg-emerald-500/20 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${sheetSyncing ? "animate-spin" : ""}`}
                        />
                        <span>Đồng bộ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => sheetActionsRef.current?.openConfig()}
                        className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#091020] px-3 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:border-slate-600 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Cấu hình</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => sheetActionsRef.current?.openConfig()}
                    className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition-colors duration-200 hover:bg-emerald-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 cursor-pointer"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>Kết nối Google Sheet</span>
                  </button>
                )}
              </section>
            )}
          </aside>

          {/* Cột phải: Vùng làm việc chính */}
          <div className="min-w-0 space-y-4">
            {isCapitalMode && (
              <div
                role="tablist"
                aria-label="Phân mục quản trị"
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-1.5 shadow-lg shadow-black/25"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "capital"}
                  onClick={() => setActiveTab("capital")}
                  className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer ${
                    activeTab === "capital"
                      ? "bg-[#131D33] text-sky-300 shadow-xs ring-1 ring-sky-400/30"
                      : "text-slate-400 hover:bg-[#091020] hover:text-slate-200"
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>Công nợ từng người</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      activeTab === "capital"
                        ? "bg-sky-500/20 text-sky-300"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {capitalMembers.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "submissions"}
                  onClick={() => setActiveTab("submissions")}
                  className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 cursor-pointer ${
                    activeTab === "submissions"
                      ? "bg-[#131D33] text-sky-300 shadow-xs ring-1 ring-sky-400/30"
                      : "text-slate-400 hover:bg-[#091020] hover:text-slate-200"
                  }`}
                >
                  <ReceiptText className="h-3.5 w-3.5 shrink-0" />
                  <span>Minh chứng &amp; duyệt</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      activeTab === "submissions"
                        ? "bg-sky-500/20 text-sky-300"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {sortedSubmissions.length}
                  </span>
                  {needsReviewCount > 0 && (
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 tabular-nums">
                      {needsReviewCount} cần duyệt
                    </span>
                  )}
                </button>
              </div>
            )}

            {isCapitalMode && (
              <div className={activeTab === "capital" ? "" : "hidden"}>
                <AdminCapitalPanel
                  slug={fund.slug}
                  adminToken={adminToken}
                  fund={fund}
                  members={capitalMembers}
                  debtLogs={debtLogs}
                  quickAmountSlots={fund.quick_amount_slots ?? []}
                  hideSheetHeaderControls
                  sheetActionsRef={sheetActionsRef}
                  onSheetSyncingChange={setSheetSyncing}
                  onUpdated={({
                    members,
                    debtLogs: nextDebtLogs,
                    auditLogs: nextAudit,
                  }) => {
                    setCapitalMembers(members);
                    setDebtLogs(nextDebtLogs);
                    if (Array.isArray(nextAudit)) {
                      setAuditLogs(nextAudit);
                    }
                  }}
                  onFundUpdated={setFund}
                  onSlotsUpdated={(slots, nextAudit) => {
                    setFund((prev) => ({
                      ...prev,
                      quick_amount_slots: slots,
                    }));
                    if (Array.isArray(nextAudit)) {
                      setAuditLogs(nextAudit);
                    }
                  }}
                  onRefreshAll={handleRefresh}
                />
              </div>
            )}

            {/* Admin Submissions Table */}
            <section
              className={`overflow-hidden rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-xl shadow-black/30 ${
                isCapitalMode && activeTab !== "submissions" ? "hidden" : ""
              }`}
            >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
            <h2
              id={tableHeadingId}
              className="text-sm font-semibold text-slate-100"
            >
              Chi tiết bill &amp; duyệt ({sortedSubmissions.length}
              {!isCapitalMode && paidPeopleCount !== sortedSubmissions.length
                ? ` bill · ${paidPeopleCount} người`
                : ""}
              )
            </h2>
          </div>

          {sortedSubmissions.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-400">
              Chưa có ai nộp.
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
                  <tr className="border-b border-slate-800 bg-[#091020] text-[11px] font-medium uppercase tracking-wider text-slate-400">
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
                      Trạng thái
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
                <tbody className="divide-y divide-slate-800/70">
                  {sortedSubmissions.map((sub, idx) => {
                    const isEditing = editingId === sub.id;
                    const isBusy = busyId === sub.id;
                    const payers = splitSubmissionPayers(sub.payer_name);

                    return (
                      <tr key={sub.id} className="hover:bg-[#16223A]/60">
                        <td className="px-4 py-3 text-xs text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-100">
                          <div className="inline-flex flex-wrap items-center gap-1.5">
                            <span>{sub.payer_name}</span>
                            {!isCapitalMode && payers.length > 1 && (
                              <span className="rounded-md border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 tabular-nums">
                                {payers.length} người
                              </span>
                            )}
                          </div>
                          {sub.payer_note && (
                            <div className="mt-0.5 text-[11px] font-normal text-slate-400">
                              {sub.payer_note}
                            </div>
                          )}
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
                                className="w-24 rounded border border-sky-400 bg-[#091020] px-2 py-1 text-right text-xs font-medium text-slate-100 tabular-nums"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSaveAmount(sub)}
                                className="rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded border border-slate-800 px-2 py-1 text-[11px] text-slate-400 hover:text-slate-200"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <span className="font-medium text-slate-100">
                              {formatVND(sub.amount_paid)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <StatusBadge status={sub.ai_status} />
                            {sub.ai_note && (
                              <div className="max-w-xs text-[11px] text-slate-400">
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
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#091020] px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-[#16223A]"
                            >
                              <Eye className="h-3.5 w-3.5 text-sky-400" />
                              <span>Xem bill</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">
                              Đã xóa (quá {PROOF_RETENTION_DAYS} ngày)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          {isCapitalMode
                            ? formatDateTimeVN(sub.created_at)
                            : formatElapsedSinceCreation(
                                sub.submitted_after_seconds
                              )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {sub.ai_status !== "manual_verified" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleManualApprove(sub)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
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
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#091020] text-slate-400 hover:border-slate-600 hover:bg-[#131D33] hover:text-slate-100 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>

                            {confirmDeleteId === sub.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDelete(sub.id)}
                                  className="min-h-[36px] rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-500 cursor-pointer"
                                >
                                  Xác nhận xóa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[36px] rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-400 cursor-pointer"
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
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#091020] text-slate-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 cursor-pointer"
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

        {!isCapitalMode && fund.expected_members.length > 0 && (
          <section className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 shadow-lg shadow-black/25">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-sky-400" />
                <h3 className="text-sm font-semibold text-slate-100">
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#091020] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#16223A]"
                >
                  {copiedKey === "unpaid" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Đã copy danh sách</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                      <span>Copy danh sách chưa nộp</span>
                    </>
                  )}
                </button>
              )}
            </div>
            {unpaidMembers.length === 0 ? (
              <p className="pt-3 text-xs font-medium text-emerald-400">
                Đã thu đủ danh sách thành viên.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {unpaidMembers.map((name) => (
                  <span
                    key={name}
                    className="rounded-lg border border-slate-800 bg-[#091020] px-2.5 py-1 text-xs text-slate-300"
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}
          </div>
        </div>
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
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#060B16] p-2">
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
                <div className="py-10 text-center text-xs text-slate-400">
                  Ảnh minh chứng đã tự động xóa sau {PROOF_RETENTION_DAYS} ngày.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-1">
                <div className="font-medium text-slate-100 tabular-nums">
                  Số tiền ghi nhận: {formatVND(previewSubmission.amount_paid)}
                </div>
                {previewSubmission.ai_extracted_recipient && (
                  <div className="text-slate-400">
                    Người nhận đọc được:{" "}
                    <span className="font-medium text-slate-100">
                      {previewSubmission.ai_extracted_recipient}
                    </span>
                  </div>
                )}
                {previewSubmission.ai_note && (
                  <div className="text-slate-400">
                    Ghi chú: {previewSubmission.ai_note}
                  </div>
                )}
              </div>

              {previewSubmission.ai_status !== "manual_verified" && (
                <button
                  type="button"
                  onClick={async () => {
                    await handleManualApprove(previewSubmission);
                    setPreviewSubmission(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-sky-500 px-3 py-2 text-xs font-medium text-white hover:from-blue-500 hover:to-sky-400"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Đánh dấu đã đối chiếu
                </button>
              )}
            </div>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={deleteFundOpen}
        onClose={() => {
          if (!deletingFund) setDeleteFundOpen(false);
        }}
        title="Xác nhận xóa đợt thu tiền"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <p className="leading-relaxed text-slate-300">
            Bạn có chắc muốn xóa vĩnh viễn đợt thu{" "}
            <span className="font-semibold text-slate-100">{fund.title}</span>?
            Link công khai, ảnh mã QR và toàn bộ ảnh minh chứng / danh sách đã nộp sẽ bị xóa khỏi hệ thống và không thể khôi phục.
          </p>

          {deleteFundError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-300"
            >
              {deleteFundError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={deletingFund}
              onClick={() => setDeleteFundOpen(false)}
              className="rounded-lg border border-slate-800 bg-[#091020] px-3.5 py-2 font-medium text-slate-200 hover:bg-[#16223A] disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={deletingFund}
              onClick={handleDeleteFund}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 font-medium text-white hover:bg-rose-500 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{deletingFund ? "Đang xóa..." : "Xóa vĩnh viễn"}</span>
            </button>
          </div>
        </div>
      </ModalDialog>
      <AdminAuditLogModal
        open={auditLogOpen}
        onClose={() => setAuditLogOpen(false)}
        logs={auditLogs}
      />

      <ModalDialog
        open={settingsOpen}
        onClose={() => {
          if (!savingSettings) setSettingsOpen(false);
        }}
        title="Cài đặt đợt thu & Đổi ảnh QR"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-200">
              Tiêu đề đợt thu <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              maxLength={140}
              required
              value={settingsTitle}
              onChange={(e) => setSettingsTitle(e.target.value)}
              className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#091020] px-3.5 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-200">
              Ghi chú chuyển khoản (tùy chọn)
            </label>
            <input
              type="text"
              maxLength={240}
              value={settingsDesc}
              onChange={(e) => setSettingsDesc(e.target.value)}
              placeholder="VD: Nội dung CK: Tên + Mã đơn"
              className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-slate-700 bg-[#091020] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div>
            <span className="block font-medium text-slate-200">
              Ảnh mã QR nhận tiền
            </span>
            <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-slate-800 bg-[#091020] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={settingsQrPreview || fund.qr_image_url}
                alt="QR hiện tại"
                className="h-20 w-20 shrink-0 rounded-lg border border-slate-700 bg-white object-contain p-1"
              />
              <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0F172A] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/50">
                <ImagePlus className="h-3.5 w-3.5 text-sky-400" />
                <span>{settingsQrFile ? "Chọn ảnh khác" : "Đổi ảnh QR mới"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (settingsQrPreview) URL.revokeObjectURL(settingsQrPreview);
                    setSettingsQrFile(file);
                    setSettingsQrPreview(URL.createObjectURL(file));
                  }}
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => setSettingsOpen(false)}
              className="min-h-[38px] rounded-xl border border-slate-700 bg-[#091020] px-3.5 py-2 font-medium text-slate-200 hover:bg-[#131D33] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60 cursor-pointer"
            >
              {savingSettings ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <span>Lưu thay đổi</span>
              )}
            </button>
          </div>
        </form>
      </ModalDialog>

      <AdminAccessModal
        open={adminsOpen}
        onClose={() => setAdminsOpen(false)}
        slug={fund.slug}
        adminToken={adminToken}
        onTokenRotated={(newToken) => {
          router.replace(`/f/${fund.slug}/admin?token=${newToken}`);
        }}
      />
    </div>
  );
}
