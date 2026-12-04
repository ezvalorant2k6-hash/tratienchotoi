"use client";

import { useId, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Users,
} from "lucide-react";
import {
  countPaidPeople,
  formatDateTimeVN,
  formatElapsedSinceCreation,
  formatVND,
  splitSubmissionPayers,
} from "@/lib/vietnamese";
import type { AiStatus, PublicSubmission } from "@/types/fund";

interface FundSummaryTableProps {
  submissions: PublicSubmission[];
  unpaidMembers: string[];
  expectedCount: number;
  amountPerPerson: number;
  isCapitalMode?: boolean;
  highlightSubmissionId?: string | null;
}

export function StatusBadge({ status }: { status: AiStatus }) {
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300">
        <Loader2 className="h-3 w-3 animate-spin" />
        Đã gửi bill · Đang đối chiếu
      </span>
    );
  }
  if (status === "verified" || status === "manual_verified") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        Đã đối chiếu
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
      <AlertTriangle className="h-3 w-3" />
      Cần kiểm tra
    </span>
  );
}

export function FundSummaryTable({
  submissions,
  unpaidMembers,
  expectedCount,
  amountPerPerson,
  isCapitalMode = false,
  highlightSubmissionId,
}: FundSummaryTableProps) {
  const [copiedUnpaid, setCopiedUnpaid] = useState(false);
  const tableHeadingId = useId();

  const handleCopyUnpaid = async () => {
    if (!unpaidMembers.length) return;
    const text = `Danh sách chưa nộp (${unpaidMembers.length} người — ${formatVND(
      amountPerPerson
    )}/người):\n${unpaidMembers.map((name, i) => `${i + 1}. ${name}`).join("\n")}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUnpaid(true);
      setTimeout(() => setCopiedUnpaid(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-4">
      {/* Screenshot-friendly Paid List */}
      <section className="overflow-hidden rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] shadow-lg shadow-black/25">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <h2
              id={tableHeadingId}
              className="text-sm font-semibold text-slate-100"
            >
              Danh sách đã nộp
            </h2>
            <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-xs font-semibold text-sky-300 tabular-nums">
              {isCapitalMode
                ? `${submissions.length} lượt`
                : `${countPaidPeople(submissions)} người`}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            Xếp A–Z theo tên cuối
          </span>
        </div>

        {submissions.length === 0 ? (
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
                  <th scope="col" className="px-4 py-2.5 text-right tabular-nums">
                    Đã nộp
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Trạng thái
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Thời gian
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {submissions.map((sub, idx) => {
                  const isHighlighted = highlightSubmissionId === sub.id;
                  const payers = splitSubmissionPayers(sub.payer_name);
                  return (
                    <tr
                      key={sub.id}
                      className={`transition-colors duration-500 ${
                        isHighlighted
                          ? "bg-sky-500/15"
                          : "hover:bg-[#16223A]/60"
                      }`}
                    >
                      <td className="px-4 py-2.5 text-xs text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-100">
                        <div className="inline-flex flex-wrap items-center gap-1.5">
                          <span>{sub.payer_name}</span>
                          {!isCapitalMode && payers.length > 1 && (
                            <span className="rounded-md border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 tabular-nums">
                              {payers.length} người
                            </span>
                          )}
                          {isHighlighted && (
                            <span className="rounded bg-sky-500 px-1.5 py-0.5 text-[10px] font-semibold text-slate-950">
                              Mới nộp
                            </span>
                          )}
                        </div>
                        {sub.payer_note && (
                          <div className="mt-0.5 text-[11px] font-normal text-slate-400">
                            {sub.payer_note}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                        {formatVND(sub.amount_paid)}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <StatusBadge status={sub.ai_status} />
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {isCapitalMode
                          ? formatDateTimeVN(sub.created_at)
                          : formatElapsedSinceCreation(
                              sub.submitted_after_seconds
                            )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Unpaid list */}
      {expectedCount > 0 && (
        <section className="rounded-2xl border border-slate-700/60 bg-[#0F172A]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 shadow-lg shadow-black/25">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Chưa nộp
              </h3>
              <span className="rounded-full bg-[#091020] border border-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300 tabular-nums">
                {unpaidMembers.length}
              </span>
            </div>

            {unpaidMembers.length > 0 && (
              <button
                type="button"
                onClick={handleCopyUnpaid}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#091020] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-[#16223A] active:scale-[0.98]"
              >
                {copiedUnpaid ? (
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
            <p className="inline-flex items-center gap-1.5 pt-3 text-xs font-medium text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Tất cả thành viên trong danh sách đều đã nộp đủ.</span>
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {unpaidMembers.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center rounded-lg border border-slate-800 bg-[#091020] px-2.5 py-1 text-xs text-slate-300"
                >
                  {name}
                </span>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
