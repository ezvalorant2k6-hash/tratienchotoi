"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Calendar,
  Check,
  Copy,
  Lock,
  PartyPopper,
  RefreshCw,
  X,
} from "lucide-react";
import {
  computeUnpaidMembers,
  formatDateTimeVN,
  formatVND,
  sortByVietnameseLastName,
} from "@/lib/vietnamese";
import type { LocalSavedFund, PublicFund, PublicSubmission } from "@/types/fund";
import { FundSummaryTable } from "./FundSummaryTable";
import { PayerStepForm } from "./PayerStepForm";
import { StickyQrCard } from "./StickyQrCard";

interface PublicFundClientProps {
  initialFund: PublicFund;
  initialSubmissions: PublicSubmission[];
}

const STORAGE_KEY = "tratienchotoi_my_funds";

export function PublicFundClient({
  initialFund,
  initialSubmissions,
}: PublicFundClientProps) {
  const [fund, setFund] = useState<PublicFund>(initialFund);
  const [submissions, setSubmissions] = useState<PublicSubmission[]>(
    initialSubmissions
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savedAdminToken, setSavedAdminToken] = useState<string | null>(null);
  const [celebrationToast, setCelebrationToast] = useState<{
    id: string;
    payerName: string;
    amount: number;
  } | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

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
    if (!celebrationToast) return;
    const timer = setTimeout(() => setCelebrationToast(null), 6000);
    return () => clearTimeout(timer);
  }, [celebrationToast]);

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

  const targetTotal = fund.amount_per_person * fund.target_people;
  const progressPercent =
    targetTotal > 0
      ? Math.min(100, Math.round((totalCollected / targetTotal) * 100))
      : 0;

  const createdAtLabel = useMemo(
    () => formatDateTimeVN(fund.created_at),
    [fund.created_at]
  );

  const handleSubmitted = (created: PublicSubmission) => {
    setSubmissions((prev) =>
      sortByVietnameseLastName([...prev, created], (s) => s.payer_name)
    );
    setHighlightId(created.id);
    setCelebrationToast({
      id: created.id,
      payerName: created.payer_name,
      amount: created.amount_paid,
    });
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
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="min-h-screen bg-[#070D19] bg-dot-pattern relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.12),transparent_70%)]"
      />

      {/* Celebration Toast Notification */}
      <AnimatePresence>
        {celebrationToast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            role="status"
            aria-live="polite"
            className="fixed right-4 bottom-4 left-4 z-50 rounded-2xl border border-sky-400/40 bg-[#0F172A]/95 p-3.5 shadow-xl shadow-black/50 backdrop-blur-md sm:left-auto sm:w-full sm:max-w-sm"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-sky-500 text-white">
                <PartyPopper className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-semibold text-slate-100">
                  Nộp tiền thành công! 🎉
                </div>
                <p className="mt-0.5 text-slate-300">
                  Chúc mừng{" "}
                  <span className="font-semibold text-white">
                    {celebrationToast.payerName}
                  </span>
                  ! Đã cộng{" "}
                  <span className="font-semibold text-sky-300 tabular-nums">
                    {formatVND(celebrationToast.amount)}
                  </span>{" "}
                  vào quỹ.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCelebrationToast(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                aria-label="Đóng thông báo"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="relative border-b border-[#1E2D4A] bg-[#0B1221]/85 backdrop-blur-md">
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
            {savedAdminToken && (
              <Link
                href={`/f/${fund.slug}/admin?token=${savedAdminToken}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2D4A] bg-[#0F172A] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#16223A]"
              >
                <Lock className="h-3.5 w-3.5 text-slate-400" />
                <span>Quản trị</span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleCopyPublicLink}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2D4A] bg-[#0F172A] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#16223A] active:scale-[0.98]"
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
        <section className="rounded-2xl border border-[#1E2D4A] bg-[#0F172A]/95 p-5 shadow-lg shadow-black/25">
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
                  <span>Trợ lý thu quỹ · Quét QR &amp; gửi bill</span>
                </span>
                {createdAtLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#1E2D4A] bg-[#0B1221] px-2.5 py-0.5 text-[11px] text-slate-400 tabular-nums">
                    <Calendar className="h-3 w-3 text-sky-400" />
                    Tạo lúc {createdAtLabel}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl">
                  {fund.title}
                </h1>
                {progressPercent >= 100 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                    🎉 Đã thu đủ quỹ!
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 tabular-nums">
                Mức thu:{" "}
                <span className="font-semibold text-slate-100">
                  {formatVND(fund.amount_per_person)}
                </span>{" "}
                / người · Mục tiêu {fund.target_people} người
              </p>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2D4A] bg-[#0B1221] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#16223A] hover:text-white"
              aria-label="Làm mới danh sách"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              <span>Làm mới</span>
            </button>
          </div>

          <div className="mt-5 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm tabular-nums">
              <div>
                <span className="text-lg font-bold text-sky-300">
                  {formatVND(totalCollected)}
                </span>{" "}
                <span className="text-xs text-slate-400">
                  / {formatVND(targetTotal)}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-300">
                {sortedSubmissions.length} / {fund.target_people} người (
                {progressPercent}%)
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Tiến độ thu quỹ"
              className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#0B1221]"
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
        </section>

        {/* Main 2-column layout */}
        <div className="grid gap-6 lg:grid-cols-[260px_1fr] lg:items-start">
          <StickyQrCard fund={fund} />

          <div className="min-w-0 space-y-6">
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
          </div>
        </div>
      </main>
    </div>
  );
}
