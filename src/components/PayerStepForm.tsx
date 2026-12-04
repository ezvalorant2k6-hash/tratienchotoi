"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  PartyPopper,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import { compressImageFile } from "@/lib/image-compress";
import {
  formatElapsedSinceCreation,
  formatVND,
  normalizeName,
  sortByVietnameseLastName,
  splitSubmissionPayers,
} from "@/lib/vietnamese";
import type { PublicSubmission } from "@/types/fund";

interface PayerStepFormProps {
  slug: string;
  amountPerPerson: number;
  expectedMembers: string[];
  paidNames: string[];
  onSubmitted: (submission: PublicSubmission) => void;
}

type Step = 1 | 2 | 3;

function getSpeedAchievement(seconds: number): {
  label: string;
  className: string;
} {
  if (seconds < 300) {
    return {
      label: "Nộp siêu tốc",
      className: "border-amber-400/30 bg-amber-500/10 text-amber-300",
    };
  }
  if (seconds < 3600) {
    return {
      label: "Nhanh gọn",
      className: "border-sky-400/30 bg-sky-500/10 text-sky-300",
    };
  }
  if (seconds < 86400) {
    return {
      label: "Đúng hẹn",
      className: "border-emerald-400/30 bg-emerald-500/10 text-emerald-300",
    };
  }
  return {
    label: "Đã hoàn thành",
    className: "border-slate-600/50 bg-slate-800/70 text-slate-300",
  };
}

export function PayerStepForm({
  slug,
  amountPerPerson,
  expectedMembers,
  paidNames,
  onSubmitted,
}: PayerStepFormProps) {
  const hasRoster = expectedMembers.length > 0;
  const [step, setStep] = useState<Step>(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [selectedNames, setSelectedNames] = useState<string[]>([]);
  const [manualNamesInput, setManualNamesInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [manualInputMode, setManualInputMode] = useState(false);

  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] =
    useState<PublicSubmission | null>(null);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const step2HeadingRef = useRef<HTMLHeadingElement | null>(null);
  const step3HeadingRef = useRef<HTMLHeadingElement | null>(null);
  const nameInputId = useId();
  const searchInputId = useId();
  const fileInputId = useId();

  const sortedRoster = useMemo(() => {
    const paidSet = new Set(
      paidNames.flatMap((n) =>
        splitSubmissionPayers(n).map((item) => normalizeName(item))
      )
    );
    return sortByVietnameseLastName(expectedMembers, (name) => name).map(
      (name) => ({
        name,
        paid: paidSet.has(normalizeName(name)),
      })
    );
  }, [expectedMembers, paidNames]);

  const effectiveNames = useMemo(() => {
    if (hasRoster && !manualInputMode) {
      return selectedNames;
    }
    return splitSubmissionPayers(manualNamesInput);
  }, [hasRoster, manualInputMode, selectedNames, manualNamesInput]);

  const totalAmount =
    effectiveNames.length > 0
      ? effectiveNames.length * amountPerPerson
      : amountPerPerson;

  const filteredRoster = useMemo(() => {
    const q = normalizeName(searchQuery);
    if (!q) return sortedRoster;
    return sortedRoster.filter((item) => normalizeName(item.name).includes(q));
  }, [sortedRoster, searchQuery]);

  const fireCelebration = useCallback(() => {
    const colors = ["#38BDF8", "#3B82F6", "#818CF8", "#34D399"];
    confetti({
      particleCount: 55,
      angle: 60,
      spread: 58,
      origin: { x: 0.15, y: 0.65 },
      colors,
      disableForReducedMotion: true,
    });
    confetti({
      particleCount: 55,
      angle: 120,
      spread: 58,
      origin: { x: 0.85, y: 0.65 },
      colors,
      disableForReducedMotion: true,
    });
  }, []);

  useEffect(() => {
    return () => {
      if (proofPreview) URL.revokeObjectURL(proofPreview);
    };
  }, [proofPreview]);

  useEffect(() => {
    if (step === 1 && (!hasRoster || manualInputMode)) {
      nameInputRef.current?.focus();
    } else if (step === 2) {
      step2HeadingRef.current?.focus();
    } else if (step === 3) {
      step3HeadingRef.current?.focus();
      fireCelebration();
    }
  }, [step, hasRoster, manualInputMode, fireCelebration]);

  const selectProofFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Vui lòng chọn tệp hình ảnh (JPG, PNG, WEBP).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Ảnh minh chứng không được vượt quá 10MB.");
      return;
    }
    setError(null);
    if (proofPreview) URL.revokeObjectURL(proofPreview);
    setProofFile(file);
    setProofPreview(URL.createObjectURL(file));
  };

  useEffect(() => {
    if (step !== 2) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            selectProofFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, proofPreview]);

  const toggleRosterName = (name: string) => {
    const norm = normalizeName(name);
    setSelectedNames((prev) => {
      const exists = prev.some((n) => normalizeName(n) === norm);
      if (exists) {
        return prev.filter((n) => normalizeName(n) !== norm);
      }
      return [...prev, name];
    });
    setError(null);
  };

  const goToStep2 = () => {
    if (effectiveNames.length === 0) {
      setError(
        hasRoster && !manualInputMode
          ? "Vui lòng chọn ít nhất 1 tên trong danh sách."
          : "Vui lòng nhập ít nhất 1 họ tên trước khi tiếp tục."
      );
      nameInputRef.current?.focus();
      return;
    }
    if (effectiveNames.length > 30) {
      setError("Tối đa 30 người trong một lần nộp gộp.");
      return;
    }
    setError(null);
    setDirection(1);
    setStep(2);
  };

  const goBackToStep1 = () => {
    setError(null);
    setDirection(-1);
    setStep(1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (step === 1) {
      goToStep2();
      return;
    }

    if (effectiveNames.length === 0) {
      setError("Vui lòng chọn hoặc nhập ít nhất 1 người nộp.");
      setStep(1);
      return;
    }

    if (!proofFile) {
      setError("Vui lòng tải lên ảnh chụp màn hình giao dịch chuyển khoản.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const compressedProof = await compressImageFile(proofFile, {
        maxDimension: 1280,
        quality: 0.78,
      });

      const body = new FormData();
      body.append("payerName", effectiveNames.join(", "));
      body.append("payerNames", JSON.stringify(effectiveNames));
      body.append("proofFile", compressedProof);

      const res = await fetch(`/api/funds/${slug}/submissions`, {
        method: "POST",
        body,
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Không thể gửi minh chứng. Vui lòng thử lại.");
        return;
      }

      const created = data.submission as PublicSubmission;
      setSubmittedRecord(created);
      onSubmitted(created);
      setDirection(1);
      setStep(3);
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setDirection(-1);
    setSelectedNames([]);
    setManualNamesInput("");
    setSearchQuery("");
    setManualInputMode(false);
    if (proofPreview) URL.revokeObjectURL(proofPreview);
    setProofFile(null);
    setProofPreview(null);
    setSubmittedRecord(null);
    setError(null);
    setStep(1);
  };

  const variants = {
    enter: (dir: number) => ({
      x: dir > 0 ? 28 : -28,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) => ({
      x: dir > 0 ? -28 : 28,
      opacity: 0,
    }),
  };

  const achievement = submittedRecord
    ? getSpeedAchievement(submittedRecord.submitted_after_seconds)
    : null;

  return (
    <section
      aria-label="Biểu mẫu xác nhận nộp tiền"
      className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-5 shadow-lg shadow-black/25"
    >
      {/* Progress indicator */}
      <nav aria-label="Các bước nộp tiền" className="mb-5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <ol className="flex items-center gap-2">
            <li
              aria-current={step === 1 ? "step" : undefined}
              className={`inline-flex items-center gap-1.5 font-medium ${
                step === 1 ? "text-slate-100" : "text-slate-400"
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${
                  step >= 1
                    ? "bg-blue-600 text-white"
                    : "border border-slate-700 text-slate-400"
                }`}
              >
                1
              </span>
              <span>{hasRoster && !manualInputMode ? "Chọn tên" : "Nhập tên"}</span>
            </li>
            <span className="text-slate-600">/</span>
            <li
              aria-current={step === 2 ? "step" : undefined}
              className={`inline-flex items-center gap-1.5 font-medium ${
                step === 2 ? "text-slate-100" : "text-slate-400"
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${
                  step >= 2
                    ? "bg-blue-600 text-white"
                    : "border border-slate-700 text-slate-400"
                }`}
              >
                2
              </span>
              <span>Gửi ảnh bill</span>
            </li>
            <span className="text-slate-600">/</span>
            <li
              aria-current={step === 3 ? "step" : undefined}
              className={`inline-flex items-center gap-1.5 font-medium ${
                step === 3 ? "text-sky-300" : "text-slate-400"
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${
                  step === 3
                    ? "bg-sky-500 text-slate-950 font-semibold"
                    : "border border-slate-700 text-slate-400"
                }`}
              >
                3
              </span>
              <span>Hoàn tất</span>
            </li>
          </ol>
          <span className="text-[11px] font-medium tabular-nums text-slate-400">
            Bước {step}/3
          </span>
        </div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#091020]">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-400"
            initial={false}
            animate={{ width: `${(step / 3) * 100}%` }}
            transition={{ duration: 0.3, ease: "easeOut" }}
          />
        </div>
      </nav>

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <AnimatePresence mode="wait" custom={direction}>
          {step === 1 && (
            <motion.div
              key="step-1"
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="space-y-4"
            >
              {hasRoster && !manualInputMode ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="text-sm font-medium text-slate-200">
                        Chọn tên người nộp <span className="text-rose-400">*</span>
                      </span>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Có thể chọn nhiều người cùng lúc để trả hộ ({formatVND(amountPerPerson)}/người)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setManualInputMode(true);
                        setError(null);
                      }}
                      className="text-xs text-slate-400 hover:text-sky-300 hover:underline"
                    >
                      Không thấy tên? Nhập tay
                    </button>
                  </div>

                  {sortedRoster.length > 8 && (
                    <div className="relative">
                      <label htmlFor={searchInputId} className="sr-only">
                        Tìm tên của bạn
                      </label>
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id={searchInputId}
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Tìm nhanh tên của bạn..."
                        className="block w-full rounded-xl border border-slate-800 bg-[#091020] py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                      />
                    </div>
                  )}

                  <div className="grid max-h-64 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    {filteredRoster.length === 0 ? (
                      <div className="col-span-full py-6 text-center text-xs text-slate-400">
                        Không tìm thấy tên phù hợp.
                      </div>
                    ) : (
                      filteredRoster.map(({ name, paid }) => {
                        const selected =
                          !paid &&
                          selectedNames.some(
                            (item) => normalizeName(item) === normalizeName(name)
                          );

                        return (
                          <button
                            key={name}
                            type="button"
                            disabled={paid}
                            aria-pressed={selected}
                            onClick={() => toggleRosterName(name)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition ${
                              paid
                                ? "cursor-not-allowed border-slate-800/60 bg-[#091020]/50 text-slate-500"
                                : selected
                                  ? "border-sky-400 bg-sky-500/20 font-semibold text-slate-100 shadow-xs"
                                  : "border-slate-800 bg-[#091020] text-slate-200 hover:border-sky-400/50 hover:bg-[#16223A]"
                            }`}
                          >
                            <span className="truncate">{name}</span>
                            {paid ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                <Check className="h-3 w-3" />
                                Đã nộp
                              </span>
                            ) : selected ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-400" />
                            ) : null}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {selectedNames.length > 0 && (
                    <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                          <Users className="h-3.5 w-3.5 text-sky-400" />
                          <span>
                            Đã chọn{" "}
                            <strong className="text-sky-300 tabular-nums">
                              {selectedNames.length}
                            </strong>{" "}
                            người
                          </span>
                          <span className="text-slate-500">·</span>
                          <span>
                            Tổng cần chuyển:{" "}
                            <strong className="text-sky-300 tabular-nums">
                              {formatVND(totalAmount)}
                            </strong>
                            {selectedNames.length > 1 && (
                              <span className="ml-1 text-[11px] text-slate-400 tabular-nums">
                                ({selectedNames.length} × {formatVND(amountPerPerson)})
                              </span>
                            )}
                          </span>
                        </div>
                        {selectedNames.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setSelectedNames([])}
                            className="text-[11px] font-medium text-slate-400 hover:text-rose-300 hover:underline"
                          >
                            Bỏ chọn tất cả
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {selectedNames.map((name) => (
                          <span
                            key={name}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-[#091020] px-2 py-1 text-xs font-medium text-slate-200"
                          >
                            <span>{name}</span>
                            <button
                              type="button"
                              onClick={() => toggleRosterName(name)}
                              aria-label={`Bỏ chọn ${name}`}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={nameInputId}
                      className="block text-sm font-medium text-slate-200"
                    >
                      Họ và tên người nộp <span className="text-rose-400">*</span>
                    </label>
                    {hasRoster && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualInputMode(false);
                          setError(null);
                        }}
                        className="text-xs text-sky-300 hover:underline"
                      >
                        Quay lại chọn từ danh sách
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Nếu trả hộ nhiều người, nhập các tên cách nhau bằng dấu phẩy (,).
                  </p>
                  <input
                    ref={nameInputRef}
                    id={nameInputId}
                    name="payerName"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    maxLength={500}
                    required
                    value={manualNamesInput}
                    onChange={(e) => {
                      setManualNamesInput(e.target.value);
                      if (error) setError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        goToStep2();
                      }
                    }}
                    placeholder="VD: Nguyễn Văn An, Trần Thị Bình"
                    className="mt-2 block w-full rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-base text-slate-100 placeholder:text-slate-500 transition focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                  />
                  {effectiveNames.length > 0 && (
                    <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-xs text-slate-200">
                      <Users className="h-3.5 w-3.5 text-sky-400" />
                      <span>
                        {effectiveNames.length > 1
                          ? `Nộp gộp ${effectiveNames.length} người · Tổng cần chuyển:`
                          : "Số tiền cần chuyển:"}
                      </span>
                      <strong className="text-sky-300 tabular-nums">
                        {formatVND(totalAmount)}
                      </strong>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => goToStep2()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-950/50 transition hover:from-blue-500 hover:to-sky-400 active:scale-[0.98]"
                >
                  <span>
                    {effectiveNames.length > 1
                      ? `Tiếp theo (${effectiveNames.length} người)`
                      : "Tiếp theo"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step-2"
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="space-y-4"
            >
              <div>
                <h3
                  ref={step2HeadingRef}
                  tabIndex={-1}
                  className="text-sm font-medium text-slate-100 outline-none"
                >
                  Tải ảnh minh chứng đã chuyển{" "}
                  <span className="font-semibold text-sky-300 tabular-nums">
                    {formatVND(totalAmount)}
                  </span>
                </h3>
                {effectiveNames.length > 1 ? (
                  <p className="mt-1 text-xs text-slate-400">
                    Gộp{" "}
                    <span className="font-semibold text-sky-300 tabular-nums">
                      {effectiveNames.length} người
                    </span>{" "}
                    ({formatVND(amountPerPerson)} / người):{" "}
                    <span className="font-semibold text-slate-100">
                      {effectiveNames.join(", ")}
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-400">
                    Người nộp:{" "}
                    <span className="font-semibold text-slate-100">
                      {effectiveNames[0] ?? ""}
                    </span>
                  </p>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  selectProofFile(dropped);
                }}
                className={`relative rounded-xl border-2 border-dashed p-5 text-center transition ${
                  isDragging
                    ? "border-sky-400 bg-sky-500/10"
                    : "border-[#2A3B5E] bg-[#091020]/80 hover:border-sky-400/60"
                }`}
              >
                <input
                  ref={fileInputRef}
                  id={fileInputId}
                  name="proofFile"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => selectProofFile(e.target.files?.[0] ?? null)}
                />

                {proofPreview ? (
                  <div className="space-y-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={proofPreview}
                      alt="Xem trước ảnh minh chứng"
                      className="mx-auto max-h-64 rounded-lg border border-slate-800 bg-[#060B16] object-contain"
                    />
                    <div className="flex items-center justify-center gap-2">
                      <label
                        htmlFor={fileInputId}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#16223A]"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Chọn ảnh khác
                      </label>
                    </div>
                  </div>
                ) : (
                  <label
                    htmlFor={fileInputId}
                    className="flex cursor-pointer flex-col items-center justify-center gap-2 py-4"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-sky-400/30 bg-sky-500/10 text-sky-400">
                      <ImagePlus className="h-5 w-5" />
                    </div>
                    <div className="text-sm font-medium text-slate-100">
                      Chọn, kéo thả hoặc dán (Ctrl+V) ảnh bill
                    </div>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={goBackToStep1}
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-[#16223A] disabled:opacity-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Quay lại</span>
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-950/50 transition hover:from-blue-500 hover:to-sky-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Đang gửi minh chứng...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Xác nhận đã nộp</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          )}

          {step === 3 && submittedRecord && (
            <motion.div
              key="step-3"
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="space-y-4"
            >
              <div
                role="status"
                aria-live="polite"
                className="relative overflow-hidden rounded-2xl border border-sky-400/30 bg-gradient-to-br from-[#091020] via-[#0F172A] to-[#13223F] p-5"
              >
                <div className="flex flex-col items-start gap-3.5 sm:flex-row sm:items-center">
                  <motion.div
                    initial={{ scale: 0.5, rotate: -10 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{
                      type: "spring",
                      stiffness: 320,
                      damping: 18,
                    }}
                    className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-sky-400/40 bg-[#091020] shadow-md"
                  >
                    <Image
                      src="/mascot-cat.png"
                      alt="Mèo chibi chúc mừng"
                      width={56}
                      height={56}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute -right-0.5 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-slate-950 shadow-xs">
                      <PartyPopper className="h-3 w-3" />
                    </span>
                  </motion.div>

                  <div className="space-y-1.5">
                    {(() => {
                      const coveredNames = splitSubmissionPayers(
                        submittedRecord.payer_name
                      );
                      return (
                        <>
                          <h3
                            ref={step3HeadingRef}
                            tabIndex={-1}
                            className="text-base font-semibold text-slate-100 outline-none"
                          >
                            {coveredNames.length > 1
                              ? `Đã hoàn thành đóng quỹ cho ${coveredNames.length} người!`
                              : `Chúc mừng ${submittedRecord.payer_name}! Bạn đã hoàn thành đóng quỹ.`}
                          </h3>
                          {coveredNames.length > 1 && (
                            <p className="text-xs text-slate-300">
                              Gồm: {coveredNames.join(", ")}
                            </p>
                          )}
                        </>
                      );
                    })()}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 font-semibold text-sky-300 tabular-nums">
                        {formatVND(submittedRecord.amount_paid)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        {submittedRecord.ai_status === "needs_review"
                          ? "Cần kiểm tra"
                          : "Đã gửi bill"}
                      </span>
                      {achievement && (
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-medium ${achievement.className}`}
                        >
                          {achievement.label}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-slate-400 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-slate-500" />
                        Nộp{" "}
                        {formatElapsedSinceCreation(
                          submittedRecord.submitted_after_seconds
                        )}{" "}
                        khi tạo link
                      </span>
                    </div>
                    {submittedRecord.ai_note && (
                      <p className="text-xs text-slate-400">
                        Ghi chú: {submittedRecord.ai_note}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={fireCelebration}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 active:scale-[0.98]"
                >
                  <PartyPopper className="h-3.5 w-3.5" />
                  Bắn pháo giấy lại
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#091020] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-[#16223A] active:scale-[0.98]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Nộp hộ cho người khác
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </section>
  );
}
