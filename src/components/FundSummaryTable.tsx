"use client";

import { useId, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, Users } from "lucide-react";
import { formatElapsedSinceCreation, formatVND } from "@/lib/vietnamese";
import type { AiStatus, PublicSubmission } from "@/types/fund";

interface FundSummaryTableProps {
  submissions: PublicSubmission[];
  unpaidMembers: string[];
  expectedCount: number;
  amountPerPerson: number;
  highlightSubmissionId?: string | null;
}

export function StatusBadge({ status }: { status: AiStatus }) {
  if (status === "verified") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        AI đã duyệt
      </span>
    );
  }
  if (status === "manual_verified") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        Đã duyệt
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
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
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3">
          <div className="flex items-center gap-2">
            <h2
              id={tableHeadingId}
              className="text-sm font-semibold text-slate-900"
            >
              Danh sách đã nộp
            </h2>
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums">
              {submissions.length} người
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Xếp A–Z theo tên cuối
          </span>
        </div>

        {submissions.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            Chưa có ai nộp tiền. Hãy là người đầu tiên xác nhận ở biểu mẫu phía trên.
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
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-medium uppercase tracking-wider text-slate-500">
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
                    Kiểm duyệt
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Thời gian
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.map((sub, idx) => {
                  const isHighlighted = highlightSubmissionId === sub.id;
                  return (
                    <tr
                      key={sub.id}
                      className={`transition-colors duration-500 ${
                        isHighlighted
                          ? "bg-emerald-50/90"
                          : "hover:bg-slate-50/70"
                      }`}
                    >
                      <td className="px-4 py-2.5 text-xs text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{sub.payer_name}</span>
                          {isHighlighted && (
                            <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              Mới nộp
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatVND(sub.amount_paid)}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <StatusBadge status={sub.ai_status} />
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatElapsedSinceCreation(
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

      {/* Unpaid list (shown when organizer supplied expected members) */}
      {expectedCount > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-semibold text-slate-900">
                Chưa nộp
              </h3>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 tabular-nums">
                {unpaidMembers.length}
              </span>
            </div>

            {unpaidMembers.length > 0 && (
              <button
                type="button"
                onClick={handleCopyUnpaid}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 active:scale-[0.98]"
              >
                {copiedUnpaid ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Đã copy danh sách</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-500" />
                    <span>Copy danh sách chưa nộp</span>
                  </>
                )}
              </button>
            )}
          </div>

          {unpaidMembers.length === 0 ? (
            <p className="pt-3 text-xs font-medium text-emerald-700">
              🎉 Tất cả thành viên trong danh sách đều đã nộp đủ.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {unpaidMembers.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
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
