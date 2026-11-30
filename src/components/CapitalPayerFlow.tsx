"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Search,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { compressImageFile } from "@/lib/image-compress";
import { formatVND, normalizeName } from "@/lib/vietnamese";
import { Button } from "@/components/ui/button";
import { NumberTicker } from "@/components/magic/NumberTicker";
import type { PublicCapitalMember, PublicSubmission } from "@/types/fund";

interface CapitalPayerFlowProps {
  slug: string;
  capitalMembers: PublicCapitalMember[];
  onSubmitted: (submission: PublicSubmission) => void;
}

export function CapitalPayerFlow({
  slug,
  capitalMembers,
  onSubmitted,
}: CapitalPayerFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [amountInput, setAmountInput] = useState("");

  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] =
    useState<PublicSubmission | null>(null);
  const [paidFromMemberDebt, setPaidFromMemberDebt] = useState<number>(0);

  const searchInputId = useId();
  const amountInputId = useId();
  const proofInputId = useId();
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (proofPreview) URL.revokeObjectURL(proofPreview);
    };
  }, [proofPreview]);

  // Chỉ hiện những CTV đang còn nợ > 0 ở danh sách công khai
  const indebtedMembers = useMemo(
    () => capitalMembers.filter((m) => m.remaining_debt > 0),
    [capitalMembers]
  );

  const filteredMembers = useMemo(() => {
    const q = normalizeName(searchQuery);
    if (!q) return indebtedMembers;
    return indebtedMembers.filter((m) => normalizeName(m.name).includes(q));
  }, [indebtedMembers, searchQuery]);

  const selectedMember = useMemo(
    () => capitalMembers.find((m) => m.id === selectedMemberId) ?? null,
    [capitalMembers, selectedMemberId]
  );

  const numericAmount = Math.max(
    0,
    Number(amountInput.replace(/[^\d]/g, "")) || 0
  );

  const handleSelectMember = (member: PublicCapitalMember) => {
    setSelectedMemberId(member.id);
    setAmountInput(String(member.remaining_debt));
    setError(null);
    setDirection(1);
    setStep(2);
  };

  const selectProofFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Vui lòng chọn tệp ảnh bill chuyển khoản.");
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

  useEffect(() => {
    if (step !== 3) return;
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReduced) return;

    try {
      confetti({
        particleCount: 55,
        spread: 65,
        origin: { y: 0.65 },
      });
    } catch {
      // Ignore confetti errors
    }
  }, [step]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !selectedMember) return;

    if (numericAmount < 1000) {
      setError("Số tiền chuyển trả phải từ 1.000đ trở lên.");
      return;
    }
    if (!proofFile) {
      setError("Vui lòng tải lên ảnh bill chuyển khoản.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const compressed = await compressImageFile(proofFile, {
        maxDimension: 1400,
        quality: 0.85,
      });

      const formData = new FormData();
      formData.append("memberId", selectedMember.id);
      formData.append("payerName", selectedMember.name);
      formData.append("amountPaid", String(numericAmount));
      formData.append("proofFile", compressed);

      const res = await fetch(`/api/funds/${slug}/submissions`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Không thể gửi minh chứng. Vui lòng thử lại.");
        return;
      }

      const created = data.submission as PublicSubmission;
      setPaidFromMemberDebt(selectedMember.remaining_debt);
      setSubmittedRecord(created);
      onSubmitted(created);
      toast.success("Đã ghi nhận thanh toán!");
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
    setSelectedMemberId(null);
    setAmountInput("");
    setSearchQuery("");
    if (proofPreview) URL.revokeObjectURL(proofPreview);
    setProofFile(null);
    setProofPreview(null);
    setSubmittedRecord(null);
    setError(null);
    setStep(1);
  };

  const variants = {
    enter: (dir: number) => ({ x: dir > 0 ? 24 : -24, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (dir: number) => ({ x: dir > 0 ? -24 : 24, opacity: 0 }),
  };

  return (
    <section
      aria-label="Thanh toán công nợ"
      className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-5 shadow-xl shadow-black/30"
    >
      <nav aria-label="Các bước thanh toán" className="mb-5">
        <ol className="flex items-center gap-2 text-xs text-slate-400">
          {[
            { num: 1, label: "Chọn tên" },
            { num: 2, label: "Nhập tiền & Bill" },
            { num: 3, label: "Hoàn tất" },
          ].map((item, idx) => (
            <li key={item.num} className="flex items-center gap-2">
              {idx > 0 && <span className="text-slate-600">/</span>}
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  step === item.num ? "text-slate-100" : "text-slate-400"
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${
                    step >= item.num
                      ? item.num === 3 && step === 3
                        ? "bg-emerald-500 text-slate-950 font-semibold"
                        : "bg-sky-500 text-slate-950 font-semibold"
                      : "border border-slate-700 text-slate-400"
                  }`}
                >
                  {step > item.num ? <Check className="h-3 w-3" /> : item.num}
                </span>
                <span>{item.label}</span>
              </span>
            </li>
          ))}
        </ol>
      </nav>

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <AnimatePresence mode="wait" custom={direction}>
        {step === 1 && (
          <motion.div
            key="step-1"
            custom={direction}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Chọn tên của bạn để xem công nợ
              </h2>
            </div>

            {indebtedMembers.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-6 text-center text-sm text-emerald-200">
                Hiện không có ai còn dư nợ cần thanh toán.
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id={searchInputId}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm nhanh tên của bạn..."
                    className="block min-h-[44px] w-full rounded-xl border border-slate-700/70 bg-[#091020] py-2.5 pr-3.5 pl-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                  />
                </div>

                {filteredMembers.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    Không tìm thấy tên phù hợp.
                  </p>
                ) : (
                  <div className="grid max-h-72 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    {filteredMembers.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => handleSelectMember(member)}
                        className="flex min-h-[48px] items-center justify-between rounded-xl border border-slate-700/70 bg-[#091020] px-3.5 py-3 text-left text-sm font-medium text-slate-100 transition hover:border-sky-400/60 hover:bg-[#131D33] active:scale-[0.99] cursor-pointer"
                      >
                        <span className="truncate">{member.name}</span>
                        <span className="ml-2 shrink-0 text-[11px] font-medium text-sky-400">
                          Xem nợ →
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}

        {step === 2 && selectedMember && (
          <motion.form
            key="step-2"
            custom={direction}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.18, ease: "easeOut" }}
            onSubmit={handleSubmit}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-400">Người thanh toán</div>
                <div className="text-base font-semibold text-slate-100">
                  {selectedMember.name}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDirection(-1);
                  setError(null);
                  setStep(1);
                }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Đổi tên</span>
              </Button>
            </div>

            <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-4">
              <div className="text-xs font-medium text-sky-300">
                Công nợ còn lại của bạn
              </div>
              <div className="mt-1 text-2xl font-bold text-white">
                <NumberTicker
                  value={selectedMember.remaining_debt}
                  formatValue={formatVND}
                />
              </div>
              {selectedMember.paid_amount > 0 && (
                <div className="mt-1 text-xs text-slate-300 tabular-nums">
                  Tổng vốn {formatVND(selectedMember.total_debt)} · Đã trả{" "}
                  {formatVND(selectedMember.paid_amount)}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor={amountInputId}
                className="block text-sm font-medium text-slate-200"
              >
                Số tiền chuyển đợt này (VND){" "}
                <span className="text-rose-400">*</span>
              </label>
              <input
                id={amountInputId}
                type="text"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value.replace(/[^\d]/g, ""));
                  if (error) setError(null);
                }}
                placeholder="Nhập số tiền bạn chuyển"
                className="mt-1.5 block w-full rounded-xl border border-[slate-800] bg-[#091020] px-3.5 py-2.5 text-base font-semibold text-slate-100 tabular-nums placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setAmountInput(String(selectedMember.remaining_debt))
                  }
                  className="rounded-lg border border-sky-400/35 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20 tabular-nums cursor-pointer"
                >
                  Trả hết ({formatVND(selectedMember.remaining_debt)})
                </button>
                {selectedMember.remaining_debt >= 2000 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmountInput(
                        String(
                          Math.round(selectedMember.remaining_debt / 2 / 1000) *
                            1000
                        )
                      )
                    }
                    className="rounded-lg border border-[slate-800] bg-[#091020] px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-sky-400/40 tabular-nums cursor-pointer"
                  >
                    Trả 50%
                  </button>
                )}
                {numericAmount > 0 && (
                  <span className="ml-auto text-xs text-slate-400 tabular-nums">
                    = {formatVND(numericAmount)}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor={proofInputId}
                className="block text-sm font-medium text-slate-200"
              >
                Ảnh bill chuyển khoản <span className="text-rose-400">*</span>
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
                  selectProofFile(e.dataTransfer.files?.[0] ?? null);
                }}
                className={`mt-1.5 rounded-xl border-2 border-dashed p-4 transition ${
                  isDragging
                    ? "border-sky-400 bg-sky-500/10"
                    : "border-[#2A3B5E] bg-[#091020]/80 hover:border-sky-400/60"
                }`}
              >
                <input
                  ref={proofInputRef}
                  id={proofInputId}
                  type="file"
                  accept="image/*"
                  onChange={(e) => selectProofFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />

                {proofPreview ? (
                  <div className="flex items-center gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={proofPreview}
                      alt="Xem trước ảnh bill"
                      className="h-24 w-24 shrink-0 rounded-xl border border-slate-700 object-cover"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => proofInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Đổi ảnh khác</span>
                    </Button>
                  </div>
                ) : (
                  <label
                    htmlFor={proofInputId}
                    className="flex cursor-pointer flex-col items-center justify-center gap-2 py-4 text-center"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-sky-400/30 bg-sky-500/10 text-sky-400">
                      <ImagePlus className="h-5 w-5" />
                    </div>
                    <div className="text-sm font-medium text-slate-100">
                      Chọn ảnh hoặc dán bill (Ctrl+V)
                    </div>
                  </label>
                )}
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
                  <span>Đang gửi xác nhận...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Xác nhận đã chuyển {formatVND(numericAmount)}</span>
                </>
              )}
            </Button>
          </motion.form>
        )}

        {step === 3 && submittedRecord && (
          <motion.div
            key="step-3"
            custom={direction}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="flex flex-col items-center py-4 text-center space-y-4"
          >
            <div className="relative h-20 w-20 overflow-hidden rounded-2xl border border-emerald-400/40 bg-[#091020] shadow-md">
              <Image
                src="/mascot-cat.png"
                alt="Mèo chibi chúc mừng"
                width={80}
                height={80}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Đã nhận bill thanh toán!
              </div>
              <h3 className="text-lg font-semibold text-slate-100">
                Cảm ơn {submittedRecord.payer_name}!
              </h3>
              <p className="text-sm text-slate-300 tabular-nums">
                Đã ghi nhận{" "}
                <span className="font-semibold text-sky-300">
                  {formatVND(submittedRecord.amount_paid)}
                </span>
                .
                {paidFromMemberDebt > 0 && (
                  <>
                    {" "}
                    Còn lại:{" "}
                    <span className="font-semibold text-emerald-300">
                      {formatVND(
                        Math.max(0, paidFromMemberDebt - submittedRecord.amount_paid)
                      )}
                    </span>
                  </>
                )}
              </p>
            </div>

            <Button type="button" variant="outline" onClick={handleReset}>
              Thanh toán cho tên khác
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
