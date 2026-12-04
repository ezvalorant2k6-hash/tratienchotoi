"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { Calendar, Check, CheckCircle2, Copy, Lock, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  computeUnpaidMembers,
  countPaidPeople,
  formatDateTimeVN,
  formatVND,
  sortByVietnameseLastName,
} from "@/lib/vietnamese";
import type {
  LocalSavedFund,
  PublicCapitalMember,
  PublicFund,
  PublicSubmission,
} from "@/types/fund";
import { NumberTicker } from "@/components/magic/NumberTicker";
import { CapitalPayerFlow } from "./CapitalPayerFlow";
import { FundSummaryTable } from "./FundSummaryTable";
import { PayerStepForm } from "./PayerStepForm";
import { StickyQrCard } from "./StickyQrCard";
import { ThemeToggle } from "./ThemeToggle";

interface PublicFundClientProps {
  initialFund: PublicFund;
  initialSubmissions: PublicSubmission[];
  initialCapitalMembers?: PublicCapitalMember[];
}

const STORAGE_KEY = "tratienchotoi_my_funds";

export function PublicFundClient({
  initialFund,
  initialSubmissions,
  initialCapitalMembers = [],
}: PublicFundClientProps) {
  const [fund, setFund] = useState<PublicFund>(initialFund);
  const [submissions, setSubmissions] = useState<PublicSubmission[]>(
    initialSubmissions
  );
  const [capitalMembers, setCapitalMembers] = useState<PublicCapitalMember[]>(
    initialCapitalMembers
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savedAdminToken, setSavedAdminToken] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const isCapitalMode = fund.mode === "capital";

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const list = JSON.parse(raw) as LocalSavedFund[];
      const match = Array.isArray(list)
        ? list.find((f) => f.slug === fund.slug)
        : undefined;
      if (match?.adminToken) {
        setSavedAdminToken(match.adminToken);
      }
    } catch {
      // Ignore storage read errors
    }
  }, [fund.slug]);

  useEffect(() => {
    if (!highlightId) return;
    const timer = setTimeout(() => setHighlightId(null), 8000);
    return () => clearTimeout(timer);
  }, [highlightId]);

  const hasPendingVerification = useMemo(
    () => submissions.some((s) => s.ai_status === "pending"),
    [submissions]
  );

  // Tự động cập nhật nhẹ nhàng khi có lượt nộp đang được đối chiếu ngầm
  useEffect(() => {
    if (!hasPendingVerification) return;

    let attempts = 0;
    const maxAttempts = 12;
    const interval = setInterval(async () => {
      attempts += 1;
      try {
        const res = await fetch(`/api/funds/${fund.slug}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          setFund(data.fund);
          setSubmissions(data.submissions);
          if (Array.isArray(data.capitalMembers)) {
            setCapitalMembers(data.capitalMembers);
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
  }, [hasPendingVerification, fund.slug]);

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

  const targetTotal = fund.amount_per_person * fund.target_people;
  const progressPercent =
    targetTotal > 0
      ? Math.min(100, Math.round((totalCollected / targetTotal) * 100))
      : 0;

  const createdAtLabel = useMemo(
    () => formatDateTimeVN(fund.created_at),
    [fund.created_at]
  );

  const indebtedMembersCount = useMemo(
    () => capitalMembers.filter((m) => m.remaining_debt > 0).length,
    [capitalMembers]
  );

  const handleSubmitted = (created: PublicSubmission) => {
    setSubmissions((prev) =>
      sortByVietnameseLastName([...prev, created], (s) => s.payer_name)
    );
    if (isCapitalMode && created.member_id) {
      setCapitalMembers((prev) =>
        prev.map((m) => {
          if (m.id !== created.member_id) return m;
          const nextPaid = m.paid_amount + created.amount_paid;
          const paidIds = new Set(created.debt_log_ids ?? []);
          return {
            ...m,
            paid_amount: nextPaid,
            remaining_debt: Math.max(0, m.total_debt - nextPaid),
            unpaid_batches: m.unpaid_batches.filter((b) => !paidIds.has(b.id)),
          };
        })
      );
    }
    setHighlightId(created.id);
    toast.success(
      `${created.payer_name} đã gửi ${formatVND(created.amount_paid)}!`
    );
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/funds/${fund.slug}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setFund(data.fund);
        setSubmissions(data.submissions);
        if (Array.isArray(data.capitalMembers)) {
          setCapitalMembers(data.capitalMembers);
        }
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      toast.success("Đã copy link công khai");
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      toast.error("Không thể copy tự động.");
    }
  };

  return (
    <div className="min-h-dvh bg-[#060B16] bg-dot-pattern relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.12),transparent_70%)]"
      />

      <header className="relative border-b border-slate-800/80 bg-[#091020]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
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

          <div className="flex items-center gap-2">
            <ThemeToggle />
            {savedAdminToken && (
              <Link
                href={`/f/${fund.slug}/admin?token=${savedAdminToken}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0F172A] px-2.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-[#16223A]"
              >
                <Lock className="h-3.5 w-3.5 text-slate-400" />
                <span>Quản trị</span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleCopyPublicLink}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0F172A] px-2.5 py-2 text-xs font-medium text-slate-200 transition-colors duration-200 hover:bg-[#16223A] active:scale-[0.98] cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Đã copy link</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                  <span>Copy link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        {/* Progress Header Card (Screenshot-ready) */}
        <section className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-5 shadow-xl shadow-black/30">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
                  <Image
                    src="/mascot-cat.png"
                    alt="Trợ lý mèo chibi"
                    width={16}
                    height={16}
                    className="h-4 w-4 rounded-full object-cover"
                  />
                  <span>
                    {isCapitalMode ? "Thu hồi vốn" : "Trợ lý thu quỹ"}
                  </span>
                </span>
                {createdAtLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-[#091020] px-2.5 py-0.5 text-[11px] text-slate-400 tabular-nums">
                    <Calendar className="h-3 w-3 text-sky-400" />
                    Tạo lúc {createdAtLabel}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">
                  {fund.title}
                </h1>
                {!isCapitalMode && progressPercent >= 100 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Đã thu đủ quỹ
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 tabular-nums">
                {isCapitalMode ? (
                  <>Đang có {indebtedMembersCount} người cần thanh toán</>
                ) : (
                  <>
                    Mức thu:{" "}
                    <span className="font-semibold text-slate-100">
                      {formatVND(fund.amount_per_person)}
                    </span>{" "}
                    / người · Mục tiêu {fund.target_people} người
                  </>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#091020] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#16223A] hover:text-white cursor-pointer"
              aria-label="Làm mới danh sách"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              <span>Làm mới</span>
            </button>
          </div>

          {!isCapitalMode ? (
            <div className="mt-5 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm tabular-nums">
                <div>
                  <NumberTicker
                    value={totalCollected}
                    formatValue={formatVND}
                    className="text-lg font-bold text-sky-300"
                  />{" "}
                  <span className="text-xs text-slate-400">
                    / {formatVND(targetTotal)}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-300">
                  {paidPeopleCount} / {fund.target_people} người (
                  {progressPercent}%)
                </div>
              </div>

              <div
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Tiến độ thu quỹ"
                className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#091020]"
              >
                <motion.div
                  className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-blue-500 to-sky-400"
                  initial={false}
                  animate={{ width: `${progressPercent}%` }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                >
                  {progressPercent > 0 && progressPercent < 100 && (
                    <div className="animate-shimmer absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                  )}
                </motion.div>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-xs text-slate-400 tabular-nums">
              <span>Chọn tên của bạn bên dưới để xem dư nợ và gửi bill.</span>
              <span className="font-medium text-slate-200">
                {sortedSubmissions.length} lượt đã nộp
              </span>
            </div>
          )}
        </section>

        {/* Main 2-column layout */}
        <div className="grid gap-6 lg:grid-cols-[260px_1fr] lg:items-start">
          <StickyQrCard fund={fund} />

          <div className="min-w-0 space-y-6">
            {isCapitalMode ? (
              <>
                <CapitalPayerFlow
                  slug={fund.slug}
                  capitalMembers={capitalMembers}
                  onSubmitted={handleSubmitted}
                />
                <FundSummaryTable
                  submissions={sortedSubmissions}
                  unpaidMembers={[]}
                  expectedCount={0}
                  amountPerPerson={0}
                  isCapitalMode
                  highlightSubmissionId={highlightId}
                />
              </>
            ) : (
              <>
                <PayerStepForm
                  slug={fund.slug}
                  amountPerPerson={fund.amount_per_person}
                  expectedMembers={fund.expected_members}
                  paidNames={sortedSubmissions.map((s) => s.payer_name)}
                  onSubmitted={handleSubmitted}
                />

                <FundSummaryTable
                  submissions={sortedSubmissions}
                  unpaidMembers={unpaidMembers}
                  expectedCount={fund.expected_members.length}
                  amountPerPerson={fund.amount_per_person}
                  highlightSubmissionId={highlightId}
                />
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
