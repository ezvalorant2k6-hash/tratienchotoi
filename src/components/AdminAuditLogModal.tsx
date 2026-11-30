"use client";

import {
  CheckCircle2,
  History,
  Pencil,
  PlusCircle,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { formatDateTimeVN, formatVND } from "@/lib/vietnamese";
import { ModalDialog } from "@/components/ModalDialog";
import type { AuditLogAction, FundAuditLog } from "@/types/fund";

interface AdminAuditLogModalProps {
  open: boolean;
  onClose: () => void;
  logs: FundAuditLog[];
}

function getActionMeta(action: AuditLogAction): {
  label: string;
  badgeClass: string;
  Icon: typeof History;
} {
  switch (action) {
    case "add_member":
      return {
        label: "Thêm người",
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
        Icon: UserPlus,
      };
    case "delete_member":
      return {
        label: "Xóa người",
        badgeClass: "border-rose-400/30 bg-rose-500/15 text-rose-300",
        Icon: UserMinus,
      };
    case "restore_member":
      return {
        label: "Khôi phục người",
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
        Icon: RotateCcw,
      };
    case "adjust_debt":
      return {
        label: "Điều chỉnh nợ",
        badgeClass: "border-amber-400/30 bg-amber-500/15 text-amber-300",
        Icon: PlusCircle,
      };
    case "undo_debt":
      return {
        label: "Hoàn tác nợ",
        badgeClass: "border-slate-500/40 bg-slate-700/40 text-slate-200",
        Icon: RotateCcw,
      };
    case "approve_submission":
      return {
        label: "Duyệt bill",
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
        Icon: CheckCircle2,
      };
    case "edit_submission":
      return {
        label: "Sửa số tiền bill",
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
        Icon: Pencil,
      };
    case "delete_submission":
      return {
        label: "Xóa bill",
        badgeClass: "border-rose-400/30 bg-rose-500/15 text-rose-300",
        Icon: Trash2,
      };
    case "restore_submission":
    case "undo_submission":
      return {
        label: "Hoàn tác bill",
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
        Icon: RotateCcw,
      };
    case "update_slots":
      return {
        label: "Cập nhật mốc tiền",
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
        Icon: SlidersHorizontal,
      };
  }
}

export function AdminAuditLogModal({
  open,
  onClose,
  logs,
}: AdminAuditLogModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Nhật ký quản trị (${logs.length})`}
      maxWidthClass="max-w-xl"
    >
      {logs.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-xs text-slate-400">
          <History className="h-6 w-6 text-slate-500" />
          <p>Chưa có thao tác nào được ghi lại.</p>
        </div>
      ) : (
        <ul className="max-h-[65vh] space-y-2 overflow-y-auto pr-1">
          {logs.map((log) => {
            const meta = getActionMeta(log.action);
            const Icon = meta.Icon;

            return (
              <li
                key={log.id}
                className="rounded-xl border border-slate-800 bg-[#091020] px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                    >
                      <Icon className="h-3 w-3" />
                      <span>{meta.label}</span>
                    </span>
                    {log.target_name && (
                      <span className="font-semibold text-slate-100">
                        {log.target_name}
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {formatDateTimeVN(log.created_at)}
                  </span>
                </div>

                {(log.amount !== null || log.detail) && (
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-slate-400">
                    <span className="truncate">{log.detail ?? ""}</span>
                    {log.amount !== null && log.amount !== undefined && (
                      <span
                        className={`font-semibold tabular-nums ${
                          log.amount > 0
                            ? "text-amber-300"
                            : log.amount < 0
                              ? "text-emerald-300"
                              : "text-slate-200"
                        }`}
                      >
                        {log.action === "adjust_debt" || log.action === "undo_debt"
                          ? `${log.amount > 0 ? "+" : ""}${formatVND(log.amount)}`
                          : formatVND(Math.abs(log.amount))}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </ModalDialog>
  );
}
