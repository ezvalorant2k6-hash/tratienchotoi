"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  PartyPopper,
  RotateCcw,
  Sparkles,
  Upload,
} from "lucide-react";
import { formatElapsedSinceCreation, formatVND } from "@/lib/vietnamese";
import type { PublicSubmission } from "@/types/fund";

interface PayerStepFormProps {
  slug: string;
  amountPerPerson: number;
  unpaidSuggestions: string[];
  onSubmitted: (submission: PublicSubmission) => void;
}

type Step = 1 | 2 | 3;

function getSpeedAchievement(seconds: number): {
  label: string;
  className: string;
} {
  if (seconds < 300) {
    return {
      label: "⚡ Nộp siêu tốc",
      className: "border-amber-200 bg-amber-50 text-amber-800",
    };
  }
  if (seconds < 3600) {
    return {
      label: "🚀 Nhanh như chớp",
      className: "border-sky-200 bg-sky-50 text-sky-800",
    };
  }
  if (seconds < 86400) {
    return {
      label: "✨ Đúng hẹn chuẩn chỉnh",
      className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    };
  }
  return {
    label: "🙌 Đã hoàn thành",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  };
}

export function PayerStepForm({
  slug,
  amountPerPerson,
  unpaidSuggestions,
  onSubmitted,
}: PayerStepFormProps) {
  const [step, setStep] = useState<Step>(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [payerName, setPayerName] = useState("");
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
  const nameHelpId = useId();
  const fileInputId = useId();

  const fireCelebration = useCallback(() => {
    const colors = ["#10B981", "#14B8A6", "#F59E0B", "#38BDF8"];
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
    if (step === 1) {
      nameInputRef.current?.focus();
    } else if (step === 2) {
      step2HeadingRef.current?.focus();
    } else if (step === 3) {
      step3HeadingRef.current?.focus();
      fireCelebration();
    }
  }, [step, fireCelebration]);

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

  // Support Ctrl+V image paste on Step 2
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

  const goToStep2 = () => {
    const cleaned = payerName.trim().replace(/\s+/g, " ");
    if (!cleaned) {
      setError("Vui lòng nhập họ tên của bạn trước khi tiếp tục.");
      nameInputRef.current?.focus();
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

    if (!proofFile) {
      setError("Vui lòng tải lên ảnh chụp màn hình giao dịch chuyển khoản.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const body = new FormData();
      body.append("payerName", payerName.trim());
      body.append("proofFile", proofFile);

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
    setPayerName("");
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
      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
    >
      {/* Progress indicator */}
      <nav aria-label="Các bước nộp tiền" className="mb-5">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <ol className="flex items-center gap-2">
            <li
              aria-current={step === 1 ? "step" : undefined}
              className={`inline-flex items-center gap-1.5 font-medium ${
                step === 1 ? "text-slate-900" : "text-slate-500"
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${
                  step >= 1
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-300 text-slate-500"
                }`}
              >
                1
              </span>
              <span>Nhập tên</span>
            </li>
            <span className="text-slate-300">/</span>
            <li
              aria-current={step === 2 ? "step" : undefined}
              className={`inline-flex items-center gap-1.5 font-medium ${
                step === 2 ? "text-slate-900" : "text-slate-500"
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${
                  step >= 2
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-300 text-slate-500"
                }`}
              >
                2
              </span>
              <span>Gửi ảnh bill</span>
            </li>
            <span className="text-slate-300">/</span>
            <li
              aria-current={step === 3 ? "step" : undefined}
              className={`inline-flex items-center gap-1.5 font-medium ${
                step === 3 ? "text-emerald-700" : "text-slate-500"
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${
                  step === 3
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-300 text-slate-500"
                }`}
              >
                3
              </span>
              <span>Hoàn tất</span>
            </li>
          </ol>
          <span className="text-[11px] font-medium tabular-nums text-slate-500">
            Bước {step}/3
          </span>
        </div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500"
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
          className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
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
              <div>
                <label
                  htmlFor={nameInputId}
                  className="block text-sm font-medium text-slate-900"
                >
                  Họ và tên của bạn <span className="text-red-600">*</span>
                </label>
                <input
                  ref={nameInputRef}
                  id={nameInputId}
                  name="payerName"
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  maxLength={100}
                  required
                  value={payerName}
                  onChange={(e) => {
                    setPayerName(e.target.value);
                    if (error) setError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      goToStep2();
                    }
                  }}
                  aria-describedby={nameHelpId}
                  placeholder="VD: Nguyễn Văn An"
                  className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 transition focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
                <p id={nameHelpId} className="mt-1.5 text-xs text-slate-500">
                  Lưu ý: Nên ghi đầy đủ họ tên hoặc tên dễ phân biệt với người thu. Danh sách tự động xếp A–Z theo tên cuối.
                </p>
              </div>

              {unpaidSuggestions.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-500">
                    Chọn nhanh tên chưa nộp:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {unpaidSuggestions.slice(0, 12).map((name) => {
                      const active =
                        payerName.trim().toLowerCase() === name.toLowerCase();
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => {
                            setPayerName(name);
                            if (error) setError(null);
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition active:scale-[0.97] ${
                            active
                              ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/60"
                          }`}
                        >
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={goToStep2}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98]"
                >
                  <span>Tiếp theo</span>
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
                  className="text-sm font-medium text-slate-900 outline-none"
                >
                  Tải ảnh minh chứng đã chuyển{" "}
                  <span className="font-semibold text-emerald-700 tabular-nums">
                    {formatVND(amountPerPerson)}
                  </span>
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Người nộp:{" "}
                  <span className="font-semibold text-slate-900">
                    {payerName}
                  </span>
                  . Ảnh chỉ hiển thị riêng cho người thu, AI sẽ tự kiểm tra số tiền và đối chiếu người nhận.
                </p>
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
                    ? "border-emerald-500 bg-emerald-50/70"
                    : "border-slate-300 bg-slate-50/60 hover:border-emerald-400"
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
                      className="mx-auto max-h-64 rounded-lg border border-slate-200 object-contain bg-white"
                    />
                    <div className="flex items-center justify-center gap-2">
                      <label
                        htmlFor={fileInputId}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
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
                    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
                      <ImagePlus className="h-5 w-5" />
                    </div>
                    <div className="text-sm font-medium text-slate-900">
                      Bấm để chọn ảnh chụp màn hình bill
                    </div>
                    <div className="text-xs text-slate-500">
                      Hỗ trợ kéo thả hoặc dán trực tiếp (Ctrl+V) · Tối đa 10MB
                    </div>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={goBackToStep1}
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Quay lại</span>
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>AI đang kiểm tra bill...</span>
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
                className="relative overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 p-5"
              >
                <div className="flex flex-col items-start gap-3.5 sm:flex-row sm:items-center">
                  <motion.div
                    initial={{ scale: 0.5, rotate: -12 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{
                      type: "spring",
                      stiffness: 320,
                      damping: 18,
                    }}
                    className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-emerald-200/80 bg-white p-1 shadow-xs"
                  >
                    <Image
                      src="/mascot-chibi.png"
                      alt="Trợ lý chúc mừng bạn"
                      width={56}
                      height={56}
                      className="h-full w-full select-none object-contain mix-blend-multiply"
                    />
                    <span className="absolute -right-1.5 -bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs">
                      <PartyPopper className="h-3.5 w-3.5" />
                    </span>
                  </motion.div>

                  <div className="space-y-1.5">
                    <h3
                      ref={step3HeadingRef}
                      tabIndex={-1}
                      className="text-base font-semibold text-slate-900 outline-none"
                    >
                      Chúc mừng {submittedRecord.payer_name}! Bạn đã hoàn thành đóng quỹ.
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-0.5 font-semibold text-emerald-700 tabular-nums">
                        {formatVND(submittedRecord.amount_paid)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                          submittedRecord.ai_status === "verified"
                            ? "border border-emerald-200 bg-emerald-100/70 text-emerald-800"
                            : "border border-amber-200 bg-amber-50 text-amber-800"
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {submittedRecord.ai_status === "verified"
                          ? "AI đã duyệt"
                          : "Cần người thu kiểm tra"}
                      </span>
                      {achievement && (
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-medium ${achievement.className}`}
                        >
                          {achievement.label}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-slate-600 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        Nộp{" "}
                        {formatElapsedSinceCreation(
                          submittedRecord.submitted_after_seconds
                        )}{" "}
                        khi tạo link
                      </span>
                    </div>
                    {submittedRecord.ai_note && (
                      <p className="text-xs text-slate-600">
                        Ghi chú AI: {submittedRecord.ai_note}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={fireCelebration}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100/70 active:scale-[0.98]"
                >
                  <PartyPopper className="h-3.5 w-3.5" />
                  Bắn pháo giấy lại
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition hover:bg-slate-50 active:scale-[0.98]"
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
