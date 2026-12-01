"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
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
import {
  compareDebtBatchesAsc,
  formatBatchDateVN,
  formatDateTimeVN,
  formatVND,
  normalizeName,
} from "@/lib/vietnamese";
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
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [payerNote, setPayerNote] = useState("");

  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] =
    useState<PublicSubmission | null>(null);
  const [paidFromMemberDebt, setPaidFromMemberDebt] = useState<number>(0);

  const searchInputId = useId();
  const noteInputId = useId();
  const proofInputId = useId();
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (proofPreview) URL.revokeObjectURL(proofPreview);
    };
  }, [proofPreview]);

  // Chỉ hiện những người đang còn nợ > 0 ở danh sách công khai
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

  const unpaidBatches = useMemo(
    () =>
      [...(selectedMember?.unpaid_batches ?? [])].sort(compareDebtBatchesAsc),
    [selectedMember]
  );

  const amountToPay = useMemo(() => {
    if (!selectedMember) return 0;
    if (unpaidBatches.length === 0) {
      return selectedMember.remaining_debt;
    }
    const idSet = new Set(selectedBatchIds);
    const sum = unpaidBatches
      .filter((b) => idSet.has(b.id))
      .reduce((acc, b) => acc + b.delta_amount, 0);
    return Math.min(selectedMember.remaining_debt, sum);
  }, [selectedMember, unpaidBatches, selectedBatchIds]);

  const handleSelectMember = (member: PublicCapitalMember) => {
    setSelectedMemberId(member.id);
    setSelectedBatchIds(member.unpaid_batches.map((b) => b.id));
    setPayerNote("");
    setError(null);
    setDirection(1);
    setStep(2);
  };

  const toggleBatch = (batchId: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(batchId)
        ? prev.filter((id) => id !== batchId)
        : [...prev, batchId]
    );
    if (error) setError(null);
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
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === "input" || activeTag === "textarea") return;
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

    if (unpaidBatches.length > 0 && selectedBatchIds.length === 0) {
      setError("Vui lòng tích chọn ít nhất 1 đợt / mã vận đơn cần trả.");
      return;
    }
    if (amountToPay < 1000) {
      setError("Số tiền thanh toán chưa hợp lệ.");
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
      formData.append("amountPaid", String(amountToPay));
      if (unpaidBatches.length > 0) {
        formData.append("debtLogIds", JSON.stringify(selectedBatchIds));
      }
      if (payerNote.trim()) {
        formData.append("payerNote", payerNote.trim());
      }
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
    setSelectedBatchIds([]);
    setPayerNote("");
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
      className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 p-5 shadow-xl shadow-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      <nav aria-label="Các bước thanh toán" className="mb-5">
        <ol className="flex items-center gap-2 text-xs text-slate-400">
          {[
            { num: 1, label: "Chọn tên" },
            { num: 2, label: "Chọn đợt & Bill" },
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
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-sky-300">
                  Số tiền cần chuyển đợt này
                </span>
                <span className="text-[11px] text-slate-300 tabular-nums">
                  Tổng còn nợ: {formatVND(selectedMember.remaining_debt)}
                </span>
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-50">
                <NumberTicker value={amountToPay} formatValue={formatVND} />
              </div>
            </div>

            {/* Chọn đợt / vận đơn cần trả */}
            {unpaidBatches.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#091020] p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">
                    Chọn đợt / vận đơn thanh toán ({selectedBatchIds.length}/
                    {unpaidBatches.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedBatchIds(
                        selectedBatchIds.length === unpaidBatches.length
                          ? []
                          : unpaidBatches.map((b) => b.id)
                      )
                    }
                    className="font-medium text-sky-400 hover:underline cursor-pointer"
                  >
                    {selectedBatchIds.length === unpaidBatches.length
                      ? "Bỏ chọn"
                      : "Chọn tất cả"}
                  </button>
                </div>

                <ul className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {unpaidBatches.map((batch) => {
                    const checked = selectedBatchIds.includes(batch.id);
                    return (
                      <li key={batch.id}>
                        <button
                          type="button"
                          onClick={() => toggleBatch(batch.id)}
                          className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer ${
                            checked
                              ? "border-sky-400/50 bg-sky-500/10 text-slate-100"
                              : "border-slate-800 bg-[#060B16] text-slate-400 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? "border-sky-400 bg-sky-500 text-slate-950"
                                  : "border-slate-600 bg-transparent"
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                            <div className="min-w-0">
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                {batch.batch_date && (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-200 tabular-nums">
                                    <Calendar className="h-3 w-3 shrink-0 text-sky-400" />
                                    <span>{formatBatchDateVN(batch.batch_date)}</span>
                                  </span>
                                )}
                                <span className="truncate font-medium text-slate-100">
                                  {batch.note || "Đợt ghi nợ"}
                                </span>
                              </div>
                              {!batch.batch_date && (
                                <div className="text-[10px] text-slate-500 tabular-nums">
                                  {formatDateTimeVN(batch.created_at)}
                                </div>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 font-semibold text-amber-300 tabular-nums">
                            {formatVND(batch.delta_amount)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div>
              <label
                htmlFor={noteInputId}
                className="block text-sm font-medium text-slate-200"
              >
                Ghi chú (tùy chọn)
              </label>
              <input
                id={noteInputId}
                type="text"
                maxLength={200}
                value={payerNote}
                onChange={(e) => setPayerNote(e.target.value)}
                placeholder="VD: Chuyển trước đơn T11, phần còn lại cuối tuần..."
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
              />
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
                  <span>Xác nhận đã chuyển {formatVND(amountToPay)}</span>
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
